const assert=require('node:assert/strict');
const {apply}=require('./load.cjs')('lib/actions.ts');
const {visible,seed}=require('./load.cjs')('lib/model.ts');
const root={id:'root-1',name:'Alfonso',role:'root',status:'active'};
const admin={id:'admin-1',name:'Admin',role:'admin',status:'active'};
const del={id:'del-1',name:'Delegado Uno',role:'delegate',status:'active',onDuty24h:true};
const s=seed(root);s.users.push(admin,del);s.starDays=[];s.starAdjustments=[];
// 1 estrella al conectarse y poner estado; repetir no suma
apply(s,del,{type:'user.presence',status:'available'});
apply(s,del,{type:'user.presence',status:'busy'});
assert.equal(s.starDays.length,1);assert.equal(s.starDays[0].stars,1);
// 2 al atender incidencia
const m=s.members.find(x=>x.status==='active');
apply(s,del,{type:'incident.create',memberId:m.id,category:s.categories[0],title:'Prueba',description:'x'});
assert.equal(s.starDays[0].stars,2);
// 3 al responder a la central de servicio
s.centrals=[{id:'c1',name:'Barcelona',status:'active',available:true}];
const central={id:'cen-1',name:'Central',role:'central',status:'active',centralId:'c1',lastSeenAt:new Date().toISOString()};
s.users.push(central);
apply(s,del,{type:'chat.send',channel:'central:c1',text:'Recibido'});
assert.equal(s.starDays[0].stars,3);
// Fuera de servicio no gana
apply(s,del,{type:'user.presence',status:'off'});
assert.equal(s.starDays[0].stars,3);
// Visibilidad: delegado y admin sí, central no
assert.equal(visible(s,del).starDays.length,1);
assert.equal(visible(s,admin).starDays.length,1);
assert.equal(visible(s,central).starDays.length,0);
// Administración quita con registro; delegado no puede
assert.throws(()=>apply(s,del,{type:'star.adjust',userId:del.id,delta:-1,reason:'x'}),/administración/);
apply(s,admin,{type:'star.adjust',userId:del.id,delta:-2,reason:'Actividad no real'});
assert.equal(s.starAdjustments.length,1);assert.equal(s.starAdjustments[0].delta,-2);
console.log('stars ok');
