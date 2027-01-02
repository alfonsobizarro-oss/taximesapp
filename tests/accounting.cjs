const assert=require('node:assert/strict');
const {apply}=require('./load.cjs')('lib/actions.ts');
const {visible,seed}=require('./load.cjs')('lib/model.ts');
const root={id:'root-1',name:'Alfonso',role:'root',status:'active'};
const admin={id:'admin-1',name:'Admin',role:'admin',status:'active'};
const del={id:'del-1',name:'Delegado Uno',role:'delegate',status:'active',onDuty24h:true};
const s=seed(root);s.users.push(admin,del);
s.subscribers=[{id:'sub-1',number:'1000',name:'TCC',operative:'x'}];
s.accountingEntries=[];s.accountingDiscounts=[];
// Configurar abonado con 15%
apply(s,admin,{type:'accounting.discount.save',subscriberNumber:'1000'});
assert.equal(s.accountingDiscounts.length,1);
assert.throws(()=>apply(s,admin,{type:'accounting.discount.save',subscriberNumber:'1000'}),/ya tiene/);
// Servicio con descuento: 100 - 15 + 10 peajes = 95
apply(s,root,{type:'accounting.save',date:'2027-01-02',subscriberNumber:'1000',amount:100,tolls:10,discountPercent:15});
assert.equal(s.accountingEntries.length,1);
assert.equal(s.accountingEntries[0].subscriberName,'TCC');
assert.equal(s.accountingEntries[0].discountAmount,15);
assert.equal(s.accountingEntries[0].total,95);
const id=s.accountingEntries[0].id;
// Servicio sin descuento y edición
apply(s,admin,{type:'accounting.save',date:'2027-01-03',subscriberNumber:'444',amount:50.5,tolls:0,discountPercent:0});
assert.equal(s.accountingEntries[0].total,50.5);
apply(s,admin,{type:'accounting.save',id,date:'2027-01-02',subscriberNumber:'1000',amount:200,tolls:5,discountPercent:15});
const edited=s.accountingEntries.find(e=>e.id===id);
assert.equal(edited.discountAmount,30);assert.equal(edited.total,175);
// Validaciones
assert.throws(()=>apply(s,admin,{type:'accounting.save',date:'2027-02-30',subscriberNumber:'1000',amount:10,tolls:0}),/fecha/);
assert.throws(()=>apply(s,admin,{type:'accounting.save',date:'2027-01-02',subscriberNumber:'1000',amount:-1,tolls:0}),/importe/);
// Visibilidad: solo administración/superadministrador
assert.equal(visible(s,root).accountingEntries.length,2);
assert.equal(visible(s,admin).accountingDiscounts.length,1);
assert.equal(visible(s,del).accountingEntries.length,0);
assert.equal(visible(s,del).accountingDiscounts.length,0);
s.centrals=[{id:'c1',name:'Barcelona',status:'active',available:true}];
const central={id:'cen-1',name:'Central',role:'central',status:'active',centralId:'c1'};
s.users.push(central);
assert.equal(visible(s,central).accountingEntries.length,0);
// Delegado no puede escribir
assert.throws(()=>apply(s,del,{type:'accounting.save',date:'2027-01-02',subscriberNumber:'1000',amount:10,tolls:0}),/administración/);
assert.throws(()=>apply(s,del,{type:'accounting.discount.save',subscriberNumber:'444'}),/administración/);
// Borrado
apply(s,admin,{type:'accounting.delete',id});
assert.equal(s.accountingEntries.length,1);
apply(s,admin,{type:'accounting.discount.delete',id:s.accountingDiscounts[0].id});
assert.equal(s.accountingDiscounts.length,0);
console.log('accounting ok');
