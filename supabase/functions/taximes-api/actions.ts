import {applyReservations,isReservationUser} from './reservations.ts';
import {isDemoRecord} from './demo-records.ts';
import {coveringShifts} from './advisers.ts';
import {applyCoordination} from './coordination.ts';
import {State,Item,isAdmin,coverage,centralView,channelHasCentralOnline} from './model.ts';
import {syncAlerts,addRepeatOffenderAlert} from './alerts.ts';
const text=(x:any,max=5000)=>{if(typeof x!=='string'||!x.trim()||x.length>max)throw Error('Revisa los campos obligatorios.');return x.trim()};
const id=()=>crypto.randomUUID();
// Estrellas de delegados (2026-12-30): actividad real por día (Europe/Madrid).
// 1 conectado con estado, 2 si atiende incidencia, 3 si responde a central
// estando de servicio 24 h. Un registro por delegado y día.
const madridDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
const awardStars=(s:State,who:Item,kind:'connected'|'incident'|'central')=>{
  if(!who||who.role!=='delegate'||who.status!=='active')return;
  s.starDays||=[];const date=madridDay();const key=who.id+':'+date;
  let day=s.starDays.find(x=>x.id===key);
  if(!day){day={id:key,userId:who.id,name:who.name,date,connected:false,incident:false,central:false,stars:0,updated:new Date().toISOString()};s.starDays.unshift(day)}
  day.name=who.name;day.connected=true;if(kind==='incident')day.incident=true;if(kind==='central')day.central=true;
  day.stars=day.central?3:day.incident?2:1;day.updated=new Date().toISOString();
  s.starDays=s.starDays.slice(0,5000);
};

