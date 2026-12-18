// Alertas internas de Staff Taximés: reincidencia, escalado por tiempo,
// delegados sin apuntarse, cifras mensuales y destinatarios push.
//
// Todo lo de aquí es cálculo sobre el estado JSON (sin red ni reloj propio
// salvo el `now` que se pasa), para que la UI y el servidor compartan las
// mismas reglas. La única función que muta el estado es syncAlerts (y los
// add*Alert que usa), que solo añade notificaciones internas deduplicadas.
//
// Web push: aquí solo se resuelve A QUIÉN habría que enviar cada aviso
// (pushTargetsForNotification). El envío real NO está activado: faltan las
// claves VAPID (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT) en los
// secretos de Supabase y el envío desde la Edge Function tras el commit,
// con la carga útil cifrada (aes128gcm) y JWT ES256. No se inventan claves.

import type {Item} from './model.ts';
export type {Item};

// Estados que cuentan como incidencia real. Las anuladas y descartadas no
// cuentan ni para reincidencia ni para las cifras del mes (se informan
// aparte como excluidas): son registros retirados, no hechos del asociado.
export const COUNTED_INCIDENT_STATUSES = ['pending', 'review', 'resolved'];
export const OPEN_INCIDENT_STATUSES = ['pending', 'review'];

const DAY_MS = 86400000;

export function isCountedIncident(incident: Item): boolean {
  return COUNTED_INCIDENT_STATUSES.includes(incident?.status);
}

export function isOpenIncident(incident: Item): boolean {
  return OPEN_INCIDENT_STATUSES.includes(incident?.status);
}

// Fecha (YYYY-MM-DD) en Europe/Madrid, que es el día operativo de la flota.
export function madridDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Madrid'}).format(now);
}

function dateAdd(date: string, days: number): string {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const timeOf = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : NaN;
};

// --- Reincidencia -----------------------------------------------------------

// Incidencias contadas de un asociado en los últimos `days` días
// (ventana inclusiva: desde hace exactamente `days` días hasta ahora).
export function recentIncidents(incidents: Item[], memberId: string, now: Date = new Date(), days = 30): Item[] {
  const until = now.getTime();
  const since = until - days * DAY_MS;
  return (incidents || []).filter(incident => {
    if (incident.memberId !== memberId || !isCountedIncident(incident)) return false;
    const created = timeOf(incident.created);
    return Number.isFinite(created) && created >= since && created <= until;
  });
}

export function repeatOffenderCount(incidents: Item[], memberId: string, now: Date = new Date(), days = 30): number {
  return recentIncidents(incidents, memberId, now, days).length;
}

// Asociados con al menos `threshold` incidencias contadas en la ventana.
export function repeatOffenders(incidents: Item[], now: Date = new Date(), threshold = 3, days = 30) {
  const byMember = new Map<string, Item[]>();
  for (const incident of incidents || []) {
    if (!incident.memberId || !isCountedIncident(incident)) continue;
    const list = byMember.get(incident.memberId) || [];
    list.push(incident);
    byMember.set(incident.memberId, list);
  }
  const result: {memberId: string; count: number; incidentIds: string[]}[] = [];
  for (const [memberId, list] of byMember) {
    const recent = recentIncidents(list, memberId, now, days);
    if (recent.length >= threshold) {
      result.push({memberId, count: recent.length, incidentIds: recent.map(incident => incident.id)});
    }
  }
  return result.sort((a, b) => b.count - a.count || String(a.memberId).localeCompare(String(b.memberId)));
}

// --- Escalado por tiempo ----------------------------------------------------

// Nivel de escalado de una incidencia abierta: 1 a las 24 h, 2 a las 48 h.
// No muta la prioridad guardada; es un cálculo al leer.
export function escalationLevel(incident: Item, now: Date = new Date()): 0 | 1 | 2 {
  if (!incident || !isOpenIncident(incident)) return 0;
  const created = timeOf(incident.created);
  if (!Number.isFinite(created)) return 0;
  const age = now.getTime() - created;
  if (age >= 48 * 3600000) return 2;
  if (age >= 24 * 3600000) return 1;
  return 0;
}

