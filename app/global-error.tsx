"use client";
// Pantalla de error propia (2026-12-29): en vez del «This page couldn't load»
// en inglés sin detalle, muestra el error real en castellano y lo registra en
// el servidor para poder diagnosticar el móvil afectado sin consola.
import {useEffect} from 'react';
export default function GlobalError({error,reset}:{error:Error&{digest?:string};reset:()=>void}){
  useEffect(()=>{
    try{
      var body=JSON.stringify({message:String(error&&error.message||error),stack:String(error&&error.stack||'').slice(0,2000),digest:error&&error.digest||'',ua:navigator.userAgent,href:location.href,at:new Date().toISOString()});
      if(navigator.sendBeacon)navigator.sendBeacon('https://nraqlebivwcgsgtveenz.supabase.co/functions/v1/taximes-api/client-error',new Blob([body],{type:'text/plain'}));
    }catch(e){}
  },[error]);
  return <html lang="es"><body style={{fontFamily:'system-ui,sans-serif',margin:0,padding:24,background:'#14101d',color:'#f5edf9'}}>
    <h1 style={{fontSize:24}}>Staff Taximés no ha podido cargar</h1>
    <p>Ha ocurrido un error en este móvil. Ya ha quedado registrado para repararlo.</p>
    <p style={{background:'#211826',borderRadius:12,padding:14,wordBreak:'break-word',fontSize:14}}>{String(error&&error.message||error)}</p>
    <button onClick={()=>reset()} style={{background:'linear-gradient(135deg,#7b2ff7,#d949a0 55%,#00a8c8)',color:'#fff',border:0,borderRadius:12,padding:'14px 22px',fontSize:16,fontWeight:700}}>Reintentar</button>
  </body></html>;
}
