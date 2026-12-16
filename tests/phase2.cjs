/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const load = require('./load.cjs');
for (const directory of ['lib', 'supabase/functions/taximes-api']) {
  const {seed, visible} = load(directory + '/model.ts');
  const {apply} = load(directory + '/actions.ts');
  const root = {id:'root', name:'Root', role:'root', status:'active', email:'root@x'};
  const admin = {id:'admin', name:'Admin', role:'admin', status:'active'};
  const delegate = {id:'del', name:'Del', role:'delegate', status:'active', email:'del@x', phone:'600'};
  const other = {id:'del2', name:'Del2', role:'delegate', status:'active'};
  const newcomer = {id:'new', name:'New', role:'pending', status:'pending', email:'new@x'};
  const s = seed(root); s.users = [root, admin, delegate, other, newcomer];
  s.members.push({id:'real-3835', fleet:'3835', name:'Titular Real', plate:'1234ABC', status:'active', demo:false,
    drivers:[{id:'d1', name:'Titular Real', phone:'645000000'}], email:'titular@x', history:[], restrictions:[]});

  // Acceso restringido delegado: sin documentos, encuestas, sanciones ni demo; con incidencias/cuadrante/chat.
  const dv = visible(s, delegate);
  assert.deepEqual(dv.documents, []); assert.deepEqual(dv.polls, []);
  assert.ok(dv.members.every(m => !m.demo && (m.restrictions || []).length === 0));
  assert.ok(dv.users.every(u => !u.demo));
  assert.ok(dv.incidents.every(i => !i.demo));
  assert.equal(dv.users.find(u => u.id === 'root').email, undefined);
  assert.equal(dv.users.find(u => u.id === 'del').email, 'del@x');
  assert.deepEqual(dv.locations, []);
  assert.throws(() => apply(s, delegate, {type:'document.read', id:'doc-1'}), /administración/);
  assert.throws(() => apply(s, delegate, {type:'poll.vote', id:'poll-1', option:0}), /administración/);
  assert.throws(() => apply(s, delegate, {type:'demo.purge'}), /administración/);

  // Alta por número de asociado: vincula y copia datos; número inexistente = error claro.
  assert.throws(() => apply(s, admin, {type:'user.update', id:'new', role:'delegate', status:'active', fleetNumber:'9999'}), /No existe ningún asociado con el número 9999/);
  apply(s, admin, {type:'user.update', id:'new', role:'delegate', status:'active', fleetNumber:'3835'});
  assert.equal(newcomer.memberId, 'real-3835'); assert.equal(newcomer.fleet, '3835');
  assert.equal(newcomer.name, 'Titular Real'); assert.equal(newcomer.phone, '645000000'); assert.equal(newcomer.email, 'titular@x');

  // Alta por número: una ficha de baja no se puede vincular, solo consultar.
  s.members.push({id:'real-4000', fleet:'4000', name:'Titular Baja', plate:'9999ZZZ', status:'inactive', demo:false,
    drivers:[{id:'d2', name:'Titular Baja', phone:'645111111'}], history:[], restrictions:[]});
  const newcomer2 = {id:'new2', name:'New2', role:'pending', status:'pending', email:'new2@x'};
  s.users.push(newcomer2);
  assert.throws(() => apply(s, admin, {type:'user.update', id:'new2', role:'delegate', status:'active', fleetNumber:'4000'}), /está de baja.*solo se puede consultar/);
  assert.throws(() => apply(s, admin, {type:'user.update', id:'new2', role:'reservation', status:'active', fleetNumber:'4000', reservationTypes:['ADAPTADO']}), /está de baja.*solo se puede consultar/);
  assert.equal(newcomer2.memberId, undefined); assert.equal(newcomer2.status, 'pending');

  // Disponibilidad 24 h: propio o admin; otro delegado no.
  assert.throws(() => apply(s, other, {type:'delegate.availability', userId:'del', onDuty:false}), /propia disponibilidad/);
  apply(s, delegate, {type:'delegate.availability', onDuty:false});
  assert.equal(delegate.onDuty24h, false);
  apply(s, admin, {type:'delegate.availability', userId:'del', onDuty:true});
  assert.equal(delegate.onDuty24h, true);

  // Ubicación con consentimiento: solo root la recibe; admin/delegate no.
  assert.throws(() => apply(s, delegate, {type:'location.update', lat:41.38, lng:2.17}), /Activa primero/);
  apply(s, delegate, {type:'location.share', sharing:true});
  apply(s, delegate, {type:'location.update', lat:41.38, lng:2.17, accuracy:12});
  assert.equal(visible(s, root).locations.length, 1);
  assert.equal(visible(s, root).locations[0].userId, 'del');
  assert.deepEqual(visible(s, admin).locations, []);
  assert.deepEqual(visible(s, other).locations, []);
  assert.equal(visible(s, admin).users.find(u => u.id === 'del').locationSharing, undefined);
  assert.throws(() => apply(s, delegate, {type:'location.update', lat:999, lng:0}), /no válida/);
  apply(s, delegate, {type:'location.share', sharing:false});
  assert.deepEqual(visible(s, root).locations, [], 'al desactivar se borra la posición');

  // Limpieza demo: solo admin, solo registros demo, datos reales intactos.
  const realMembers = s.members.filter(m => !m.demo).length;
  apply(s, admin, {type:'demo.purge'});
  assert.ok(s.users.every(u => !u.demo)); assert.ok(s.members.every(m => !m.demo));
  assert.equal(s.members.length, realMembers);
  assert.ok(s.members.some(m => m.id === 'real-3835'));
  assert.ok(s.incidents.every(i => !i.demo)); assert.ok(s.documents.every(d => d.id !== 'doc-1'));
  assert.ok(s.polls.every(p => p.id !== 'poll-1'));
  assert.ok(s.users.some(u => u.id === 'root'));
}
console.log('PASS phase2: restricted delegate access, fleet-number signup, 24h availability, root-only location with consent, demo purge (client/Edge parity).');
