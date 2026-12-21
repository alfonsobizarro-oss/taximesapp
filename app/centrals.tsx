"use client";
import {useEffect,useRef,useState} from 'react';
import {Mic,Paperclip,RadioTower,Send,Users} from 'lucide-react';
import type {Item,State} from '@/lib/model';
import {AttachmentList} from './improvements';

export default function Centrals({state,user,lang,busy,act,uploadFile}:{state:State,user:Item,lang:string,busy:boolean,act:(action:Item,close?:boolean)=>Promise<boolean>,uploadFile:(file:File)=>Promise<Item|null>}){
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const centrals=(state as any).centrals||[];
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
  const canTalk=!!central&&central.status==='active'&&(isCentral||central.availableNow);
  const channel=central?'central:'+central.id:'';
  const messages=state.messages.filter(m=>m.channel===channel);
  const delegates=state.users.filter(u=>u.role==='delegate'&&u.available);
  const cars=state.users.filter((u:any)=>u.car);
  const isBcn=!!central?.barcelona;
  const connected=isBcn?delegates:[...delegates,...cars];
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
  {isCentral&&ownCentral&&<button type="button" className={ownCentral.available===false?'primary':'secondary'} disabled={busy} onClick={()=>act({type:'central.availability',available:ownCentral.available===false},false)}>{ownCentral.available===false?t('🟢 Ponerme disponible','🟢 Posa’m disponible'):t('⚪ Ponerme no disponible','⚪ Posa’m no disponible')}</button>}</div>
  <div className="chat-layout panel centrals-layout"><aside className="channels">
    <div className="nav-caption">{t('CANALES','CANALS')}</div>
    {centrals.map((c:Item)=><button key={c.id} className={selected===c.id?'selected':''} onClick={()=>setSelected(c.id)}><span className="channel-icon"><RadioTower size={20}/></span><span><strong>{c.availableNow?'🟢 ':'⚪ '}{c.name}</strong><small>{c.status!=='active'?t('Desactivada','Desactivada'):c.availableNow?t('Conectada · Disponible','Connectada · Disponible'):c.online?t('Conectada · No disponible','Connectada · No disponible'):t('No conectada','No connectada')}</small></span></button>)}
    {!centrals.length&&<div className="empty"><RadioTower/><p>{t('No hay ningún canal disponible ahora.','No hi ha cap canal disponible ara.')}</p></div>}
  </aside>
  <section className="chat-main"><header><strong>{central?(central.availableNow?'🟢 ':'⚪ ')+central.name:t('Sin canal','Sense canal')}</strong><small>{central?(central.availableNow?t('Central conectada y disponible','Central connectada i disponible'):t('Central no conectada o no disponible ahora','Central no connectada o no disponible ara')):''}</small></header>
    {central&&<div className="centrals-connected"><strong><Users size={17}/> {t('Conectados en este canal','Connectats en aquest canal')} ({connected.length})</strong>
    {connected.length?<ul>{connected.map((d:any)=><li key={d.id}><span className="available-dot"/><span>{[d.fleet,d.name].filter(Boolean).join(' · ')}</span><small>{d.role==='delegate'?t('Delegado','Delegat'):t('Coche','Cotxe')}</small></li>)}</ul>:<p>{isBcn?t('Ningún delegado conectado ahora.','Cap delegat connectat ara.'):t('Ningún delegado ni coche conectado ahora.','Cap delegat ni cotxe connectat ara.')}</p>}</div>}
    <div className="messages">{messages.map(m=><div key={m.id} className={'message '+(m.author===user.id?'own':'')}><strong>{m.authorName}</strong><p>{m.text}</p><AttachmentList files={m.files} lang={lang}/><small>{fmt(m.created)}</small></div>)}
    {central&&!canTalk&&<div className="empty"><RadioTower/><p>{t('Esta central no está conectada o no está disponible ahora.','Aquesta central no està connectada o no està disponible ara.')}</p></div>}{canTalk&&!messages.length&&<div className="empty"><RadioTower/><p>{t('Inicia la comunicación.','Inicia la comunicació.')}</p></div>}<div ref={endRef}/></div>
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
