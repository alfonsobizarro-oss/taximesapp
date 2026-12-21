/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const load = require('./load.cjs');
for (const directory of ['lib', 'supabase/functions/taximes-api']) {
  const {seed, visible} = load(directory + '/model.ts');
  const {apply} = load(directory + '/actions.ts');
  const {pushTargetsForNotification} = load(directory + '/alerts.ts');
  const root = {id:'root', name:'Root', role:'root', status:'active'};
  const admin = {id:'admin', name:'Admin', role:'admin', status:'active'};
  const delegate = {id:'del', name:'Del Disponible', role:'delegate', status:'active', fleet:'111', email:'del@x', phone:'600', lastSeenAt:new Date().toISOString()};
  const car = {id:'car1', name:'Coche Conectado', role:'reservation', status:'active', fleet:'999', lastSeenAt:new Date().toISOString()};
  const offDuty = {id:'del2', name:'Del Fuera', role:'delegate', status:'active', fleet:'222', onDuty24h:false};
  const newcomer = {id:'new', name:'Operadora', role:'pending', status:'pending', email:'op@x'};
  const newcomer2 = {id:'new2', name:'Operador Dos', role:'pending', status:'pending'};
  const s = seed(root); s.users = [root, admin, delegate, offDuty, newcomer, newcomer2, car];

  // Solo administración crea/autoriza centrales; nombres únicos.
  assert.throws(() => apply(s, delegate, {type:'central.save', name:'Central A', status:'active'}), /administración/);
  apply(s, admin, {type:'central.save', name:'Central A', status:'active', available:true});
  apply(s, admin, {type:'central.save', name:'Central B', status:'active', available:false});
  const [a, b] = s.centrals;
  assert.throws(() => apply(s, admin, {type:'central.save', name:'central a', status:'active'}), /Ya existe/);

  // Asignación de cuentas a una central concreta.
  assert.throws(() => apply(s, admin, {type:'user.update', id:'new', role:'central', status:'active'}), /Selecciona la central/);
  apply(s, admin, {type:'user.update', id:'new', role:'central', status:'active', centralId:a.id});
  apply(s, admin, {type:'user.update', id:'new2', role:'central', status:'active', centralId:b.id});
  assert.equal(newcomer.centralName, 'Central A');
  // Presencia real: sin latido nadie sale conectado/disponible (nada de «siempre activa»).
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Central A').availableNow, false);
  apply(s, newcomer, {type:'presence.ping'}); apply(s, newcomer2, {type:'presence.ping'});
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Central A').availableNow, true);
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Central B').availableNow, false, 'B conectada pero interruptor no disponible');

  // Central: solo comunicación, solo delegados disponibles (el no disponible ni aparece), sin datos sensibles.
  const cv = visible(s, newcomer);
  assert.deepEqual(cv.members, []); assert.deepEqual(cv.incidents, []); assert.deepEqual(cv.shifts, []);
  assert.deepEqual(cv.documents, []); assert.deepEqual(cv.polls, []); assert.deepEqual(cv.locations, []);
  assert.deepEqual(cv.centrals.map(c=>c.name), ['Central A','Central B'], 'la central ve todos los canales');
  assert.deepEqual(cv.users.filter(u=>u.role==='delegate').map(u=>u.name), ['Del Disponible']);
  assert.equal(cv.users.find(u=>u.id==='del').email, undefined);
  assert.equal(cv.users.find(u=>u.id==='del').available, true);
  assert.throws(() => apply(s, newcomer, {type:'incident.create', memberId:'x', category:'Varios', title:'x', description:'x'}), /limitado a Comunicación/);
  assert.throws(() => apply(s, newcomer, {type:'chat.send', channel:'general', text:'hola'}), /canales de centrales disponibles/);
  apply(s, newcomer, {type:'chat.send', channel:'central:'+b.id, text:'hola en B'}); // central entra en todos los canales

  // Delegado: solo centrales disponibles aparecen; la no disponible ni aparece ni recibe mensajes.
  const dv = visible(s, delegate);
  assert.deepEqual(dv.centrals.map(c=>c.name), ['Central A','Central B']);
  assert.deepEqual(dv.centrals.filter(c=>c.availableNow).map(c=>c.name), ['Central A'], 'verde solo la disponible de verdad');
  apply(s, delegate, {type:'chat.send', channel:'central:'+b.id, text:'hola'}); // hay central conectada (A) dentro del canal B

  // Chat central <-> delegados + nota de voz push-to-talk (audio) + avisos.
  apply(s, newcomer, {type:'chat.send', channel:'central:'+a.id, text:'', files:[{id:'f1', name:'nota-de-voz.webm', type:'audio/webm', size:123}]});
  apply(s, delegate, {type:'chat.send', channel:'central:'+a.id, text:'Recibido'});
  assert.equal(visible(s, newcomer).messages.filter(m=>m.channel==='central:'+a.id).length, 2);
  assert.equal(visible(s, delegate).messages.filter(m=>m.channel==='central:'+a.id).length, 2);
  assert.equal(visible(s, newcomer2).messages.filter(m=>m.channel==='central:'+a.id).length, 2, 'todas las centrales acceden a todos los canales disponibles');
  assert.deepEqual(visible(s, newcomer2).centrals.map(c=>c.name), ['Central A','Central B'], 've el canal disponible ajeno y el propio no disponible solo para ponerse disponible');
  assert.ok(s.notifications.some(n=>n.target==='delegates'&&n.section==='centrals'&&/Nota de voz de Central A/.test(n.title)));
  assert.ok(s.notifications.some(n=>n.target==='central:'+a.id&&/Mensaje de delegados/.test(n.title)));

  // Al estar disponible B, la central A también entra y habla en B.
  apply(s, newcomer2, {type:'central.availability', available:true});
  assert.deepEqual(visible(s, newcomer).centrals.map(c=>c.name), ['Central A','Central B']);
  assert.deepEqual(visible(s, delegate).centrals.map(c=>c.name), ['Central A','Central B']);
  apply(s, newcomer, {type:'chat.send', channel:'central:'+b.id, text:'Hola desde A en el canal B'});
  assert.equal(visible(s, newcomer2).messages.filter(m=>m.channel==='central:'+b.id).length, 3);
  assert.equal(visible(s, delegate).messages.filter(m=>m.channel==='central:'+b.id).length, 3);
  assert.ok(s.notifications.some(n=>n.target==='delegates'&&/Mensaje de Central A en Central B/.test(n.title)));
  apply(s, newcomer2, {type:'central.availability', available:false});
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Central B').availableNow, false, 'B deja de salir verde');

  // Disponibilidad de la central: al ponerse no disponible desaparece para delegados.
  apply(s, newcomer, {type:'central.availability', available:false});
  assert.equal(visible(s, delegate).centrals.find(c=>c.name==='Central A').availableNow, false);
  assert.throws(() => apply(s, delegate, {type:'chat.send', channel:'central:'+a.id, text:'hola'}), /ninguna central conectada/);
  assert.equal(visible(s, newcomer).centrals.length, 2, 'la central sigue viendo todos los canales');
  
  apply(s, newcomer, {type:'central.availability', available:true});
  assert.deepEqual(visible(s, delegate).centrals.filter(c=>c.availableNow).map(c=>c.name), ['Central A']);

  // Delegado no disponible desaparece de la vista de la central.
  apply(s, delegate, {type:'delegate.availability', onDuty:false});
  assert.deepEqual(visible(s, newcomer).users.filter(u=>u.role==='delegate'), []);
  apply(s, delegate, {type:'delegate.availability', onDuty:true});

  // Conectados: delegados de servicio con latido y coches con flota conectados.
  assert.ok(visible(s, newcomer).users.some(u=>u.id==='car1'&&u.car), 'coche conectado visible para la central');
  delegate.lastSeenAt=new Date(Date.now()-10*60000).toISOString();
  assert.deepEqual(visible(s, newcomer).users.filter(u=>u.role==='delegate'), [], 'sin latido reciente no sale conectado');
  apply(s, delegate, {type:'presence.ping'});
  assert.equal(visible(s, newcomer).users.filter(u=>u.role==='delegate').length, 1);
  apply(s, admin, {type:'central.save', name:'Barcelona', status:'active', available:true});
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Barcelona').barcelona, true);
  assert.equal(visible(s, newcomer).centrals.find(c=>c.name==='Barcelona').availableNow, false, 'canal sin operador conectado no sale verde');

  // Push: delegados y todas las centrales, porque todas acceden a todos los canales disponibles.
  s.pushSubscriptions = [
    {id:'p1', userId:'del', endpoint:'https://push.example/1', keys:{p256dh:'x', auth:'y'}},
    {id:'p2', userId:'new', endpoint:'https://push.example/2', keys:{p256dh:'x', auth:'y'}},
    {id:'p3', userId:'new2', endpoint:'https://push.example/3', keys:{p256dh:'x', auth:'y'}},
  ];
  assert.deepEqual(pushTargetsForNotification(s, {target:'delegates', section:'centrals'}).map(x=>x.userId), ['del']);
  assert.deepEqual(pushTargetsForNotification(s, {target:'central:'+a.id, section:'centrals'}).map(x=>x.userId), ['new','new2']);
  assert.deepEqual(pushTargetsForNotification(s, {target:'all', section:'chat'}).map(x=>x.userId), ['del']);

  // Central desactivada: su cuenta pierde el acceso.
  apply(s, admin, {type:'central.save', id:a.id, name:'Central A', status:'blocked', available:true});
  assert.equal(visible(s, newcomer), null);
}
console.log('PASS centrals: todas las centrales en todos los canales disponibles, solo delegados/centrales disponibles, chat+audio, permisos estrictos, push (client/Edge parity).');