export function apply(s:State,u:Item,a:Item){const now=new Date().toISOString();const admin=()=>{if(!isAdmin(u))throw Error('Esta acción corresponde a administración.')};const find=(list:Item[],key:string)=>{const v=list.find(x=>x.id===key);if(!v)throw Error('No se ha encontrado el registro.');return v};const notify=(title:string,target='all',section='incidents',extra:Item={})=>s.notifications.unshift({id:id(),title,target,section,created:now,readBy:[],...extra});
const files=(f:any)=>{if(f==null)return[];if(!Array.isArray(f)||f.length>5)throw Error('Máximo 5 archivos por registro.');return f.map((file:any)=>{if(!file||typeof file.id!=='string'||!file.id.trim()||file.id.length>128)throw Error('Archivo no válido.');const type=typeof file.type==='string'?file.type.slice(0,100):'';const kind=type.startsWith('image/')?'foto':type.startsWith('audio/')?'audio':'archivo';return {id:file.id,...(typeof file.name==='string'?{name:file.name.slice(0,255)}:{}),...(type?{type,kind}:{}),...(Number.isFinite(file.size)&&file.size>=0?{size:file.size}:{})}})};
if(a.type==='register'){if(u.status==='active')throw Error('Tu acceso ya está aprobado.');if(u.status==='blocked')throw Error('Tu acceso está desactivado.');u.name=text(a.name,100);u.phone=String(a.phone||'').slice(0,30);u.status='pending';u.role='pending';delete u.reservationTypes;delete u.memberId;delete u.centralId;delete u.centralName;if(!s.users.some(x=>x.id===u.id))s.users.push(u);notify('Nueva solicitud de acceso: '+u.name,'admins','users');return}
if(u.status!=='active')throw Error('Tu acceso está pendiente de aprobación.');
if(!['root','admin','delegate','reservation','central'].includes(u.role))throw Error('Perfil pendiente de asignación.');
if(u.role==='central'&&!['chat.send','central.availability','user.presence','presence.ping','notification.read','push.subscribe','push.unsubscribe','push.test'].includes(a.type))throw Error('Tu acceso está limitado a Comunicación con la central.');
const reservations=applyReservations(s,u,a);if(reservations!==null)return reservations;
if(isReservationUser(u)&&!['user.presence','notification.read','location.share','location.update','push.subscribe','push.unsubscribe','push.test'].includes(a.type))throw Error('Tu acceso está limitado a reservas.');
const coordination=applyCoordination(s,u,a);if(coordination!==null)return coordination;
switch(a.type){
case 'restriction.save': {
admin();const m=find(s.members,a.memberId);const list:Item[]=m.restrictions||[];const old=a.id?find(list,a.id):null;
if(old?.deletedAt)throw Error('El registro está borrado.');
if(!['sanction','incompatibility'].includes(a.kind))throw Error('Tipo no válido.');
const validDate=(value:any)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+':00Z'))&&new Date(value+':00Z').toISOString().slice(0,16)===value;
if(!validDate(a.start)||(a.end&&!validDate(a.end))||(a.end&&a.end<=a.start))throw Error('Revisa las fechas: el final debe ser posterior al inicio.');
const next={kind:a.kind,title:text(a.title,160),reason:text(a.reason),start:a.start,end:a.end||'',updated:now,updatedBy:u.id,updatedByName:u.name};
if(old){const previous={...old};delete previous.history;old.history=[...(old.history||[]),{at:now,author:u.id,authorName:u.name,action:'edit',previous}];Object.assign(old,next)}
else{m.restrictions=[{id:id(),...next,created:now,author:u.id,authorName:u.name,history:[]},...list]}
notify('Sanciones e incompatibilidades actualizadas · Flota '+m.fleet,'admins','restrictions');break}
case 'restriction.delete': {
admin();const m=find(s.members,a.memberId);const v=find(m.restrictions||[],a.id);if(v.deletedAt)throw Error('El registro ya está borrado.');
const previous={...v};delete previous.history;v.history=[...(v.history||[]),{at:now,author:u.id,authorName:u.name,action:'delete',previous}];v.deletedAt=now;v.deletedBy=u.id;v.deletedByName=u.name;
notify('Registro retirado · Flota '+m.fleet,'admins','restrictions');break}
case 'incident.create': {const m=find(s.members,a.memberId);if(m.status!=='active')throw Error('El asociado está de baja.');if(!s.categories.includes(a.category))throw Error('Categoría no válida.');const driver=a.driver||'Vehículo/general';if(driver!=='Vehículo/general'&&!m.drivers.some((d:Item)=>d.name===driver))throw Error('Conductor no válido.');s.incidents.unshift({id:id(),memberId:m.id,memberSnapshot:{fleet:m.fleet,license:m.license,name:m.name},driver,category:a.category,title:(typeof a.title==='string'&&a.title.trim()?text(a.title,160):a.category+' · Flota '+m.fleet),description:(typeof a.description==='string'&&a.description.trim()?text(a.description):(a.files?.length?'Nota de voz / foto adjunta.':'Sin descripción.')),priority:a.priority==='urgent'?'urgent':'normal',urgentReason:a.priority==='urgent'&&typeof a.urgentReason==='string'?a.urgentReason.trim().slice(0,500):'',status:'pending',author:u.id,authorName:u.name,created:now,comments:[],files:files(a.files),measures:[]});notify('Nueva incidencia · Flota '+m.fleet);addRepeatOffenderAlert(s,m.id,new Date(now));awardStars(s,u,'incident');break}
case 'incident.comment': {const v=find(s.incidents,a.id);if(['resolved','discarded','annulled'].includes(v.status))throw Error('La incidencia está cerrada.');v.comments.push({id:id(),text:text(a.text),author:u.id,authorName:u.name,created:now,files:files(a.files)});notify('Nueva aportación: '+v.title);awardStars(s,u,'incident');break}
case 'incident.status': {admin();const v=find(s.incidents,a.id);if(!['pending','review','resolved','discarded','annulled'].includes(a.status))throw Error('Estado no válido.');const resolution=(typeof a.resolution==='string'&&a.resolution.trim()?text(a.resolution):({resolved:'Resuelta.',annulled:'Anulada.',discarded:'Descartada.',review:'En revisión.',pending:'Pendiente.'} as Item)[a.status]||'Actualizada.');v.status=a.status;v.resolution=resolution;v.resolvedBy=u.name;v.resolvedAt=now;v.comments.push({id:id(),text:resolution,status:a.status,author:u.id,authorName:u.name,created:now,files:[]});notify('Actualización: '+v.title);break}
case 'incident.measure': {admin();const v=find(s.incidents,a.id);if(a.end&&a.start&&a.end<a.start)throw Error('La fecha final debe ser posterior.');v.measures.push({id:id(),type:text(a.measureType,100),reason:text(a.reason),start:a.start||'',end:a.end||'',author:u.name,created:now});notify('Medida registrada: '+v.title);break}
case 'member.edit': {admin();const v=find(s.members,a.id);v.history=[...(Array.isArray(v.history)?v.history:[]).slice(-9),{at:now,author:u.name,previous:{name:v.name,plate:v.plate,model:v.model,status:v.status,leftAt:v.leftAt||'',restrictions:v.restrictions||[]}}];for(const k of ['name','license','plate','model'])v[k]=String(a[k]??v[k]).trim().slice(0,150);v.requirements=Array.isArray(a.requirements)?a.requirements.map((x:any)=>String(x).slice(0,100)).slice(0,50):v.requirements;if(Array.isArray(a.drivers)){v.drivers=a.drivers.slice(0,8).map((d:Item,i:number)=>({id:d.id||id(),name:text(d.name,150),phone:String(d.phone||'').slice(0,30),shift:String(d.shift||'').slice(0,50)}))}v.manual=true;v.updated=now;break}
case 'import': {admin();if(!Array.isArray(a.members)||!a.members.length||a.members.length>2000)throw Error('El archivo no contiene un listado válido.');
// Estado según fecha de baja (criterio confirmado por Alfonso): de alta
// si no hay baja o es futura; de baja si ya pasó. Se recalcula aquí y
// no se fía del status que traiga el cliente.
const dateOnly=(v:any)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
const statusOf=(m:Item)=>{const leftAt=dateOnly(m.leftAt);return leftAt&&leftAt<=now.slice(0,10)?'inactive':'active'};
// Historial compacto: guardar la copia completa de cada ficha en cada
// importación hacía crecer el estado ~0,4 MB por importación de 819
// fichas hasta chocar con el límite de guardado. Solo se anota cambio
// de ficha cuando cambian datos sustantivos (no estado/fechas), con
// una foto mínima, y el historial queda acotado podando también las
// entradas antiguas voluminosas ya guardadas.
const HISTORY_MAX=10;
const snapshot=(m:Item)=>({name:m.name,plate:m.plate,model:m.model,status:m.status,leftAt:m.leftAt||'',restrictions:m.restrictions||[]});
const compactHistory=(m:Item)=>{m.history=(Array.isArray(m.history)?m.history:[]).slice(-HISTORY_MAX).map((h:Item)=>({at:h.at,author:h.author,previous:snapshot(h.previous||{})}))};
const same=(x:any,y:any)=>JSON.stringify(x??null)===JSON.stringify(y??null);
const substantive=['name','license','plate','model','requirements','drivers','email','phone'];
const seen=new Set();for(const m of a.members){text(m.fleet,30);if(seen.has(m.fleet))throw Error('Número de flota duplicado.');seen.add(m.fleet);text(m.name,150);if(!Array.isArray(m.drivers))throw Error('Conductores no válidos.')}
const byFleet=new Map(s.members.map(m=>[m.fleet,m]));
for(const m of a.members){const old=byFleet.get(m.fleet);const status=statusOf(m);
if(old){if(old.manual&&a.choices?.[old.fleet]!=='excel'&&a.choices?.[old.fleet]!=='manual')throw Error('Resuelve todos los cambios manuales antes de importar.');
compactHistory(old);
if(!old.manual||a.choices?.[old.fleet]==='excel'){
if(substantive.some(k=>!same(old[k],m[k]))){old.history.push({at:now,author:u.name,previous:snapshot(old)});old.history=old.history.slice(-HISTORY_MAX)}
for(const k of substantive)old[k]=m[k];old.joinedAt=dateOnly(m.joinedAt);old.leftAt=dateOnly(m.leftAt);old.plateAt=dateOnly(m.plateAt);old.status=status;old.manual=false}
old.updated=now;old.demo=false}
else{const created={...m,joinedAt:dateOnly(m.joinedAt),leftAt:dateOnly(m.leftAt),plateAt:dateOnly(m.plateAt),id:id(),status,history:[],manual:false,updated:now,demo:false};s.members.push(created);byFleet.set(m.fleet,created)}}
// Ausentes: si el archivo es la base histórica completa (Momento
// alta/baja) manda él y el ausente sale del directorio archivado, sin
// marcarlo de baja y conservando su historial; si es el listado
// mensual de los de alta, el ausente se marca de baja como antes.
for(const m of s.members)if(!seen.has(m.fleet)){compactHistory(m);if(m.status!=='archived'){m.status=a.historical?'archived':'inactive';m.updated=now}}
notify('Listado de flota actualizado','all','members');break}
case 'coverage.send':{admin();const result=coverage(coveringShifts(s),a.week);if(!result.gaps.length)throw Error('El cuadrante está completo.');s.coverageRequests.unshift({id:id(),week:a.week,created:now,responses:[]});notify('Quedan turnos por cubrir · semana '+a.week,'all','schedule');break}
case 'coverage.reply':{const v=find(s.coverageRequests,a.id);v.responses=v.responses.filter((r:Item)=>r.userId!==u.id);v.responses.push({userId:u.id,name:u.name,text:text(a.text,1000),created:now});notify('Respuesta de cobertura: '+u.name,'admins','schedule');break}
case 'chat.send': {const channel=a.channel||'general';if(!a.text?.trim()&&!a.files?.length)throw Error('Escribe un mensaje o adjunta un archivo.');
if(typeof channel==='string'&&channel.startsWith('central:')){
const centralId=channel.slice(8);const central=(s.centrals||[]).find(c=>c.id===centralId);
if(!central||central.status!=='active')throw Error('Esta central no está autorizada o está desactivada.');
if(!isAdmin(u)&&u.role!=='central'&&!channelHasCentralOnline(s,central))throw Error('No hay ninguna central conectada en este canal ahora.');
if(!['root','admin','delegate','central'].includes(u.role))throw Error('Sin acceso a Comunicación con la central.');
s.messages.push({id:id(),channel,centralId,author:u.id,authorName:u.role==='central'?(u.centralName||central.name)+' · '+u.name:u.name,authorRole:u.role,text:String(a.text||'').trim().slice(0,5000),created:now,files:files(a.files)});
const voice=(a.files||[]).some((f:Item)=>String(f.type||'').startsWith('audio/'));if(u.role==='central')notify((voice?'🎙️ Nota de voz de ':'Mensaje de ')+(u.centralName||central.name)+(u.centralId===central.id?'':' en '+central.name)+' para los delegados','delegates','centrals');else notify((voice?'🎙️ Nota de voz de delegados para ':'Mensaje de delegados para ')+central.name,channel,'centrals');
if(u.role==='delegate'&&u.onDuty24h!==false)awardStars(s,u,'central');break}
if(u.role==='central')throw Error('Solo puedes hablar en los canales de centrales disponibles.');
if(channel!=='general'&&channel!==u.id&&!isAdmin(u))throw Error('Conversación privada.');if(channel!=='general'&&!s.users.some(x=>x.id===channel))throw Error('Destinatario no válido.');
s.messages.push({id:id(),channel,author:u.id,authorName:u.name,text:String(a.text||'').trim().slice(0,5000),created:now,files:files(a.files)});if(channel==='general')notify('Mensaje en el chat general','all','chat');else{notify('Nuevo mensaje privado',isAdmin(u)?channel:'admins','chat')}break}
case 'presence.ping': {u.lastSeenAt=now;break}
case 'user.presence': {if(!['available','busy','off'].includes(a.status))throw Error('Elige Disponible, Ocupado o Fuera de servicio.');u.presenceStatus=a.status;u.presenceUpdatedAt=now;if(u.role==='delegate'){u.onDuty24h=a.status!=='off';u.onDutyUpdatedAt=now;u.onDutyUpdatedBy=u.id;if(a.status!=='off')awardStars(s,u,'connected')}if(u.role==='central'){const central=(s.centrals||[]).find(c=>c.id===u.centralId&&c.status==='active');if(central){central.available=a.status!=='off';central.presenceStatus=a.status;central.updated=now;central.updatedBy=u.id}}break}
case 'central.availability': {if(u.role!=='central')throw Error('Solo una central puede cambiar su disponibilidad.');const central=(s.centrals||[]).find(c=>c.id===u.centralId&&c.status==='active');if(!central)throw Error('Tu central no está autorizada.');if(typeof a.available!=='boolean')throw Error('Indica si la central está disponible.');central.available=a.available;central.presenceStatus=a.available?'available':'off';u.presenceStatus=central.presenceStatus;u.presenceUpdatedAt=now;central.updated=now;central.updatedBy=u.id;notify(central.name+(a.available?' está disponible':' ya no está disponible'),'delegates','centrals');break}
case 'central.save': {admin();s.centrals||=[];const name=text(a.name,100);if(!['active','blocked'].includes(a.status))throw Error('Estado de central no válido.');
if(s.centrals.some(c=>c.id!==a.id&&c.name.trim().toLowerCase()===name.toLowerCase()))throw Error('Ya existe una central con ese nombre.');
let central=a.id?find(s.centrals,a.id):null;
if(central){central.name=name;central.status=a.status;if(typeof a.available==='boolean')central.available=a.available;central.updated=now;central.updatedBy=u.id}
else{central={id:id(),name,status:a.status,available:a.available!==false,created:now,createdBy:u.id,updated:now};s.centrals.push(central)}
for(const x of s.users)if(x.role==='central'&&x.centralId===central.id)x.centralName=name;
notify('Central '+(a.status==='active'?'autorizada':'desactivada')+': '+name,'delegates','centrals');break}
case 'star.adjust': {admin();s.starAdjustments||=[];const v=find(s.users,a.userId);if(v.role!=='delegate')throw Error('Las estrellas son para delegados.');const delta=Number(a.delta);if(!Number.isInteger(delta)||delta>=-0||delta<-50)throw Error('Indica cuántas estrellas se quitan (número negativo).');const reason=text(a.reason,300);const adj={id:id(),userId:v.id,name:v.name,date:madridDay(),delta,reason,created:now,author:u.id,authorName:u.name};s.starAdjustments.unshift(adj);s.starAdjustments=s.starAdjustments.slice(0,2000);notify('Estrellas ajustadas: '+v.name+' '+delta+' · '+reason,'admins','stars');break}
case 'subscriber.save': {admin();s.subscribers||=[];const number=text(a.number,40);const name=text(a.name,160);const operative=text(a.operative,10000);if(s.subscribers.some(x=>x.id!==a.id&&String(x.number).trim().toLowerCase()===number.toLowerCase()))throw Error('Ya existe un abonado con ese número.');let v=a.id?find(s.subscribers,a.id):null;if(v){v.number=number;v.name=name;v.operative=operative;v.updated=now;v.updatedBy=u.id;v.updatedByName=u.name}else{v={id:id(),number,name,operative,created:now,createdBy:u.id,createdByName:u.name,updated:now,updatedBy:u.id,updatedByName:u.name};s.subscribers.unshift(v)}notify('Abonado '+(a.id?'actualizado':'nuevo')+': '+number+' · '+name,'all','subscribers');break}
case 'subscriber.delete': {admin();s.subscribers||=[];const v=find(s.subscribers,a.id);s.subscribers=s.subscribers.filter(x=>x.id!==v.id);notify('Abonado eliminado: '+v.number+' · '+v.name,'all','subscribers');break}
// Contabilidad de servicios (2027-01-02): solo administración. Cada
// servicio: fecha, nº de abonado, importe, peajes y descuento del 15%
// si ese abonado lo tiene (configurable por abonado y por servicio).
// Total = importe − descuento + peajes (los peajes no se descuentan).
case 'accounting.save': {admin();s.accountingEntries||=[];
const date=typeof a.date==='string'?a.date:'';
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw Error('Indica la fecha del servicio.');
const subscriberNumber=text(a.subscriberNumber,40);
const money=(v:any,label:string)=>{const n=Number(v);if(!Number.isFinite(n)||n<0||n>100000)throw Error('Revisa '+label+'.');return Math.round(n*100)/100};
const amount=money(a.amount,'el importe del servicio');
const tolls=money(a.tolls??0,'los peajes');
const discountPercent=a.discountPercent===15||a.discount===true?15:0;
const discountAmount=Math.round(amount*discountPercent)/100;
const total=Math.round((amount-discountAmount+tolls)*100)/100;
const known=(s.subscribers||[]).find(x=>String(x.number).trim().toLowerCase()===subscriberNumber.toLowerCase());
const data={date,subscriberNumber,subscriberName:(typeof a.subscriberName==='string'&&a.subscriberName.trim()?a.subscriberName.trim().slice(0,160):known?.name||''),amount,tolls,discountPercent,discountAmount,total,note:typeof a.note==='string'?a.note.trim().slice(0,300):''};
let v=a.id?find(s.accountingEntries,a.id):null;
if(v){Object.assign(v,data,{updated:now,updatedBy:u.id,updatedByName:u.name})}
else{v={id:id(),...data,created:now,createdBy:u.id,createdByName:u.name,updated:now,updatedBy:u.id,updatedByName:u.name};s.accountingEntries.unshift(v)}
s.accountingEntries=s.accountingEntries.slice(0,20000);
notify('Contabilidad: servicio abonado '+subscriberNumber+' · '+total.toFixed(2)+' €','admins','accounting');break}
case 'accounting.delete': {admin();s.accountingEntries||=[];const v=find(s.accountingEntries,a.id);s.accountingEntries=s.accountingEntries.filter(x=>x.id!==v.id);notify('Contabilidad: servicio eliminado · abonado '+v.subscriberNumber,'admins','accounting');break}
case 'accounting.discount.save': {admin();s.accountingDiscounts||=[];const subscriberNumber=text(a.subscriberNumber,40);
if(s.accountingDiscounts.some(x=>String(x.subscriberNumber).trim().toLowerCase()===subscriberNumber.toLowerCase()))throw Error('Ese abonado ya tiene el 15% configurado.');
const known=(s.subscribers||[]).find(x=>String(x.number).trim().toLowerCase()===subscriberNumber.toLowerCase());
s.accountingDiscounts.unshift({id:id(),subscriberNumber,subscriberName:known?.name||'',percent:15,created:now,createdBy:u.id,createdByName:u.name});
notify('Contabilidad: abonado '+subscriberNumber+' con descuento del 15%','admins','accounting');break}
case 'accounting.discount.delete': {admin();s.accountingDiscounts||=[];const v=find(s.accountingDiscounts,a.id);s.accountingDiscounts=s.accountingDiscounts.filter(x=>x.id!==v.id);notify('Contabilidad: abonado '+v.subscriberNumber+' sin descuento del 15%','admins','accounting');break}
case 'document.save': {admin();const title=text(a.title,160);let v=a.id?find(s.documents,a.id):null;const data={title,body:String(a.body||'').slice(0,20000),required:!!a.required,files:files(a.files),author:u.id,created:now,reads:[],version:v?v.version+1:1};if(!data.body.trim()&&!data.files.length)throw Error('Añade texto o un documento.');if(v)Object.assign(v,data);else s.documents.unshift({id:id(),...data});notify('Documento publicado: '+title,'admins','documents');break}
case 'document.read':{admin();const v=find(s.documents,a.id);if(!v.reads.some((r:Item)=>r.userId===u.id))v.reads.push({userId:u.id,name:u.name,created:now,version:v.version});break}
case 'poll.create': {admin();const options=Array.isArray(a.options)?a.options.map((x:any)=>text(x,150)):[];if(options.length<2||options.length>8||new Set(options).size!==options.length)throw Error('Introduce entre 2 y 8 opciones distintas.');if(!a.closes||Date.parse(a.closes)<=Date.now())throw Error('Selecciona una fecha futura.');s.polls.unshift({id:id(),title:text(a.title,160),options,anonymous:!!a.anonymous,closes:a.closes,votes:[],created:now});notify('Nueva encuesta: '+a.title,'admins','polls');break}
case 'poll.vote': {admin();const v=find(s.polls,a.id);if(Date.parse(v.closes)<Date.now())throw Error('La encuesta está cerrada.');if(!Number.isInteger(a.option)||!v.options[a.option])throw Error('Opción no válida.');v.votes=v.votes.filter((r:Item)=>r.userId!==u.id);v.votes.push({userId:u.id,option:a.option});break}
case 'location.share': {
if(typeof a.sharing!=='boolean')throw Error('Indica si quieres compartir tu ubicación.');
u.locationSharing=a.sharing;
if(!a.sharing)s.locations=(s.locations||[]).filter(x=>x.userId!==u.id);
break}
case 'location.update': {
if(u.locationSharing!==true)throw Error('Activa primero compartir tu ubicación.');
const lat=Number(a.lat),lng=Number(a.lng),accuracy=a.accuracy==null?null:Number(a.accuracy);
if(!Number.isFinite(lat)||lat<-90||lat>90||!Number.isFinite(lng)||lng<-180||lng>180||(accuracy!==null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>100000)))throw Error('Ubicación no válida.');
s.locations=[...(s.locations||[]).filter(x=>x.userId!==u.id),{id:u.id,userId:u.id,name:u.name,role:u.role,lat,lng,accuracy,source:String(a.source||'web').slice(0,30),updatedAt:now}];
break}
case 'delegate.availability': {
const v=find(s.users,a.userId||u.id);
if(v.id!==u.id&&!isAdmin(u))throw Error('Solo puedes cambiar tu propia disponibilidad.');
if(v.role!=='delegate'||v.status!=='active')throw Error('La disponibilidad 24 h es para delegados activos.');
if(typeof a.onDuty!=='boolean')throw Error('Indica si está de servicio o fuera de servicio.');
v.onDuty24h=a.onDuty;v.presenceStatus=a.onDuty?'available':'off';v.presenceUpdatedAt=now;v.onDutyUpdatedAt=now;v.onDutyUpdatedBy=u.id;
notify(v.name+(a.onDuty?' está de servicio (24 h)':' está fuera de servicio'),'admins','home');if(a.onDuty&&v.id===u.id)awardStars(s,v,'connected');break
}
case 'user.update': {
admin();const v=find(s.users,a.id);
if(v.role==='root'||v.id===u.id)throw Error('No puedes modificar el superadministrador ni tu propio acceso.');
if((v.role==='admin'||a.role==='admin')&&u.role!=='root')throw Error('Solo el superadministrador puede gestionar administradores.');
if(!['admin','delegate','reservation','central','pending'].includes(a.role)||!['active','blocked','pending'].includes(a.status)||(a.role==='pending'&&a.status==='active'))throw Error('Selecciona un perfil antes de aprobar el acceso.');
let linked:Item|undefined;let central:Item|undefined;
if(a.role==='central'){central=(s.centrals||[]).find(c=>c.id===a.centralId);if(!central)throw Error('Selecciona la central a la que pertenece esta cuenta.');if(a.status==='active'&&central.status!=='active')throw Error('Esa central está desactivada: actívala antes de autorizar la cuenta.')}
const fleetNumber=a.role==='central'?'':String(a.fleetNumber??'').trim();
if(fleetNumber){linked=s.members.find(m=>String(m.fleet)===fleetNumber);if(!linked)throw Error('No existe ningún asociado con el número '+fleetNumber+'. Revisa el número de flota.');if(linked.status!=='active'&&(v.memberId!==linked.id||(a.status==='active'&&v.status!=='active')))throw Error('Ese asociado está de baja (flota '+fleetNumber+'): solo se puede consultar en Asociados, no se puede dar de alta con ese número.');}
if(a.role==='reservation'){const events=applyReservations(s,u,{...a,type:'reservation.authorize',userId:v.id,memberId:linked?linked.id:a.memberId});if(linked){v.fleet=linked.fleet;if(linked.name)v.name=linked.name;const phone=linked.phone||linked.drivers?.[0]?.phone;if(phone)v.phone=phone;if(linked.email)v.email=linked.email}return events}
v.role=a.role;v.status=a.status;delete v.reservationTypes;
if(central){v.centralId=central.id;v.centralName=central.name;delete v.memberId;delete v.fleet}
else{delete v.centralId;delete v.centralName;
if(linked){v.memberId=linked.id;v.fleet=linked.fleet;if(linked.name)v.name=linked.name;const phone=linked.phone||linked.drivers?.[0]?.phone;if(phone)v.phone=phone;if(linked.email)v.email=linked.email}
else{delete v.memberId;delete v.fleet}}
notify('Tu acceso ha sido actualizado',v.id,'home');break
}
case 'demo.purge': {
admin();
const demoUsers=new Set(s.users.filter(x=>isDemoRecord('users',x)).map(x=>x.id));
const demoMembers=new Set(s.members.filter(x=>isDemoRecord('members',x)).map(x=>x.id));
s.users=s.users.filter(x=>!demoUsers.has(x.id));
s.members=s.members.filter(x=>!demoMembers.has(x.id));
s.incidents=s.incidents.filter(x=>!isDemoRecord('incidents',x)&&!demoMembers.has(x.memberId)&&!demoUsers.has(x.author));
s.messages=s.messages.filter(x=>!isDemoRecord('messages',x)&&!demoUsers.has(x.author));
s.documents=s.documents.filter(x=>!isDemoRecord('documents',x));
s.polls=s.polls.filter(x=>!isDemoRecord('polls',x)).map(x=>({...x,votes:(x.votes||[]).filter((v:Item)=>!demoUsers.has(v.userId))}));
s.shifts=s.shifts.filter(x=>!demoUsers.has(x.userId));
s.substitutions=(s.substitutions||[]).filter(x=>!demoUsers.has(x.adviserId)&&!demoUsers.has(x.requestedBy));
s.adviserStatuses=(s.adviserStatuses||[]).filter(x=>!demoUsers.has(x.userId));
s.locations=(s.locations||[]).filter(x=>!demoUsers.has(x.userId));
s.handovers=(s.handovers||[]).filter(x=>!demoUsers.has(x.author));
s.pushSubscriptions=(s.pushSubscriptions||[]).filter(x=>!demoUsers.has(x.userId));
s.coverageRequests=s.coverageRequests.map(x=>({...x,responses:(x.responses||[]).filter((r:Item)=>!demoUsers.has(r.userId))}));
break}
case 'categories':{admin();if(!Array.isArray(a.categories)||!a.categories.length)throw Error('Debe existir al menos una categoría.');s.categories=[...new Set(a.categories.map((x:any)=>text(x,100)))];break}
case 'handover.create': {
// Relevo de turno: root/admin/delegate activos (reservation queda fuera por
// la guarda anterior). Visible para esos tres roles vía visible(); el aviso
// 'all'/'schedule' tampoco llega a reservation, que solo recibe avisos de
// reservas dirigidos a su usuario.
const kinds:Record<string,string>={day:'day',dia:'day','día':'day',night:'night',noche:'night'};
const shiftKindRaw=a.shiftKind==null||a.shiftKind===''?'':String(a.shiftKind).toLowerCase();
if(shiftKindRaw&&!kinds[shiftKindRaw])throw Error('Turno no válido: día o noche.');
const handover={id:id(),author:u.id,authorName:u.name,text:text(a.text,2000),created:now,...(shiftKindRaw?{shiftKind:kinds[shiftKindRaw]}:{})};
s.handovers=[handover,...(s.handovers||[])].slice(0,100);
notify('Relevo de turno · '+u.name,'all','schedule',{kind:'handover',recordId:handover.id});break}
case 'alerts.sync': {
// Genera los avisos internos que falten hoy (delegado sin apuntarse,
// reincidencia, escalado 24/48 h). Idempotente por dedupeKey: invocarlo
// varias veces el mismo día no duplica avisos.
syncAlerts(s,new Date(now));break}
// Web push: solo se guardan suscripciones. El envío real NO está activado:
// faltan las claves VAPID (pública/privada/subject) en los secretos de
// Supabase y el envío desde la Edge Function tras el commit. Cada usuario
// gestiona solo las suyas y visible() nunca expone endpoints ajenos.
// OJO persistencia: handovers y pushSubscriptions son colecciones nuevas;
// la migración SQL debe añadirlas a tx_records (kind + listas de
// tx_load/tx_commit) o se pierden al recargar. Por eso cada registro
// lleva id, como exige tx_records (body->>'id' = id).
case 'push.subscribe': {
const subscription=a.subscription&&typeof a.subscription==='object'?a.subscription:a;
const endpoint=typeof subscription.endpoint==='string'?subscription.endpoint:'';
let url:URL;try{url=new URL(endpoint)}catch{throw Error('Suscripción push no válida.')}
if(url.protocol!=='https:'||url.username||url.password||endpoint.length>2048)throw Error('Suscripción push no válida.');
const key=(v:any)=>typeof v==='string'&&v.length>=8&&v.length<=512&&/^[A-Za-z0-9_-]+={0,2}$/.test(v)?v:null;
const p256dh=key(subscription.keys?.p256dh),auth=key(subscription.keys?.auth);
if(!p256dh||!auth)throw Error('Suscripción push no válida.');
s.pushSubscriptions||=[];
// Dedupe por endpoint: si el dispositivo cambia de cuenta, la suscripción
// pasa al usuario actual y deja de pertenecer al anterior.
const existing=s.pushSubscriptions.find(x=>x.endpoint===endpoint);
if(existing){existing.id||=id();existing.userId=u.id;existing.keys={p256dh,auth};existing.created=now}
else{if(s.pushSubscriptions.filter(x=>x.userId===u.id).length>=10)throw Error('Demasiados dispositivos suscritos. Desactiva las notificaciones en alguno antes de añadir otro.');s.pushSubscriptions.push({id:id(),userId:u.id,endpoint,keys:{p256dh,auth},created:now})}
break}
case 'push.unsubscribe': {
const endpoint=typeof a.endpoint==='string'?a.endpoint:(typeof a.subscription?.endpoint==='string'?a.subscription.endpoint:'');
if(!endpoint)throw Error('Indica la suscripción que quieres desactivar.');
// Solo la propia; si no existe o es de otro usuario no se toca nada.
s.pushSubscriptions=(s.pushSubscriptions||[]).filter(x=>!(x.userId===u.id&&x.endpoint===endpoint));
break}
case 'push.test': {
// Aviso de prueba solo para uno mismo: crea notificación interna y la Edge
// Function la envía por push a las suscripciones propias. Anti-spam: 1/min.
if(!(s.pushSubscriptions||[]).some(x=>x.userId===u.id))throw Error('Este móvil no tiene avisos activados todavía. Actívalos primero.');
const last=(s.notifications||[]).find(n=>n.kind==='push-test'&&n.target===u.id);
if(last&&Date.parse(now)-Date.parse(last.created)<60000)throw Error('Espera un minuto antes de enviar otro aviso de prueba.');
notify('Aviso de prueba de Staff Taximés · Si lo ves con la app cerrada, los avisos funcionan.',u.id,'home',{kind:'push-test'});break}
case 'notification.read': {for(const n of s.notifications)if((!isReservationUser(u)||(n.section==='reservations'&&n.target===u.id))&&(u.role!=='central'||n.section==='subscribers'||(n.section==='centrals'&&(n.target===u.id||String(n.target).startsWith('central:'))))&&(n.target==='all'&&u.role!=='central'||n.target===u.id||n.target==='delegates'&&['root','admin','delegate'].includes(u.role)||u.role==='central'&&String(n.target).startsWith('central:')||n.target==='admins'&&isAdmin(u))){if(!n.readBy.includes(u.id))n.readBy.push(u.id)}break}
default:throw Error('Acción desconocida.')}
s.audit.unshift({id:id(),type:a.type,author:u.name,created:now,record:a.id||''});s.audit=s.audit.slice(0,3000);s.notifications=s.notifications.slice(0,2000);
}
