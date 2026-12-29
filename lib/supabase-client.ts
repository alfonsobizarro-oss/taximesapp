import {createClient} from '@supabase/supabase-js';
import {supabaseUrl,supabaseKey} from './supabase-config';
let client:ReturnType<typeof createClient>|undefined;
// 2026-12-29: la app se quedaba en «Conectando…/Cargando…» en el iPhone.
// Causa probable: el lock entre pestañas de supabase-js (navigator.locks)
// puede quedarse retenido por una instancia anterior de la PWA y getSession()
// nunca resuelve; además ninguna llamada tenía timeout. Sin lock entre
// pestañas (cada pestaña gestiona su sesión; el refresco duplicado es
// inofensivo aquí) y con timeout en cada fetch, la carga siempre termina:
// o entra, o muestra el acceso/error con reintento.
// AbortSignal.timeout no existe en Safari/iOS < 16 y lanzaba en el arranque
// (2026-12-29): timeout manual con AbortController, compatible con Safari 12+.
function timeoutSignal(ms:number){const c=new AbortController();setTimeout(()=>{try{c.abort()}catch{}},ms);return c.signal}
export function supabase(){return client??=createClient(supabaseUrl,supabaseKey,{auth:{flowType:'pkce',lock:async(_name:string,_acquireTimeout:number,fn:()=>Promise<any>)=>fn()},global:{fetch:(input:any,init:any={})=>fetch(input,{...init,signal:init.signal??timeoutSignal(20000)})}})}
export async function apiFetch(path:string,init:RequestInit={}){
  // getSession() sin límite podía dejar «Cargando…» eterno si la sesión
  // local estaba corrupta/bloqueada: a los 8 s se sigue sin token y la
  // pantalla de fallo ofrece reintentar, entrar o reparar (/rescate.html).
  const session=await Promise.race([
    supabase().auth.getSession().then(r=>r.data.session).catch(()=>null),
    new Promise<null>(resolve=>setTimeout(()=>resolve(null),8000)),
  ]);
  const headers=new Headers(init.headers);
  if(session)headers.set('Authorization','Bearer '+session.access_token);
  headers.set('apikey',supabaseKey);
  // Directo a la Edge Function (con CORS) en vez de /api/* del propio
  // origen: así la misma app funciona servida desde un origen limpio de
  // emergencia si el principal queda envenenado por un service worker.
  const target=supabaseUrl+'/functions/v1/taximes-api'+path.replace(/^\/api/,'');
  return fetch(target,{...init,headers,cache:'no-store',signal:init.signal??timeoutSignal(20000)});
}
