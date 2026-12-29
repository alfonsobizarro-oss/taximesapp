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
export function supabase(){return client??=createClient(supabaseUrl,supabaseKey,{auth:{flowType:'pkce',lock:async(_name:string,_acquireTimeout:number,fn:()=>Promise<any>)=>fn()},global:{fetch:(input:any,init:any={})=>fetch(input,{...init,signal:init.signal??AbortSignal.timeout(20000)})}})}
export async function apiFetch(path:string,init:RequestInit={}){
  const {data:{session}}=await supabase().auth.getSession();
  const headers=new Headers(init.headers);
  if(session)headers.set('Authorization','Bearer '+session.access_token);
  return fetch(path,{...init,headers,cache:'no-store',signal:init.signal??AbortSignal.timeout(20000)});
}
