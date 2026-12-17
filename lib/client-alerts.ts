// Helpers puros de cliente para la interfaz (frente UI).
// No dependen del núcleo: si lib/alerts.ts aparece con la misma semántica,
// la UI puede migrar a él sin cambiar los contratos de acciones usados
// ('handover.create', 'alerts.sync', 'push.subscribe', 'push.unsubscribe').
import type {Item} from './model';

export const OPEN_STATUSES = ['pending', 'review'];

export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function includesQuery(fields: unknown[], q: string): boolean {
  if (!q) return false;
  const haystack = normalizeText(fields.filter(Boolean).join(' '));
  // Cada palabra de la consulta debe aparecer (permite "1234 limpieza").
  return q.split(' ').every((word) => haystack.includes(word));
}

/** 0 = sin escalar, 1 = abierta >=24 h, 2 = abierta >=48 h. */
export function escalationLevel(incident: Item, now: number = Date.now()): 0 | 1 | 2 {
  if (!incident || !OPEN_STATUSES.includes(incident.status)) return 0;
  const created = Date.parse(incident.created || '');
  if (!Number.isFinite(created)) return 0;
  const hours = (now - created) / 3_600_000;
  if (hours >= 48) return 2;
  if (hours >= 24) return 1;
  return 0;
}

/**
 * Prioridad efectiva para mostrar: la urgencia declarada se respeta;
 * una incidencia abierta 48 h+ sube a urgente y una de 24 h+ a alta.
 */
export function effectivePriority(incident: Item, now: number = Date.now()): 'normal' | 'high' | 'urgent' {
  if (incident?.priority === 'urgent') return 'urgent';
  const level = escalationLevel(incident, now);
  if (level === 2) return 'urgent';
  if (level === 1) return 'high';
  return 'normal';
}

export function escalatedIncidents(incidents: Item[] = [], now: number = Date.now()): Item[] {
  return incidents
    .filter((i) => escalationLevel(i, now) > 0)
    .sort((a, b) => escalationLevel(b, now) - escalationLevel(a, now)
      || Date.parse(a.created || '') - Date.parse(b.created || ''));
}

export type RepeatOffender = {member: Item; count: number; latest: Item};

/**
 * Miembros con >= `min` incidencias en los últimos `windowDays` días.
 * Se excluyen anuladas/descartadas: no cuentan como reincidencia.
 */
export function repeatOffenders(
  incidents: Item[] = [],
  members: Item[] = [],
  now: number = Date.now(),
  windowDays = 30,
  min = 3,
): RepeatOffender[] {
  const since = now - windowDays * 86_400_000;
  const byMember = new Map<string, Item[]>();
  for (const incident of incidents) {
    if (['annulled', 'discarded'].includes(incident.status)) continue;
    const created = Date.parse(incident.created || '');
    if (!Number.isFinite(created) || created < since || created > now) continue;
    const list = byMember.get(incident.memberId) || [];
    list.push(incident);
    byMember.set(incident.memberId, list);
  }
  const result: RepeatOffender[] = [];
  for (const [memberId, list] of byMember) {
    if (list.length < min) continue;
    const member = members.find((m) => m.id === memberId);
    if (!member) continue;
    const sorted = [...list].sort((a, b) => Date.parse(b.created || '') - Date.parse(a.created || ''));
    result.push({member, count: list.length, latest: sorted[0]});
  }
  return result.sort((a, b) => b.count - a.count
    || Date.parse(b.latest.created || '') - Date.parse(a.latest.created || ''));
}

export type GlobalSearchResults = {members: Item[]; incidents: Item[]};

/**
 * Buscador único de Inicio. Solo busca sobre lo que ya trae `state`
 * (el servidor ya ha filtrado por permisos): flota por número, matrícula,
 * titular, licencia, modelo y conductores; incidencias por título,
 * categoría, flota y conductor.
 */
export function searchAll(
  members: Item[] = [],
  incidents: Item[] = [],
  query: string,
  limit = 8,
): GlobalSearchResults {
  const q = normalizeText(query);
  if (!q) return {members: [], incidents: []};
  const memberById = new Map(members.map((m) => [m.id, m]));
  const foundMembers = members.filter((m) => includesQuery(
    [m.fleet, m.plate, m.name, m.license, m.model, ...(m.drivers || []).map((d: Item) => d.name)],
    q,
  )).slice(0, limit);
  const foundIncidents = incidents.filter((i) => {
    const member = memberById.get(i.memberId);
    return includesQuery([i.title, i.category, member?.fleet, i.driver, member?.name], q);
  }).slice(0, limit);
  return {members: foundMembers, incidents: foundIncidents};
}

/** Últimos relevos, del más reciente al más antiguo. */
export function latestHandovers(handovers: Item[] = [], limit = 5): Item[] {
  return [...handovers]
    .sort((a, b) => Date.parse(b.created || b.at || '') - Date.parse(a.created || a.at || ''))
    .slice(0, limit);
}

export type CountRow = {key: string; label: string; count: number; open: number; resolved: number; urgent: number};
export type MonthlyStats = {
  month: string;
  total: number;
  open: number;
  resolved: number;
  urgent: number;
  annulled: number;
  discarded: number;
  byCategory: CountRow[];
  byDelegate: CountRow[];
  byMember: CountRow[];
  incidents: Item[];
};

function countRows(incidents: Item[], keyOf: (i: Item) => {key: string; label: string}): CountRow[] {
  const rows = new Map<string, CountRow>();
  for (const incident of incidents) {
    const {key, label} = keyOf(incident);
    const row = rows.get(key) || {key, label, count: 0, open: 0, resolved: 0, urgent: 0};
    row.count += 1;
    if (OPEN_STATUSES.includes(incident.status)) row.open += 1;
    if (incident.status === 'resolved') row.resolved += 1;
    if (incident.priority === 'urgent') row.urgent += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * Cifras de un mes ('YYYY-MM') según la fecha de creación registrada,
 * con el mismo criterio de corte por fecha que ya usa el filtro de
 * incidencias (created.slice(0, 10)).
 */
export function monthlyStats(
  incidents: Item[] = [],
  members: Item[] = [],
  month: string,
): MonthlyStats {
  const inMonth = incidents.filter((i) => String(i.created || '').slice(0, 7) === month);
  const memberById = new Map(members.map((m) => [m.id, m]));
  return {
    month,
    total: inMonth.length,
    open: inMonth.filter((i) => OPEN_STATUSES.includes(i.status)).length,
    resolved: inMonth.filter((i) => i.status === 'resolved').length,
    urgent: inMonth.filter((i) => i.priority === 'urgent').length,
    annulled: inMonth.filter((i) => i.status === 'annulled').length,
    discarded: inMonth.filter((i) => i.status === 'discarded').length,
    byCategory: countRows(inMonth, (i) => ({key: i.category || '—', label: i.category || '—'})),
    byDelegate: countRows(inMonth, (i) => ({
      key: i.author || i.authorName || '—',
      label: i.authorName || i.author || '—',
    })),
    byMember: countRows(inMonth, (i) => {
      const member = memberById.get(i.memberId);
      return {
        key: i.memberId || '—',
        label: member ? `${member.fleet} · ${member.name}` : (i.driver || '—'),
      };
    }),
    incidents: inMonth,
  };
}

/** Mes actual en Europe/Madrid, formato 'YYYY-MM' para <input type="month">. */
export function currentMonth(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Madrid'}).format(now).slice(0, 7);
}
