"use client";
import {useMemo,useState} from 'react';
import {Medal,Star,Trophy} from 'lucide-react';
import type {Item} from '@/lib/model';
import {monday,dateAdd} from '@/lib/model';

// Estrellas de delegados (2026-12-30): 1 por día conectado con estado,
// 2 si atiende incidencia, 3 si responde a la central de servicio 24 h.
// Ranking semanal y mensual para delegados y administración.
export function starTotals(days:Item[],adjustments:Item[],from:string,to:string){
  const map=new Map<string,{userId:string;name:string;stars:number;days:number}>();
  const add=(userId:string,name:string,stars:number,day=false)=>{
    const row=map.get(userId)||{userId,name,stars:0,days:0};
    row.name=name||row.name;row.stars+=stars;if(day)row.days+=1;map.set(userId,row);
  };
  for(const d of days||[])if(d.date>=from&&d.date<=to)add(d.userId,d.name,Number(d.stars)||0,true);
  for(const a of adjustments||[])if(a.date>=from&&a.date<=to)add(a.userId,a.name,Number(a.delta)||0);
  return [...map.values()].map(r=>({...r,stars:Math.max(0,r.stars)})).sort((a,b)=>b.stars-a.stars||b.days-a.days||a.name.localeCompare(b.name,'es'));
}
export function monthStars(days:Item[],adjustments:Item[],userId:string){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
  return starTotals(days,adjustments,today.slice(0,8)+'01',today).find(r=>r.userId===userId)?.stars||0;
}
export default function Stars({days,adjustments,users,user,admin,lang,busy,act}:{days:Item[];adjustments:Item[];users:Item[];user:Item;admin:boolean;lang:string;busy:boolean;act:(a:Item,close?:boolean)=>Promise<boolean>}){
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
  const weekFrom=monday(),weekTo=dateAdd(weekFrom,6),monthFrom=today.slice(0,8)+'01';
  const weekly=useMemo(()=>starTotals(days,adjustments,weekFrom,weekTo),[days,adjustments,weekFrom,weekTo]);
  const monthly=useMemo(()=>starTotals(days,adjustments,monthFrom,today),[days,adjustments,monthFrom,today]);
  const delegates=users.filter(u=>u.role==='delegate'&&u.status==='active');
  const [target,setTarget]=useState('');const [amount,setAmount]=useState('1');const [reason,setReason]=useState('');
  const leader=monthly[0];
  const ranking=(rows:Item[],title:string)=>(
    <section className="panel padded stars-ranking">
      <h2>{title}</h2>
      {!rows.length?<p>{t('Todavía no hay estrellas en este periodo. Conéctate y pon tu estado para ganar la primera.','Encara no hi ha estrelles en aquest període. Connecta’t i posa el teu estat per guanyar la primera.')}</p>
      :<ol className="stars-list">{rows.map((r,i)=><li key={r.userId} className={r.userId===user.id?'me':''}>
        <span className="stars-pos">{i===0?'🏆':i+1}</span>
        <span className="stars-name"><strong>{r.name}</strong><small>{r.days} {t('días activo','dies actiu')}</small></span>
        <span className="stars-count">🌟 {r.stars}</span>
      </li>)}</ol>}
    </section>
  );
  const remove=async(e:any)=>{e.preventDefault();if(!target)return;const ok=await act({type:'star.adjust',userId:target,delta:-Math.abs(parseInt(amount,10)||0),reason:reason.trim()},false);if(ok){setReason('');setAmount('1')}};
  return <section>
    <div className="stars-hero panel padded">
      <span className="stars-hero-icon"><Trophy size={34}/></span>
      <div>
        <h2>{t('Delegado del mes','Delegat del mes')}</h2>
        <p>{leader&&leader.stars>0?<><Medal size={17}/> <strong>{leader.name}</strong> · 🌟 {leader.stars} {t('estrellas este mes. ¡Enhorabuena!','estrelles aquest mes. Enhorabona!')}</>:t('Aún no hay líder este mes: la primera estrella puede ser tuya.','Encara no hi ha líder aquest mes: la primera estrella pot ser teva.')}</p>
        <p className="stars-rules">
          ⭐ {t('1 estrella por día que te conectas y pones tu estado Disponible u Ocupado.','1 estrella per dia que et connectes i poses el teu estat Disponible o Ocupat.')}<br/>
          ⭐⭐ {t('2 estrellas si además atiendes una incidencia ese día.','2 estrelles si a més atens una incidència aquell dia.')}<br/>
          ⭐⭐⭐ {t('3 estrellas si estás de servicio 24 h y respondes a la central.','3 estrelles si estàs de servei 24 h i respons a la central.')}<br/>
          <small>{t('Cuenta la actividad real, no dejar la app abierta.','Compta l’activitat real, no deixar l’app oberta.')}</small>
        </p>
      </div>
    </div>
    <div className="stars-grid">
      {ranking(weekly,t('Ranking de la semana','Rànquing de la setmana'))}
      {ranking(monthly,t('Ranking del mes','Rànquing del mes'))}
    </div>
    {admin&&<section className="panel padded stars-admin">
      <h2><Star size={19}/> {t('Quitar estrellas (administración)','Treure estrelles (administració)')}</h2>
      <p><small>{t('Solo si hay trampa. Queda registrado con el motivo.','Només si hi ha trampa. Queda registrat amb el motiu.')}</small></p>
      <form onSubmit={remove} className="stars-form">
        <label>{t('Delegado','Delegat')}<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t('Selecciona…','Selecciona…')}</option>{delegates.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label>{t('Estrellas a quitar','Estrelles a treure')}<input required type="number" min="1" max="50" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>{t('Motivo','Motiu')}<input required maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder={t('Ej. actividad no real','Ex. activitat no real')}/></label>
        <button type="submit" className="primary" disabled={busy||!target||!reason.trim()}>{t('Quitar estrellas','Treure estrelles')}</button>
      </form>
      {!!(adjustments||[]).length&&<><h3>{t('Ajustes registrados','Ajustos registrats')}</h3><ul className="stars-adjustments">{adjustments.slice(0,20).map(a=><li key={a.id}><strong>{a.name}</strong> {a.delta} 🌟 · {a.reason} <small>({a.date} · {a.authorName})</small></li>)}</ul></>}
    </section>}
  </section>;
}
