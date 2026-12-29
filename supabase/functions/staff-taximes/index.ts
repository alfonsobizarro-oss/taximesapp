// Staff Taximés servida desde Supabase (origen limpio de emergencia,
// 2026-12-29): el origen principal quedó inaccesible en algunos iPhone
// por un service worker defectuoso (v8). Misma app compilada con
// basePath=/functions/v1/staff-taximes, sin service worker; la API va
// directa a taximes-api con CORS. Assets generados desde dist/client.
import {A0} from './assets0.ts';
import {A1} from './assets1.ts';
import {A2} from './assets2.ts';
import {A3} from './assets3.ts';
const ASSETS:Record<string,string>={...A0,...A1,...A2,...A3};
const TYPES:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
Deno.serve((req:Request)=>{
  const url=new URL(req.url);
  let path=url.pathname.split('/staff-taximes')[1]||'/';
  if(path==='')path='/';
  if(path==='/rescate')path='/rescate.html';
  if(path==='/privacidad')path='/privacidad.html';
  if(path==='/reservas')path='/reservas.html';
  const body=ASSETS[path]??ASSETS['/'];
  const ext=path.includes('.')?path.slice(path.lastIndexOf('.')):'.html';
  const immutable=path.startsWith('/_next/static/');
  return new Response(body,{headers:{
    'Content-Type':TYPES[ext]||'text/html; charset=utf-8',
    'Cache-Control':immutable?'public, max-age=31536000, immutable':'no-cache',
    'X-Content-Type-Options':'nosniff',
  }});
});