// Prioridad efectiva para la UI: la guardada, elevada por el escalado
// (nivel 1 => 'high', nivel 2 => 'urgent'). La guardada no se toca.
export function effectivePriority(incident: Item, now: Date = new Date()): string {
  const level = escalationLevel(incident, now);
  if (incident?.priority === 'urgent' || level >= 2) return 'urgent';
  if (level === 1) return 'high';
  return incident?.priority || 'normal';
}

export function escalationInfo(incident: Item, now: Date = new Date()) {
  const level = escalationLevel(incident, now);
  const created = timeOf(incident?.created);
  return {
    level,
    priority: effectivePriority(incident, now),
    storedPriority: incident?.priority || 'normal',
    ageHours: Number.isFinite(created) ? Math.max(0, Math.floor((now.getTime() - created) / 3600000)) : 0,
  };
}

// --- Delegados sin apuntarse ------------------------------------------------

// Delegados activos sin ningún tramo (no cancelado) que toque el día dado.
// Un turno de noche que empezó la víspera y termina esa mañana cuenta como
// apuntado ese día, igual que hasShiftToday en lib/quick-shift.ts.
export function delegatesWithoutShift(users: Item[], shifts: Item[], date: string): Item[] {
  const dayStart = date + 'T00:00';
  const dayEnd = dateAdd(date, 1) + 'T00:00';
  return (users || []).filter(user => {
    if (user.role !== 'delegate' || user.status !== 'active' || user.demo) return false;
    return !(shifts || []).some(shift =>
      shift.userId === user.id && shift.status !== 'cancelled'
      && typeof shift.start === 'string' && typeof shift.end === 'string'
      && shift.start < dayEnd && shift.end > dayStart);
  });
}

// --- Avisos internos deduplicados -------------------------------------------
// Cada aviso generado lleva `kind` y `dedupeKey`; si ya existe una
// notificación con esa clave no se crea otra. Así alerts.sync es idempotente
// aunque lo invoquen varios usuarios el mismo día.

function addNotification(state: Item, now: Date, dedupeKey: string, title: string, target: string, section: string, extra: Item = {}): Item | null {
  state.notifications ||= [];
  if (state.notifications.some((notification: Item) => notification.dedupeKey === dedupeKey)) return null;
  const notification = {
    id: crypto.randomUUID(),
    title,
    target,
    section,
    created: now.toISOString(),
    readBy: [],
    dedupeKey,
    ...extra,
  };
  state.notifications.unshift(notification);
  state.notifications = state.notifications.slice(0, 2000);
  return notification;
}

function fleetOf(state: Item, memberId: string, incident?: Item): string {
  const member = (state.members || []).find((row: Item) => row.id === memberId);
  return String(member?.fleet ?? incident?.memberSnapshot?.fleet ?? '—');
}

// Aviso a administración si el asociado llega a 3 incidencias en 30 días.
// Como mucho uno por asociado y día (clave con la fecha de Madrid).
export function addRepeatOffenderAlert(state: Item, memberId: string, now: Date = new Date()): Item | null {
  const incidents = (state.incidents || []).filter((incident: Item) => !incident.demo);
  const count = repeatOffenderCount(incidents, memberId, now);
  if (count < 3) return null;
  const date = madridDate(now);
  return addNotification(
    state, now,
    `repeat-offender:${date}:${memberId}`,
    `Reincidencia · Flota ${fleetOf(state, memberId)} · ${count} incidencias en 30 días`,
    'admins', 'incidents',
    {kind: 'repeat-offender', memberId, count},
  );
}

// Aviso a administración por escalado: uno por incidencia y nivel.
export function addEscalationAlert(state: Item, incident: Item, now: Date = new Date()): Item | null {
  const level = escalationLevel(incident, now);
  if (!level || incident.demo) return null;
  const hours = level === 2 ? 48 : 24;
  return addNotification(
    state, now,
    `incident-escalation:${incident.id}:${level}`,
    `Incidencia sin resolver hace ${hours} h · Flota ${fleetOf(state, incident.memberId, incident)} · ${incident.title || 'Sin título'}`,
    'admins', 'incidents',
    {kind: 'incident-escalation', incidentId: incident.id, level},
  );
}

