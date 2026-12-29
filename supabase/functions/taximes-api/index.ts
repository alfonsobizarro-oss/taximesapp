import {createClient} from 'npm:@supabase/supabase-js@2.116.0';
import {seed,visible,isAdmin, type Item} from './model.ts';
import {isReservationUser} from './reservations.ts';
import {apply} from './actions.ts';
import {sendPushForNewNotifications} from './push.ts';

const backend=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const json=(value:Record<string,unknown>,status=200)=>Response.json({...value,capabilities:{coordinationV1:true,reservationsV1:true,reservationChangesV1:true},serverTime:new Date().toISOString()},{status,headers:{'Cache-Control':'private, no-store'}});
const has=(files:Item[],id:string)=>files?.some(f=>f.id===id);
// CORS (2026-12-29): la app también se sirve desde un origen limpio de
// emergencia; el cliente llama directo a esta función con Bearer+apikey.
const ALLOWED_ORIGINS=new Set(['https://taximesapp.taximes.workers.dev','https://alfonsobizarro-oss.github.io','https://nraqlebivwcgsgtveenz.supabase.co','http://localhost:5173','http://127.0.0.1:5173']);
const corsHeaders=(req:Request)=>{const origin=req.headers.get('origin')||'';return ALLOWED_ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Max-Age':'86400','Vary':'Origin'}:{};};
const handler=async(req:Request)=>{
  // Registro de errores de cliente (2026-12-29): sin auth, solo log truncado,
  // para diagnosticar móviles donde la app no carga sin acceso a consola.
  if(new URL(req.url).pathname.endsWith('/client-error')&&req.method==='POST'){
    try{const raw=(await req.text()).slice(0,4000);console.error('CLIENT-ERROR',raw)}catch{}
    return new Response(null,{status:204});
  }
  try{
    const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if(!token)return json({error:'Inicia sesión para acceder.'},401);
    const {data:identity,error:authError}=await backend.auth.getUser(token);
    if(authError||!identity.user)return json({error:'Tu sesión ha caducado. Vuelve a entrar.'},401);
    const account=identity.user;
    if(!account.email_confirmed_at)return json({error:'Confirma primero tu correo electrónico.'},403);
    const {data:r,error:loadError}=await backend.rpc('tx_load_reservations');
    if(loadError)throw loadError;
    const s=r.state;
    let user=s.users.find((u:Item)=>u.id===account.id)||{id:account.id,email:account.email,name:String(account.user_metadata?.name||account.user_metadata?.full_name||'Usuario').slice(0,100),role:'pending',status:'pending'};
    // Email comes from verified Auth identity; metadata is used only as display text.
    const canSetup=!r.initialized&&!!r.owner_email&&account.email?.toLowerCase()===r.owner_email.toLowerCase();
    const path=new URL(req.url).pathname.split('/taximes-api/')[1]||'';
    if(path==='state'){
      if(req.method==='GET'){
        // A confirmed new account is queued for approval without assigning an operational role.
        if(r.initialized&&!s.users.some((u:Item)=>u.id===account.id)){
          apply(s,user,{type:'register',name:user.name});
          const {data:version,error}=await backend.rpc('tx_commit_reservations',{expected_version:r.version,next_state:s,new_events:[]});
          if(error)throw error;
          return json({user,state:null,version,setup:false});
        }
        return json({user,state:user.status==='active'?visible(s,user):null,version:r.version,setup:canSetup});
      }
      if(req.method!=='POST')return json({error:'Método no permitido.'},405);
      const raw=await req.text();if(raw.length>1500000)return json({error:'El archivo supera el tamaño permitido.'},413);
      const action=JSON.parse(raw);
      if(action.type==='setup'){
        if(!canSetup)return json({error:'Solo el propietario puede iniciar la aplicación.'},403);
        user={...user,role:'root',status:'active'};
        const next=seed(user);
        const {data:version,error}=await backend.rpc('tx_commit_reservations',{expected_version:r.version,next_state:next,new_events:[]});
        if(error)throw error;
        return json({user,state:visible(next,user),version});
      }
      if(!r.initialized)return json({error:'El superadministrador debe completar la configuración inicial.'},409);
      if(action.version!==r.version)return json({error:'Hay cambios nuevos. Actualiza y vuelve a guardar.'},409);
      if(action.type==='register'&&user.status==='blocked')return json({error:'Tu acceso está desactivado. Contacta con administración.'},403);
      if(Array.isArray(action.files)){
        const verified=[];
        for(const file of action.files.slice(0,5)){
          const {data:f,error}=await backend.from('tx_files').select('*').eq('id',String(file.id)).maybeSingle();
          if(error||!f||(f.owner!==user.id&&!(isAdmin(user)&&s.documents.some((d:Item)=>has(d.files,f.id)))))return json({error:'Archivo no autorizado.'},403);
          verified.push({id:f.id,name:f.name,type:f.type,size:f.size});
        }
        action.files=verified;
      }
      const beforeNotificationIds=new Set((s.notifications||[]).map((n:Item)=>n.id));
      const events=apply(s,user,action)||[];
      if(JSON.stringify(s).length>1800000)return json({error:'Se ha alcanzado el límite de capacidad de la aplicación. Contacta con administración.'},413);
      const {data:version,error}=await backend.rpc('tx_commit_reservations',{expected_version:r.version,next_state:s,new_events:events});
      if(error)throw error;
      // Push tras el commit: nunca bloquea la acción si el envío falla.
      try{
        const gone=await sendPushForNewNotifications(s,beforeNotificationIds);
        if(gone.length){
          s.pushSubscriptions=(s.pushSubscriptions||[]).filter((x:Item)=>!gone.includes(x.endpoint));
          await backend.rpc('tx_commit_reservations',{expected_version:version,next_state:s,new_events:[]});
        }
      }catch(pushError){console.error('Push dispatch failed',(pushError as Error)?.message||'unknown')}
      return json({user,state:user.status==='active'?visible(s,user):null,version});
    }
    if(user.status!=='active'||!['root','admin','delegate','reservation','central'].includes(user.role))return json({error:'Acceso no autorizado.'},403);
    if(isReservationUser(user))return json({error:'Tu acceso está limitado a reservas.'},403);
    if(path==='reservation-history'&&req.method==='GET'){
      if(!isAdmin(user))return json({error:'Solo Central puede consultar el histórico.'},403);
      const before=new URL(req.url).searchParams.get('before');
      if(before!==null&&!/^\d{1,18}$/.test(before))return json({error:'Página no válida.'},400);
      let query=backend.from('tx_reservation_events').select('sequence,event').order('sequence',{ascending:false}).limit(51);
      if(before)query=query.lt('sequence',before);
      const {data:rows,error}=await query;if(error)throw error;
      const page=rows.slice(0,50);return json({events:page.map(row=>row.event),nextCursor:rows.length>50?String(page[49].sequence):null});
    }
    if(path==='coordination-history'&&req.method==='GET'){
      if(!isAdmin(user))return json({error:'Solo Administración puede consultar el histórico.'},403);
      const before=new URL(req.url).searchParams.get('before');
      if(before!==null&&!/^\d{1,18}$/.test(before))return json({error:'Página no válida.'},400);
      let query=backend.from('tx_coordination_events').select('sequence,event').order('sequence',{ascending:false}).limit(51);
      if(before)query=query.lt('sequence',before);
      const {data:rows,error}=await query;if(error)throw error;
      const page=rows.slice(0,50);
      return json({events:page.map(row=>row.event),nextCursor:rows.length>50?String(page[49].sequence):null});
    }
    if(path==='files'&&req.method==='POST'){
      const form=await req.formData(),f=form.get('file');
      if(!(f instanceof File)||!f.size||f.size>10485760)return json({error:'Máximo 10 MB por archivo.'},413);
      if(!['pdf','png','jpg','jpeg','webp','gif','xlsx','xls','csv','docx','txt','mp3','m4a','webm','ogg','wav','mp4'].includes(f.name.split('.').pop()?.toLowerCase()||''))return json({error:'Formato de archivo no admitido.'},400);
      const id=crypto.randomUUID(),type=f.type||'application/octet-stream';
      const {error:uploadError}=await backend.storage.from('taximes-private').upload(id,f,{contentType:type,upsert:false});
      if(uploadError)throw uploadError;
      const record={id,owner:user.id,name:f.name.slice(0,255),type,size:f.size};
      const {error}=await backend.from('tx_files').insert(record);
      if(error){await backend.storage.from('taximes-private').remove([id]);throw error}
      return json({id,name:record.name,type,size:f.size});
    }
    if(path.startsWith('files/')&&req.method==='GET'){
      const id=path.slice(6);
      if(!/^[0-9a-f-]{36}$/.test(id))return json({error:'Archivo no encontrado.'},404);
      const {data:f,error}=await backend.from('tx_files').select('*').eq('id',id).maybeSingle();
      if(error||!f)return json({error:'Archivo no encontrado.'},404);
      const shared=user.role!=='central'&&(s.documents.some((d:Item)=>has(d.files,id))||s.incidents.some((i:Item)=>has(i.files,id)||i.comments.some((c:Item)=>has(c.files,id))))||s.messages.some((m:Item)=>has(m.files,id)&&(isAdmin(user)||(user.role==='central'?(typeof m.channel==='string'&&m.channel.startsWith('central:')&&(s.centrals||[]).some((c:Item)=>c.id===m.channel.slice(8)&&c.status==='active'&&c.available!==false)):user.role==='delegate'&&(m.channel==='general'||m.channel===user.id||(typeof m.channel==='string'&&m.channel.startsWith('central:')&&(s.centrals||[]).some((c:Item)=>c.id===m.channel.slice(8)&&c.status==='active'&&c.available!==false))))));
      if(f.owner!==user.id&&!shared)return json({error:'Archivo no autorizado.'},403);
      const {data:blob,error:downloadError}=await backend.storage.from('taximes-private').download(id);
      if(downloadError)throw downloadError;
      return new Response(blob,{headers:{'Content-Type':f.type,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }
    return json({error:'Ruta no encontrada.'},404);
  }catch(error){
    const message=String((error as Error)?.message||'');
    if(message.includes('TX_CONFLICT'))return json({error:'Otro usuario ha guardado cambios. Actualiza y vuelve a intentarlo.'},409);
    // Domain validation messages are safe; infrastructure errors are not sent to clients.
    if(error instanceof Error&&!('code' in error))return json({error:message||'No se pudo guardar.'},400);
    console.error('Taximes operation failed', (error as {code?:string})?.code||'unknown');
    return json({error:'No se pudo completar la operación. Vuelve a intentarlo.'},503);
  }
};
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:corsHeaders(req)});
  const res=await handler(req);
  const headers=new Headers(res.headers);
  for(const [k,v] of Object.entries(corsHeaders(req)))headers.set(k,v);
  return new Response(res.body,{status:res.status,statusText:res.statusText,headers});
});
