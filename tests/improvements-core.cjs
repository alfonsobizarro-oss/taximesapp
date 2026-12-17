/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const load = require('./load.cjs');

const hoursAgo = h => new Date(Date.now() - h * 3600000).toISOString();
const daysAgo = d => hoursAgo(d * 24);
const todayMadrid = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Madrid'}).format(new Date());
const future = days => new Date(Date.now() + days * 86400000).toISOString();

for (const directory of ['lib', 'supabase/functions/taximes-api']) {
  const {visible, categories} = load(directory + '/model.ts');
  const {apply} = load(directory + '/actions.ts');
  const alerts = load(directory + '/alerts.ts');
  const {suggestAssignees} = load(directory + '/reservations.ts');

  const root = {id: 'root', name: 'Root', role: 'root', status: 'active'};
  const admin = {id: 'admin', name: 'Admin', role: 'admin', status: 'active'};
  const delegate = {id: 'del', name: 'Del', role: 'delegate', status: 'active'};
  const delegate2 = {id: 'del2', name: 'Del Dos', role: 'delegate', status: 'active'};
  const reservationUser = {id: 'res', name: 'Res', role: 'reservation', status: 'active', memberId: 'm-res', reservationTypes: ['ADAPTADO', 'MONOVOLUMEN']};

  const baseState = () => ({
    users: [root, admin, delegate, delegate2, reservationUser],
    members: [
      {id: 'm1', fleet: '101', name: 'Titular Uno', plate: '1111AAA', model: 'Toyota Prius+', requirements: ['6 plazas'], status: 'active', drivers: [{id: 'd1', name: 'Titular Uno'}], history: [], restrictions: []},
      {id: 'm-res', fleet: '202', name: 'Res', plate: '2222BBB', model: 'Mercedes Vito', requirements: ['7 plazas'], status: 'active', drivers: [{id: 'd2', name: 'Res'}], history: [], restrictions: []},
    ],
    incidents: [],
    shifts: [{id: 'sh1', userId: 'del', start: todayMadrid() + 'T06:00', end: todayMadrid() + 'T18:00', status: 'confirmed'}],
    messages: [], documents: [], polls: [], notifications: [], audit: [],
    categories: [...categories], coverageRequests: [], reservations: [],
    adviserStatuses: [], substitutions: [], locations: [], handovers: [], pushSubscriptions: [],
  });
  const incident = (over = {}) => ({
    id: 'inc-' + Math.random().toString(36).slice(2), memberId: 'm1', category: categories[0],
    title: 'Incidencia', description: 'Detalle', priority: 'normal', status: 'pending',
    author: 'del', authorName: 'Del', created: hoursAgo(1), comments: [], files: [], measures: [], ...over,
  });

  // --- Relevo de turno: permisos, visibilidad y límite de 100 ---
  {
    const s = baseState();
    apply(s, delegate, {type: 'handover.create', text: 'Queda pendiente la flota 101.', shiftKind: 'night'});
    assert.equal(s.handovers.length, 1);
    assert.equal(s.handovers[0].author, 'del');
    assert.equal(s.handovers[0].authorName, 'Del');
    assert.equal(s.handovers[0].shiftKind, 'night');
    assert.equal(visible(s, admin).handovers.length, 1);
    assert.equal(visible(s, delegate2).handovers.length, 1);
    assert.deepEqual(visible(s, reservationUser).handovers, [], 'reservation no ve relevos');
    assert.ok(visible(s, delegate2).notifications.some(n => n.kind === 'handover' && n.section === 'schedule'));
    assert.ok(!visible(s, reservationUser).notifications.some(n => n.kind === 'handover'), 'reservation no recibe el aviso de relevo');
    assert.throws(() => apply(s, reservationUser, {type: 'handover.create', text: 'Hola'}), /limitado a reservas/);
    assert.throws(() => apply(s, delegate, {type: 'handover.create', text: '   '}), /obligatorios/);
    assert.throws(() => apply(s, delegate, {type: 'handover.create', text: 'x'.repeat(2001)}), /obligatorios/);
    assert.throws(() => apply(s, delegate, {type: 'handover.create', text: 'Hola', shiftKind: 'tarde'}), /Turno no válido/);
    s.handovers = Array.from({length: 100}, (_, i) => ({id: 'h' + i, author: 'del', authorName: 'Del', text: 'old ' + i, created: hoursAgo(i + 1)}));
    apply(s, admin, {type: 'handover.create', text: 'Relevo nuevo'});
    assert.equal(s.handovers.length, 100);
    assert.equal(s.handovers[0].text, 'Relevo nuevo');
    assert.ok(!s.handovers.some(h => h.id === 'h99'), 'se descarta el más antiguo');
  }

  // --- Foto/voz en incidencias + aviso de reincidencia al crear ---
  {
    const s = baseState();
    s.incidents = [
      incident({created: daysAgo(1), status: 'resolved'}),
      incident({created: daysAgo(2), status: 'review'}),
      incident({created: daysAgo(1), status: 'annulled'}),
      incident({created: daysAgo(1), status: 'discarded'}),
      incident({created: daysAgo(40), status: 'resolved'}),
    ];
    assert.equal(alerts.repeatOffenderCount(s.incidents, 'm1'), 2, 'anuladas/descartadas y fuera de 30 días no cuentan');
    apply(s, delegate, {
      type: 'incident.create', memberId: 'm1', category: categories[0], title: 'Suciedad', description: 'Foto adjunta',
      files: [
        {id: 'file-foto', name: 'foto.jpg', type: 'image/jpeg', size: 123, extra: 'no debe guardarse'},
        {id: 'file-voz', name: 'voz.webm', type: 'audio/webm', size: 456},
        {id: 'file-pdf', name: 'parte.pdf', type: 'application/pdf', size: 789},
      ],
    });
    const created = s.incidents[0];
    assert.deepEqual(created.files.map(f => f.kind), ['foto', 'audio', 'archivo']);
    assert.equal(created.files[0].extra, undefined, 'solo se guardan campos conocidos del archivo');
    assert.ok(s.notifications.some(n => n.target === 'all' && n.title === 'Nueva incidencia · Flota 101'));
    const repeat = s.notifications.filter(n => n.kind === 'repeat-offender');
    assert.equal(repeat.length, 1);
    assert.equal(repeat[0].target, 'admins');
    assert.equal(repeat[0].title, 'Reincidencia · Flota 101 · 3 incidencias en 30 días');
    assert.ok(visible(s, admin).notifications.some(n => n.kind === 'repeat-offender'));
    assert.ok(!visible(s, delegate).notifications.some(n => n.kind === 'repeat-offender'), 'el aviso de reincidencia es solo para admins');
    // Segunda incidencia el mismo día: no se repite el aviso de reincidencia.
    apply(s, delegate, {type: 'incident.create', memberId: 'm1', category: categories[1], title: 'Otra', description: 'Detalle'});
    assert.equal(s.notifications.filter(n => n.kind === 'repeat-offender').length, 1, 'dedupe por día y asociado');
    // Aportación con nota de voz; reservation no ve incidencias ni archivos.
    apply(s, delegate2, {type: 'incident.comment', id: created.id, text: 'Escuchad esto', files: [{id: 'file-voz-2', name: 'nota.m4a', type: 'audio/mp4'}]});
    assert.equal(created.comments[0].files[0].kind, 'audio');
    assert.ok(visible(s, delegate).incidents[0].files.length >= 0);
    assert.deepEqual(visible(s, reservationUser).incidents, []);
    // Validación de archivos.
    const before = s.incidents.length;
    const six = Array.from({length: 6}, (_, i) => ({id: 'f' + i, type: 'image/png'}));
    assert.throws(() => apply(s, delegate, {type: 'incident.create', memberId: 'm1', category: categories[0], title: 'X', description: 'Y', files: six}), /Máximo 5 archivos/);
    assert.throws(() => apply(s, delegate, {type: 'incident.create', memberId: 'm1', category: categories[0], title: 'X', description: 'Y', files: [{type: 'image/png'}]}), /Archivo no válido/);
    assert.throws(() => apply(s, delegate, {type: 'incident.create', memberId: 'm1', category: categories[0], title: 'X', description: 'Y', files: [{id: 42, type: 'image/png'}]}), /Archivo no válido/);
    assert.equal(s.incidents.length, before, 'una validación fallida no crea la incidencia');
  }

  // --- Escalado: niveles y prioridad efectiva sin mutar la guardada ---
  {
    const now = new Date();
    assert.equal(alerts.escalationLevel(incident({created: hoursAgo(23)}), now), 0);
    assert.equal(alerts.escalationLevel(incident({created: hoursAgo(25)}), now), 1);
    assert.equal(alerts.escalationLevel(incident({created: hoursAgo(49)}), now), 2);
    assert.equal(alerts.escalationLevel(incident({created: hoursAgo(72), status: 'resolved'}), now), 0);
    assert.equal(alerts.escalationLevel(incident({created: hoursAgo(72), status: 'annulled'}), now), 0);
    const old = incident({created: hoursAgo(25)});
    assert.equal(alerts.effectivePriority(old, now), 'high');
    assert.equal(alerts.effectivePriority(incident({created: hoursAgo(49)}), now), 'urgent');
    assert.equal(alerts.effectivePriority(incident({created: hoursAgo(1), priority: 'urgent'}), now), 'urgent');
    assert.equal(old.priority, 'normal', 'la prioridad guardada no se muta');
  }

  // --- alerts.sync: sin apuntarse + reincidencia + escalado, idempotente ---
  {
    const s = baseState();
    s.users.push({id: 'del-blocked', name: 'Bloqueado', role: 'delegate', status: 'blocked'});
    s.users.push({id: 'del-demo', name: 'Demo', role: 'delegate', status: 'active', demo: true});
    s.incidents = [
      incident({id: 'inc-old', created: hoursAgo(30), title: 'Abierta vieja'}),
      incident({created: daysAgo(3), status: 'resolved'}),
      incident({created: daysAgo(4), status: 'resolved'}),
      incident({created: daysAgo(5), status: 'resolved'}),
    ];
    apply(s, admin, {type: 'alerts.sync'});
    const byKind = kind => s.notifications.filter(n => n.kind === kind);
    assert.equal(byKind('delegate-no-shift').length, 1, 'solo Del Dos: Del tiene turno hoy, bloqueado y demo no cuentan');
    assert.equal(byKind('delegate-no-shift')[0].userId, 'del2');
    assert.equal(byKind('delegate-no-shift')[0].target, 'admins');
    assert.equal(byKind('repeat-offender').length, 1);
    assert.equal(byKind('incident-escalation').length, 1);
    assert.equal(byKind('incident-escalation')[0].level, 1);
    const total = s.notifications.length;
    apply(s, delegate, {type: 'alerts.sync'});
    apply(s, admin, {type: 'alerts.sync'});
    assert.equal(s.notifications.length, total, 'alerts.sync es idempotente');
    assert.ok(!visible(s, delegate).notifications.some(n => n.kind === 'delegate-no-shift'), 'avisos a admins no visibles para delegados');
    assert.throws(() => apply(s, reservationUser, {type: 'alerts.sync'}), /limitado a reservas/);
    // Al pasar a nivel 2 se genera un aviso nuevo, una sola vez.
    const later = new Date(Date.now() + 25 * 3600000);
    alerts.syncAlerts(s, later);
    alerts.syncAlerts(s, later);
    assert.equal(s.notifications.filter(n => n.kind === 'incident-escalation' && n.level === 2).length, 1);
    assert.equal(s.notifications.filter(n => n.kind === 'incident-escalation' && n.level === 1).length, 1);
  }

  // --- Web push: suscripciones propias, validación, dedupe y visibilidad ---
  {
    const s = baseState();
    const keys = {p256dh: 'BExampleP256dhKey_0123456789-abcdefghijklmnopqrstuv', auth: 'authSecret_0123456789'};
    const sub = endpoint => ({subscription: {endpoint, keys}});
    apply(s, delegate, {type: 'push.subscribe', ...sub('https://push.example.com/del')});
    apply(s, delegate, {type: 'push.subscribe', subscription: {endpoint: 'https://push.example.com/del', keys: {...keys, auth: 'authSecret_9876543210'}}});
    assert.equal(s.pushSubscriptions.length, 1, 'dedupe por endpoint');
    assert.ok(s.pushSubscriptions[0].id, 'cada suscripción lleva id para tx_records');
    assert.equal(s.pushSubscriptions[0].keys.auth, 'authSecret_9876543210', 'se actualizan las claves');
    apply(s, admin, {type: 'push.subscribe', ...sub('https://push.example.com/admin')});
    apply(s, reservationUser, {type: 'push.subscribe', ...sub('https://push.example.com/res')});
    assert.deepEqual(visible(s, delegate).pushSubscriptions.map(p => p.endpoint), ['https://push.example.com/del']);
    assert.deepEqual(visible(s, admin).pushSubscriptions.map(p => p.endpoint), ['https://push.example.com/admin'], 'ni admins ven endpoints ajenos');
    assert.deepEqual(visible(s, reservationUser).pushSubscriptions.map(p => p.endpoint), ['https://push.example.com/res']);
    assert.throws(() => apply(s, delegate, {type: 'push.subscribe', ...sub('http://push.example.com/x')}), /no válida/);
    assert.throws(() => apply(s, delegate, {type: 'push.subscribe', subscription: {endpoint: 'https://push.example.com/x'}}), /no válida/);
    assert.throws(() => apply(s, delegate, {type: 'push.subscribe', subscription: {endpoint: 'https://push.example.com/x', keys: {p256dh: 'con espacios no vale', auth: keys.auth}}}), /no válida/);
    // Destinatarios según el aviso, sin enviar nada todavía.
    const targets = n => alerts.pushTargetsForNotification(s, n).map(p => p.userId).sort();
    assert.deepEqual(targets({target: 'admins', section: 'incidents'}), ['admin']);
    assert.deepEqual(targets({target: 'all', section: 'schedule'}), ['admin', 'del'], 'reservation no recibe avisos generales');
    assert.deepEqual(targets({target: 'res', section: 'reservations'}), ['res']);
    assert.deepEqual(targets({target: 'res', section: 'incidents'}), []);
    // El mismo endpoint en otra cuenta pasa a esa cuenta.
    apply(s, admin, {type: 'push.subscribe', ...sub('https://push.example.com/del')});
    assert.equal(s.pushSubscriptions.find(p => p.endpoint === 'https://push.example.com/del').userId, 'admin');
    assert.deepEqual(visible(s, delegate).pushSubscriptions, []);
    // Baja: solo la propia e idempotente.
    apply(s, delegate, {type: 'push.unsubscribe', endpoint: 'https://push.example.com/admin'});
    assert.ok(s.pushSubscriptions.some(p => p.endpoint === 'https://push.example.com/admin'), 'no se puede dar de baja una suscripción ajena');
    apply(s, admin, {type: 'push.unsubscribe', endpoint: 'https://push.example.com/admin'});
    apply(s, admin, {type: 'push.unsubscribe', endpoint: 'https://push.example.com/admin'});
    assert.ok(!s.pushSubscriptions.some(p => p.endpoint === 'https://push.example.com/admin'));
  }

  // --- Turno sin delegado + aviso push de prueba ---
  {
    const s = baseState();
    s.shifts = [];
    // 2026-12-17 17:00 Madrid (16:00 UTC): noche de hoy empieza en 1 h y
    // nadie la cubre; el día de hoy ya casi termina y tampoco hay delegado.
    const at = new Date('2026-12-17T16:00:00Z');
    alerts.syncAlerts(s, at);
    alerts.syncAlerts(s, at);
    const uncovered = s.notifications.filter(n => n.kind === 'shift-uncovered');
    assert.equal(uncovered.length, 2, 'día y noche sin delegado, sin duplicar');
    assert.ok(uncovered.every(n => n.target === 'all' && n.section === 'schedule'));
    assert.ok(visible(s, delegate).notifications.some(n => n.kind === 'shift-uncovered'));
    assert.ok(!visible(s, reservationUser).notifications.some(n => n.kind === 'shift-uncovered'));
    // Con un delegado apuntado a la noche, ese periodo ya no avisa.
    const s2 = baseState();
    s2.shifts = [{id: 'sh-n', userId: 'del', start: '2026-12-17T18:00', end: '2026-12-18T06:00', status: 'confirmed'}];
    alerts.syncAlerts(s2, at);
    assert.ok(!s2.notifications.some(n => n.kind === 'shift-uncovered' && n.shiftKind === 'night'));
    // Un admin apuntado no cubre el turno de delegado.
    const s3 = baseState();
    s3.shifts = [{id: 'sh-a', userId: 'admin', start: '2026-12-17T18:00', end: '2026-12-18T06:00', status: 'confirmed'}];
    alerts.syncAlerts(s3, at);
    assert.ok(s3.notifications.some(n => n.kind === 'shift-uncovered' && n.shiftKind === 'night'));
    // Push de prueba: exige suscripción propia y limita a 1 por minuto.
    assert.throws(() => apply(s, delegate, {type: 'push.test'}), /no tiene avisos activados/);
    const keys = {p256dh: 'BExampleP256dhKey_0123456789-abcdefghijklmnopqrstuv', auth: 'authSecret_0123456789'};
    apply(s, delegate, {type: 'push.subscribe', subscription: {endpoint: 'https://push.example.com/test', keys}});
    apply(s, delegate, {type: 'push.test'});
    assert.ok(s.notifications.some(n => n.kind === 'push-test' && n.target === 'del'));
    assert.throws(() => apply(s, delegate, {type: 'push.test'}), /Espera un minuto/);
    assert.deepEqual(alerts.pushTargetsForNotification(s, s.notifications.find(n => n.kind === 'push-test')).map(p => p.userId), ['del']);
  }

  // --- Cifras mensuales ---
  {
    const members = [
      {id: 'm1', fleet: '101', name: 'Titular Uno'},
      {id: 'm2', fleet: '55', name: 'Titular Dos'},
    ];
    const users = [delegate, delegate2];
    const at = (iso, over = {}) => incident({created: iso, ...over});
    const incidents = [
      at('2026-11-03T12:00:00Z', {category: categories[0], author: 'del', authorName: 'Del', status: 'pending'}),
      at('2026-11-04T12:00:00Z', {category: categories[0], author: 'del', authorName: 'Del', status: 'resolved'}),
      at('2026-11-05T12:00:00Z', {category: categories[2], author: 'del2', authorName: 'Del Dos', status: 'review', memberId: 'm2'}),
      // 31 oct 23:30 UTC ya es 1 nov en Madrid: cuenta en noviembre.
      at('2026-10-31T23:30:00Z', {category: categories[2], author: 'del2', authorName: 'Del Dos', status: 'resolved', memberId: 'm2'}),
      at('2026-11-06T12:00:00Z', {status: 'annulled'}),
      at('2026-11-07T12:00:00Z', {status: 'discarded'}),
      at('2026-12-01T12:00:00Z', {status: 'pending'}),
    ];
    const stats = alerts.monthlyStats(incidents, members, users, '2026-11');
    assert.equal(stats.total, 4);
    assert.equal(stats.open, 2);
    assert.equal(stats.resolved, 2);
    assert.equal(stats.excluded, 2, 'anuladas y descartadas aparte');
    assert.deepEqual(stats.byCategory.map(r => [r.category, r.total]), [[categories[0], 2], [categories[2], 2]]);
    assert.deepEqual(stats.byAuthor.map(r => [r.authorName, r.total, r.open, r.resolved]), [['Del', 2, 1, 1], ['Del Dos', 2, 1, 1]]);
    assert.deepEqual(stats.byMember.map(r => [r.fleet, r.name, r.total]), [['55', 'Titular Dos', 2], ['101', 'Titular Uno', 2]]);
    assert.throws(() => alerts.monthlyStats(incidents, members, users, '2026-13'), /YYYY-MM/);
  }

  // --- Sugerencia de asignación ---
  {
    const member = (id, fleet, seats, over = {}) => ({
      id, fleet, name: 'Titular ' + fleet, plate: fleet + 'XYZ', model: 'Modelo ' + fleet,
      requirements: [seats + ' plazas'], status: 'active', drivers: [], history: [], restrictions: [], ...over,
    });
    const resUser = (id, memberId, types = ['ADAPTADO'], over = {}) => ({
      id, name: 'Asociado ' + id, role: 'reservation', status: 'active', memberId, reservationTypes: types, ...over,
    });
    const s = baseState();
    s.members = [
      member('ma', '301', 7), member('mb', '302', 6), member('mc', '303', 8),
      member('md', '304', 4), member('me', '305', 7), member('mf', '306', 7, {status: 'inactive'}),
      member('mg', '307', 7),
    ];
    s.users = [
      resUser('a', 'ma'), resUser('b', 'mb'), resUser('c', 'mc'), resUser('d', 'md'),
      resUser('e', 'me', ['MONOVOLUMEN']), resUser('f', 'mf'), resUser('g', 'mg', ['ADAPTADO'], {status: 'blocked'}),
    ];
    s.reservations = [
      {id: 'r1', kind: 'ADAPTADO', status: 'assigned', assignedTo: 'a', start: future(2)},
      {id: 'r2', kind: 'ADAPTADO', status: 'assigned', assignedTo: 'a', start: future(3)},
      {id: 'r3', kind: 'ADAPTADO', status: 'assigned', assignedTo: 'b', start: future(-1)},
      {id: 'r4', kind: 'ADAPTADO', status: 'cancelled', assignedTo: 'c', start: future(2)},
    ];
    const reservation = {id: 'new', kind: 'ADAPTADO', status: 'pending', passengers: 6, start: future(5)};
    const suggestions = suggestAssignees(s, reservation);
    assert.deepEqual(suggestions.map(x => x.userId), ['b', 'c', 'a'],
      'menos reservas futuras primero; a igualdad, plazas más ajustadas; sin plazas/autorización/ficha activa quedan fuera');
    assert.equal(suggestions[0].seats, 6);
    assert.equal(suggestions[0].fleet, '302');
    assert.equal(suggestions[0].plate, '302XYZ');
    assert.ok(suggestions[0].reasons.some(r => r.includes('Sin reservas asignadas futuras')));
    assert.ok(suggestions[2].reasons.some(r => r.includes('2 reservas asignadas futuras')));
    assert.ok(suggestions.every(x => typeof x.score === 'number' && x.model && x.name));
    // Sin pasajeros también entra el de 4 plazas.
    const noPassengers = suggestAssignees(s, {...reservation, passengers: null});
    assert.ok(noPassengers.some(x => x.userId === 'd'));
  }

  // --- Reserva asignada/publicada avisa al asociado ---
  {
    const s = baseState();
    s.reservations = [{
      id: 'res-1', start: future(2), pickup: 'A', destination: 'B', kind: 'ADAPTADO',
      observations: '', customerType: '', requirements: '', passengers: 2,
      status: 'pending', published: true, assignedTo: null, revision: 'rev-1',
    }, {
      id: 'res-2', start: future(3), pickup: 'A', destination: 'B', kind: 'ADAPTADO',
      observations: '', customerType: '', requirements: '', passengers: 2,
      status: 'pending', published: false, assignedTo: null, revision: 'rev-2',
    }];
    apply(s, reservationUser, {type: 'reservation.accept', id: 'res-1', confirm: true});
    assert.ok(s.notifications.some(n => n.target === 'res' && n.section === 'reservations' && /Servicio asignado/.test(n.title)));
    assert.ok(visible(s, reservationUser).notifications.some(n => /Servicio asignado/.test(n.title)));
    assert.ok(!visible(s, delegate).notifications.some(n => n.section === 'reservations'), 'delegados no ven avisos de reservas');
    apply(s, admin, {type: 'reservation.publish', id: 'res-2'});
    assert.ok(s.notifications.some(n => n.target === 'res' && /Nuevo servicio disponible/.test(n.title)));
  }
}
console.log('PASS improvements-core: handovers, incident files, repeat/escalation/no-shift alerts, push subscriptions, monthly stats, assignee suggestions, reservation notices (client/Edge parity).');
