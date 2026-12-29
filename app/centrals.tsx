"use client";
import {useEffect,useRef,useState} from 'react';
import {Mic,Paperclip,RadioTower,Send,Users} from 'lucide-react';
import type {Item,State} from '@/lib/model';
import {AttachmentList} from './improvements';

export default function Centrals({state,user,lang,busy,act,uploadFile}:{state:State,user:Item,lang:string,busy:boolean,act:(action:Item,close?:boolean)=>Promise<boolean>,uploadFile:(file:File)=>Promise<Item|null>}){
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const centrals=((state as any).centrals||[]).filter((c:Item)=>c.channel); // solo canales; ninguna central fuera (Loli ya no sale en la lista)
  const isCentral=user.role==='central';
  const [selected,setSelected]=useState<string>(isCentral?user.centralId:'');
  const [text,setText]=useState('');
  const [recording,setRecording]=useState(false);
  const [error,setError]=useState('');
  const recorder=useRef<MediaRecorder|null>(null);
  const ptt=useRef<{started:number,cancelled:boolean,channel:string}|null>(null);
  const fileRef=useRef<HTMLInputElement>(null);
  const endRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!centrals.some((c:Item)=>c.id===selected))setSelected(centrals[0]?.id||'')},[centrals,selected]);
  const central=centrals.find((c:Item)=>c.id===selected);
  const ownCentral=isCentral?centrals.find((c:Item)=>c.id===user.centralId):undefined;
  
  const channel=central?'central:'+central.id:'';
  const messages=state.messages.filter(m=>m.channel===channel);
  const delegates=state.users.filter(u=>u.role==='delegate'&&u.available);
  const cars=state.users.filter((u:any)=>u.car);
  // Centrales conectadas DENTRO de este canal: las asignadas a este canal y
  // las de una central que no es canal (p. ej. Loli), que entran en todos.
  const channelIds=new Set(centrals.map((c:Item)=>c.id));
  const centralsOnline=state.users.filter((u:any)=>u.role==='central'&&u.online&&u.presenceStatus!=='off'&&u.presenceStatus!=='off'&&(u.centralId===central?.id||!channelIds.has(u.centralId)));
  const isBcn=!!central?.barcelona;
  const canTalk=!!central&&central.status==='active'&&(isCentral||user.role==='root'||user.role==='admin'||centralsOnline.length>0);
  const connectedCount=centralsOnline.length+delegates.length+(isBcn?0:cars.length);
  useEffect(()=>{endRef.current?.scrollIntoView({block:'nearest'})},[messages.length,channel]);
  const fmt=(d:string)=>new Date(d).toLocaleString(lang==='ca'?'ca-ES':'es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Madrid'});

  async function sendFile(file:File,targetChannel:string){
    const uploaded=await uploadFile(file);
    if(uploaded)await act({type:'chat.send',channel:targetChannel,text:'',files:[uploaded]},false);
  }
  async function startPtt(){
    if(recording||busy||!channel)return;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const rec=new MediaRecorder(stream);recorder.current=rec;
      const chunks:BlobPart[]=[];ptt.current={started:Date.now(),cancelled:false,channel};
      rec.ondataavailable=e=>chunks.push(e.data);
      rec.onstop=()=>{
        stream.getTracks().forEach(track=>track.stop());setRecording(false);
        const info=ptt.current;ptt.current=null;
        if(!info||info.cancelled||Date.now()-info.started<500)return;
        const ext=rec.mimeType.includes('mp4')?'m4a':rec.mimeType.includes('ogg')?'ogg':'webm';
        void sendFile(new File(chunks,'nota-de-voz.'+ext,{type:rec.mimeType||'audio/webm'}),info.channel);
      };
      rec.start();setRecording(true);setError('');
    }catch{setError(t('No se ha podido acceder al micrófono. Comprueba el permiso del navegador.','No s’ha pogut accedir al micròfon. Comprova el permís del navegador.'))}
  }
  function stopPtt(cancelled=false){
    if(!recording)return;
    if(ptt.current)ptt.current.cancelled=cancelled;
    recorder.current?.stop();
  }

  return <><div className="page-heading"><div><p className="eyebrow">{t('COMUNICACIÓN DIRECTA','COMUNICACIÓ DIRECTA')}</p><h1>{t('Centrales','Centrals')}</h1><p>{isCentral?t('Apartado exclusivo de centrales. Entra en un canal y habla con quien esté conectado: en Barcelona solo delegados; en el resto, delegados y coches.','Apartat exclusiu de centrals. Entra en un canal i parla amb qui estigui connectat: a Barcelona només delegats; a la resta, delegats i cotxes.'):t('Elige un canal disponible para hablar con esa central.','Tria un canal disponible per parlar amb aquesta central.')}</p></div>
  {isCentral&&ownCentral&&<span className="presence-quick">{[['available',t('🟢 Disponible','🟢 Disponible')],['busy',t('🟠 Ocupado','🟠 Ocupat')],['off',t('⚪ Fuera de servicio','⚪ Fora de servei')]].map(([v,l])=><button key={v} type="button" className={(user.presenceStatus||(ownCentral.available===false?'off':'available'))===v?'primary':'secondary'} disabled={busy} onClick={()=>act({type:'user.presence',status:v},false)}>{l}</button>)}</span>}</div>
  <div className="chat-layout panel centrals-layout"><aside className="channels">
    <div className="nav-caption">{t('CANALES','CANALS')}</div>
    {centrals.map((c:Item)=>{const n=state.users.filter((u:any)=>u.role==='central'&&u.online&&u.presenceStatus!=='off'&&(u.centralId===c.id||!channelIds.has(u.centralId))).length+delegates.length+(c.barcelona?0:cars.length);return <button key={c.id} className={selected===c.id?'selected':''} onClick={()=>setSelected(c.id)}><span className="channel-icon"><RadioTower size={20}/></span><span><strong>{c.name}</strong><small>{n} {t('conectados en el canal','connectats al canal')}</small></span></button>})}
    {!centrals.length&&<div className="empty"><RadioTower/><p>{t('No hay ningún canal disponible ahora.','No hi ha cap canal disponible ara.')}</p></div>}
  </aside>
  <section className="chat-main"><header><strong>{central?t('Canal','Canal')+' '+central.name:t('Sin canal','Sense canal')}</strong><small>{central?t('Centrales, delegados'+(isBcn?'':' y coches')+' conectados en este canal','Centrals, delegats'+(isBcn?'':' i cotxes')+' connectats en aquest canal'):''}</small></header>
    {central&&<div className="centrals-connected"><strong><Users size={17}/> {t('Conectados en este canal','Connectats en aquest canal')} ({connectedCount})</strong>
    <div className="connected-group"><h3>📻 {t('Centrales conectadas','Centrals connectades')} ({centralsOnline.length})</h3>
    {centralsOnline.length?<ul>{centralsOnline.map((d:any)=><li key={d.id} className="is-central"><span className={'available-dot presence-'+(d.presenceStatus||'available')}/><span>{d.centralName&&d.centralName!==central.name?d.centralName+' · ':''}{d.name}</span><small className="role-badge badge-central">📻 {t('Central','Central')}{d.presenceStatus==='busy'?' · '+t('Ocupado','Ocupat'):''}</small></li>)}</ul>:<p>{t('Ninguna central conectada en este canal ahora.','Cap central connectada en aquest canal ara.')}</p>}</div>
    <div className="connected-group"><h3>🧑‍✈️ {t('Delegados conectados','Delegats connectats')} ({delegates.length})</h3>
    {delegates.length?<ul>{delegates.map((d:any)=><li key={d.id} className="is-delegate"><span className={'available-dot presence-'+(d.presenceStatus||'available')}/><span>{[d.fleet,d.name].filter(Boolean).join(' · ')}</span><small className="role-badge badge-delegate">{t('Delegado','Delegat')}{d.presenceStatus==='busy'?' · '+t('Ocupado','Ocupat'):''}</small></li>)}</ul>:<p>{t('Ningún delegado conectado ahora.','Cap delegat connectat ara.')}</p>}</div>
    {!isBcn&&<div className="connected-group"><h3>🚖 {t('Coches / asociados conectados','Cotxes / associats connectats')} ({cars.length})</h3>
    {cars.length?<ul>{cars.map((d:any)=><li key={d.id} className="is-car"><span className={'available-dot presence-'+(d.presenceStatus||'available')}/><span>{[d.fleet,d.name].filter(Boolean).join(' · ')}</span><small className="role-badge badge-car">🚖 {t('Coche','Cotxe')}{d.presenceStatus==='busy'?' · '+t('Ocupado','Ocupat'):''}</small></li>)}</ul>:<p>{t('Ningún coche conectado ahora.','Cap cotxe connectat ara.')}</p>}</div>}
    </div>}
    <div className="messages">{messages.map(m=><div key={m.id} className={'message '+(m.author===user.id?'own':'')}><strong>{m.authorName}</strong><p>{m.text}</p><AttachmentList files={m.files} lang={lang}/><small>{fmt(m.created)}</small></div>)}
    {central&&!canTalk&&<div className="empty"><RadioTower/><p>{t('No hay ninguna central conectada en este canal ahora.','No hi ha cap central connectada en aquest canal ara.')}</p></div>}{canTalk&&!messages.length&&<div className="empty"><RadioTower/><p>{t('Inicia la comunicación.','Inicia la comunicació.')}</p></div>}<div ref={endRef}/></div>
    {canTalk&&<div className="composer centrals-composer">{error&&<p className="error">{error}</p>}
      <form onSubmit={async e=>{e.preventDefault();if(text.trim()&&await act({type:'chat.send',channel,text},false))setText('')}}>
        <button type="button" title={t('Adjuntar','Adjunta')} disabled={busy} onClick={()=>fileRef.current?.click()}><Paperclip size={21}/></button>
        <input placeholder={t('Escribe un mensaje…','Escriu un missatge…')} value={text} onChange={e=>setText(e.target.value)}/>
        <button className="send" disabled={busy||!text.trim()} aria-label={t('Enviar','Envia')}><Send size={19}/></button>
      </form>
      <button type="button" className={'ptt-button '+(recording?'recording':'')} disabled={busy&&!recording} aria-pressed={recording}
        onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);void startPtt()}}
        onPointerUp={e=>{e.preventDefault();stopPtt(false)}}
        onPointerCancel={()=>stopPtt(true)} onContextMenu={e=>e.preventDefault()}
        onKeyDown={e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();void startPtt()}}}
        onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();stopPtt(false)}}}>
        <Mic size={28}/><span>{recording?t('🔴 Hablando… suelta para enviar','🔴 Parlant… deixa anar per enviar'):t('Mantén pulsado para hablar','Mantén premut per parlar')}</span>
      </button>
      <input ref={fileRef} type="file" hidden accept="image/*,.pdf,.docx,.xlsx,.txt,audio/*" onChange={e=>{const f=e.target.files?.[0];if(f&&channel)void sendFile(f,channel);e.target.value=''}}/>
    </div>}
  </section></div></>;
}
