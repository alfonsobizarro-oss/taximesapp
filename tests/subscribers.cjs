/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const {apply} = require('./load.cjs')('lib/actions.ts');
const {visible, seed} = require('./load.cjs')('lib/model.ts');

const root = {id:'root-1', name:'Alfonso', role:'root', status:'active'};
const admin = {id:'admin-1', name:'Admin', role:'admin', status:'active'};
const delegate = {id:'del-1', name:'Delegado', role:'delegate', status:'active'};
const s = seed(root);
s.users.push(admin, delegate);
s.subscribers = [];

// Alta por administración
apply(s, admin, {type:'subscriber.save', number:'1001', name:'Hotel Ejemplo', operative:'Recoger en puerta principal.'});
assert.equal(s.subscribers.length, 1);
const id = s.subscribers[0].id;
assert.equal(s.subscribers[0].operative, 'Recoger en puerta principal.');

// Número único
assert.throws(() => apply(s, root, {type:'subscriber.save', number:'1001', name:'Otro', operative:'x'}), /Ya existe un abonado/);

// Edición por superadministrador
apply(s, root, {type:'subscriber.save', id, number:'1001', name:'Hotel Ejemplo', operative:'Operativo actualizado.'});
assert.equal(s.subscribers[0].operative, 'Operativo actualizado.');

// Delegado: puede consultar, no escribir
assert.equal(visible(s, delegate).subscribers.length, 1);
assert.throws(() => apply(s, delegate, {type:'subscriber.save', number:'2', name:'X', operative:'y'}), /administración/);
assert.throws(() => apply(s, delegate, {type:'subscriber.delete', id}), /administración/);

// Central: consulta sí (aclaración de Alfonso 2026-12-29), escritura no
const central = {id:'cen-1', name:'Central', role:'central', status:'active', centralId:'c1'};
s.centrals = [{id:'c1', name:'Barcelona', status:'active'}];
s.users.push(central);
assert.equal(visible(s, central).subscribers.length, 1); // centrales: consulta sí, escritura no
assert.throws(() => apply(s, central, {type:'subscriber.save', number:'3', name:'X', operative:'y'}), /Comunicación con la central/);

// Baja por administración
apply(s, admin, {type:'subscriber.delete', id});
assert.equal(s.subscribers.length, 0);
console.log('subscribers ok');