// --- Turno día/noche sin delegado -------------------------------------------
// Periodos operativos: día 06:00-18:00 y noche 18:00-06:00 (día siguiente).
// Se avisa una sola vez por periodo (dedupeKey fecha+tipo) cuando el periodo
// ya empezó o empieza en las próximas 12 h y ningún delegado activo tiene un
// tramo que lo solape. Admin/root apuntados no cuentan: el aviso es para que
// un delegado cubra. Target 'all' = root/admin/delegate (nunca reservation),
// así que también sale por push a quien tenga suscripción.
export function madridDateTime(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find(part => part.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

function naiveAddHours(value: string, hours: number): string {
  const date = new Date(value + ':00Z');
  date.setUTCHours(date.getUTCHours() + hours);
  return date.toISOString().slice(0, 16);
}

export function uncoveredShiftPeriods(state: Item, now: Date = new Date()) {
  const localNow = madridDateTime(now);
  const horizon = naiveAddHours(localNow, 12);
  const delegateIds = new Set((state.users || [])
    .filter((user: Item) => user.role === 'delegate' && user.status === 'active' && !user.demo)
    .map((user: Item) => user.id));
  const periods: {date: string; kind: 'day' | 'night'; start: string; end: string}[] = [];
  for (const offset of [-1, 0, 1]) {
    const date = dateAdd(localNow.slice(0, 10), offset);
    periods.push({date, kind: 'day', start: date + 'T06:00', end: date + 'T18:00'});
    periods.push({date, kind: 'night', start: date + 'T18:00', end: dateAdd(date, 1) + 'T06:00'});
  }
  return periods.filter(period => period.end > localNow && period.start <= horizon
    && !(state.shifts || []).some((shift: Item) => delegateIds.has(shift.userId)
      && shift.status !== 'cancelled'
      && typeof shift.start === 'string' && typeof shift.end === 'string'
      && shift.start < period.end && shift.end > period.start));
}

export function addUncoveredShiftAlerts(state: Item, now: Date = new Date()): Item[] {
  const created: Item[] = [];
  for (const period of uncoveredShiftPeriods(state, now)) {
    const label = period.kind === 'day' ? 'día (06:00–18:00)' : 'noche (18:00–06:00)';
    const notification = addNotification(
      state, now,
      `shift-uncovered:${period.date}:${period.kind}`,
      `Turno de ${label} sin delegado apuntado · ${period.date} · ¿Quién puede cubrirlo?`,
      'all', 'schedule',
      {kind: 'shift-uncovered', date: period.date, shiftKind: period.kind},
    );
    if (notification) created.push(notification);
  }
  return created;
}

// Genera los avisos internos que falten hoy: turnos sin delegado, delegados
// sin apuntarse, reincidencias y escalados. Idempotente; devuelve los creados.
export function syncAlerts(state: Item, now: Date = new Date()): Item[] {
  const created: Item[] = [...addUncoveredShiftAlerts(state, now)];
  const date = madridDate(now);

  for (const delegate of delegatesWithoutShift(state.users || [], state.shifts || [], date)) {
    const notification = addNotification(
      state, now,
      `delegate-no-shift:${date}:${delegate.id}`,
      `Delegado sin apuntarse hoy · ${delegate.name}`,
      'admins', 'schedule',
      {kind: 'delegate-no-shift', userId: delegate.id, date},
    );
    if (notification) created.push(notification);
  }

  const incidents = (state.incidents || []).filter((incident: Item) => !incident.demo);
  for (const offender of repeatOffenders(incidents, now)) {
    const notification = addRepeatOffenderAlert(state, offender.memberId, now);
    if (notification) created.push(notification);
  }

  for (const incident of incidents) {
    const notification = addEscalationAlert(state, incident, now);
    if (notification) created.push(notification);
  }

  return created;
}

// --- Cifras mensuales -------------------------------------------------------

// Panel de cifras de un mes ('YYYY-MM', mes de Madrid según fecha de
// creación). Total = incidencias contadas (pendientes/en revisión/
// resueltas); anuladas y descartadas van en `excluded` y no suman en los
// desgloses. Los desgloses van ordenados de mayor a menor total.
export function monthlyStats(incidents: Item[], members: Item[], users: Item[], month: string) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw Error('Indica el mes como YYYY-MM.');
  }
  const memberById = new Map((members || []).map(member => [member.id, member]));
  const userById = new Map((users || []).map(user => [user.id, user]));
  const inMonth = (incidents || []).filter(incident => {
    const created = timeOf(incident.created);
    return Number.isFinite(created) && madridDate(new Date(created)).slice(0, 7) === month;
  });
  const counted = inMonth.filter(isCountedIncident);
  const open = counted.filter(isOpenIncident).length;
  const resolved = counted.filter(incident => incident.status === 'resolved').length;

  const tally = <T extends Item>(keyOf: (incident: Item) => string, rowOf: (incident: Item) => T) => {
    const rows = new Map<string, T & {total: number; open: number; resolved: number}>();
    for (const incident of counted) {
      const key = keyOf(incident);
      const row = rows.get(key) || {...rowOf(incident), total: 0, open: 0, resolved: 0};
      row.total += 1;
      if (isOpenIncident(incident)) row.open += 1;
      if (incident.status === 'resolved') row.resolved += 1;
      rows.set(key, row);
    }
    return [...rows.values()].sort((a, b) => b.total - a.total);
  };

  const byCategory = tally(
    incident => String(incident.category || 'Sin categoría'),
    incident => ({category: String(incident.category || 'Sin categoría')}),
  ).sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  const byAuthor = tally(
    incident => String(incident.author || ''),
    incident => ({
      author: incident.author || '',
      authorName: incident.authorName || userById.get(incident.author)?.name || 'Sin autor',
    }),
  ).sort((a, b) => b.total - a.total || String(a.authorName).localeCompare(String(b.authorName)));

  const byMember = tally(
    incident => String(incident.memberId || ''),
    incident => {
      const member = memberById.get(incident.memberId);
      return {
        memberId: incident.memberId || '',
        fleet: String(member?.fleet ?? incident.memberSnapshot?.fleet ?? '—'),
        name: member?.name || incident.memberSnapshot?.name || 'Sin asociado',
      };
    },
  ).sort((a, b) => b.total - a.total || String(a.fleet).localeCompare(String(b.fleet), 'es', {numeric: true}));

  return {
    month,
    total: counted.length,
    open,
    resolved,
    excluded: inMonth.length - counted.length,
    byStatus: {
      pending: counted.filter(incident => incident.status === 'pending').length,
      review: counted.filter(incident => incident.status === 'review').length,
      resolved,
    },
    byCategory,
    byAuthor,
    byMember,
  };
}

// --- Destinatarios push (sin envío) -----------------------------------------

// Suscripciones a las que correspondería enviar una notificación interna,
// con las mismas reglas de visibilidad que visible(): 'admins' solo
// root/admin; 'all' root/admin/delegate (nunca reservation); un userId
// concreto solo esa persona, y si es reservation solo avisos de reservas.
// Solo usuarios activos. El envío real queda pendiente de claves VAPID.
export function pushTargetsForNotification(state: Item, notification: Item): Item[] {
  const users = new Map<string, Item>((state.users || []).map((user: Item) => [user.id, user]));
  return (state.pushSubscriptions || []).filter((subscription: Item) => {
    const user = users.get(subscription.userId);
    if (!user || user.status !== 'active') return false;
    if (notification.target === 'admins') return ['root', 'admin'].includes(user.role);
    if (notification.target === 'delegates') return ['root', 'admin', 'delegate'].includes(user.role);
    if (typeof notification.target === 'string' && notification.target.startsWith('central:')) return user.role === 'central' && (state.centrals || []).some((c: Item) => c.id === user.centralId && c.status === 'active');
    if (notification.target === 'all') return ['root', 'admin', 'delegate'].includes(user.role);
    if (notification.target !== user.id) return false;
    return user.role !== 'reservation' || notification.section === 'reservations' || notification.kind === 'push-test';
  });
}
