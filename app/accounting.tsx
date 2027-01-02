"use client";
import {useMemo,useState} from 'react';
import {Calculator,Download,Percent,Pencil,Plus,Trash2,X} from 'lucide-react';
import type {Item} from '@/lib/model';

// Contabilidad de servicios (2027-01-02): solo administración.
// Servicio = fecha + nº de abonado + importe + peajes, con descuento
// del 15% sobre el importe si ese abonado lo tiene (lista configurable
// de abonados con 15% y casilla por servicio). Los peajes no se
// descuentan. Total = importe − descuento + peajes.
// Excel mensual (.xlsx): resumen por abonado + detalle del mes.
const eur=(n:number)=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(Number(n)||0);
const parseMoney=(v:any)=>{const s=String(v??'').trim();const n=Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):s);return Number.isFinite(n)?n:NaN};
const madridToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
const round2=(n:number)=>Math.round(n*100)/100;

export default function Accounting({entries,discounts,subscribers,lang,busy,act}:{entries:Item[];discounts:Item[];subscribers:Item[];lang:string;busy:boolean;act:(a:Item,close?:boolean)=>Promise<boolean>}){
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const [month,setMonth]=useState(madridToday().slice(0,7));
  const [form,setForm]=useState<Item|null>(null);
  const [confirmDelete,setConfirmDelete]=useState<string|null>(null);
  const [discountNumber,setDiscountNumber]=useState('');
  const [exporting,setExporting]=useState(false);
  const norm=(v:any)=>String(v??'').trim().toLowerCase();
  const hasDiscount=(num:any)=>discounts.some(d=>norm(d.subscriberNumber)===norm(num)&&norm(num)!=='');
  const monthEntries=useMemo(()=>entries.filter(e=>String(e.date||'').startsWith(month)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.created||'').localeCompare(String(a.created||''))),[entries,month]);
  const totals=useMemo(()=>monthEntries.reduce((acc,e)=>({count:acc.count+1,amount:round2(acc.amount+(Number(e.amount)||0)),tolls:round2(acc.tolls+(Number(e.tolls)||0)),discount:round2(acc.discount+(Number(e.discountAmount)||0)),total:round2(acc.total+(Number(e.total)||0))}),{count:0,amount:0,tolls:0,discount:0,total:0}),[monthEntries]);
  const bySubscriber=useMemo(()=>{
    const map=new Map<string,Item>();
    for(const e of monthEntries){
      const key=norm(e.subscriberNumber);
      const row=map.get(key)||{subscriberNumber:e.subscriberNumber,subscriberName:e.subscriberName||'',count:0,amount:0,tolls:0,discount:0,total:0};
      if(!row.subscriberName&&e.subscriberName)row.subscriberName=e.subscriberName;
      row.count+=1;row.amount=round2(row.amount+(Number(e.amount)||0));row.tolls=round2(row.tolls+(Number(e.tolls)||0));row.discount=round2(row.discount+(Number(e.discountAmount)||0));row.total=round2(row.total+(Number(e.total)||0));
      map.set(key,row);
    }
    return [...map.values()].sort((a,b)=>String(a.subscriberNumber).localeCompare(String(b.subscriberNumber),'es',{numeric:true}));
  },[monthEntries]);
  const monthLabel=useMemo(()=>{const d=new Date(month+'-15T12:00:00Z');return Number.isNaN(d.getTime())?month:new Intl.DateTimeFormat(lang==='ca'?'ca-ES':'es-ES',{month:'long',year:'numeric',timeZone:'Europe/Madrid'}).format(d)},[month,lang]);
  const openNew=()=>setForm({date:madridToday(),subscriberNumber:'',subscriberName:'',amount:'',tolls:'',discount:false,note:''});
  const field=(k:string,v:any)=>setForm(f=>{
    if(!f)return f;
    const next={...f,[k]:v};
    if(k==='subscriberNumber'){
      const known=subscribers.find(s=>norm(s.number)===norm(v));
      next.subscriberName=known?.name||next.subscriberName||'';
      next.discount=hasDiscount(v);
    }
    return next;
  });
  const preview=useMemo(()=>{
    if(!form)return null;
    const amount=parseMoney(form.amount),tolls=parseMoney(form.tolls||0);
    if(!Number.isFinite(amount)||!Number.isFinite(tolls))return null;
    const discountAmount=form.discount?round2(amount*0.15):0;
    return {amount,tolls,discountAmount,total:round2(amount-discountAmount+tolls)};
  },[form]);
  const save=async(e:any)=>{
    e.preventDefault();if(!form||!preview)return;
    const ok=await act({type:'accounting.save',id:form.id||undefined,date:form.date,subscriberNumber:String(form.subscriberNumber||'').trim(),subscriberName:String(form.subscriberName||'').trim(),amount:preview.amount,tolls:preview.tolls,discountPercent:form.discount?15:0,note:String(form.note||'').trim()},false);
    if(ok){setForm(null);if(String(form.date||'').startsWith(month)===false)setMonth(String(form.date).slice(0,7))}
  };
  const remove=async(id:string)=>{const ok=await act({type:'accounting.delete',id},false);if(ok)setConfirmDelete(null)};
  const addDiscount=async(e:any)=>{e.preventDefault();const num=discountNumber.trim();if(!num)return;const ok=await act({type:'accounting.discount.save',subscriberNumber:num},false);if(ok)setDiscountNumber('')};
  const exportExcel=async()=>{
    setExporting(true);
    try{
      const ExcelJS=await import('exceljs');
      const book=new ExcelJS.Workbook();
      const styleHeader=(sheet:any)=>{sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF7B2FF7'}};sheet.views=[{state:'frozen',ySplit:1}]};
      const moneyFmt='#,##0.00 €';
      const summary=book.addWorksheet(t('Resumen por abonado','Resum per abonat'));
      summary.columns=[
        {header:t('Nº abonado','Núm. abonat'),key:'subscriberNumber',width:14},
        {header:t('Abonado','Abonat'),key:'subscriberName',width:30},
        {header:t('Servicios','Serveis'),key:'count',width:12},
        {header:t('Importe servicios','Import serveis'),key:'amount',width:18},
        {header:t('Peajes','Peatges'),key:'tolls',width:14},
        {header:t('Descuento 15%','Descompte 15%'),key:'discount',width:16},
        {header:'Total',key:'total',width:16},
      ];
      bySubscriber.forEach(r=>summary.addRow(r));
      const totalRow=summary.addRow({subscriberNumber:'',subscriberName:t('TOTAL DEL MES','TOTAL DEL MES'),count:totals.count,amount:totals.amount,tolls:totals.tolls,discount:totals.discount,total:totals.total});
      totalRow.font={bold:true};
      summary.eachRow((row:any,i:number)=>{if(i>1)[4,5,6,7].forEach(c=>{row.getCell(c).numFmt=moneyFmt})});
      styleHeader(summary);
      const detail=book.addWorksheet(t('Detalle','Detall'));
      detail.columns=[
        {header:t('Fecha','Data'),key:'date',width:13},
        {header:t('Nº abonado','Núm. abonat'),key:'subscriberNumber',width:14},
        {header:t('Abonado','Abonat'),key:'subscriberName',width:30},
        {header:t('Importe servicio','Import servei'),key:'amount',width:17},
        {header:t('Peajes','Peatges'),key:'tolls',width:13},
        {header:t('Descuento %','Descompte %'),key:'discountPercent',width:14},
        {header:t('Descuento €','Descompte €'),key:'discountAmount',width:15},
        {header:'Total',key:'total',width:15},
        {header:t('Nota','Nota'),key:'note',width:32},
      ];
      [...monthEntries].sort((a,b)=>String(a.date).localeCompare(String(b.date))).forEach(e=>detail.addRow({date:e.date,subscriberNumber:e.subscriberNumber,subscriberName:e.subscriberName||'',amount:Number(e.amount)||0,tolls:Number(e.tolls)||0,discountPercent:Number(e.discountPercent)||0,discountAmount:Number(e.discountAmount)||0,total:Number(e.total)||0,note:e.note||''}));
      const detailTotal=detail.addRow({date:'',subscriberNumber:'',subscriberName:t('TOTAL DEL MES','TOTAL DEL MES'),amount:totals.amount,tolls:totals.tolls,discountPercent:'',discountAmount:totals.discount,total:totals.total,note:''});
      detailTotal.font={bold:true};
      detail.eachRow((row:any,i:number)=>{if(i>1)[4,5,7,8].forEach(c=>{row.getCell(c).numFmt=moneyFmt})});
      styleHeader(detail);
      const buffer=await book.xlsx.writeBuffer();
      const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const a=document.createElement('a');a.href=url;a.download='Taximes_contabilidad_'+month+'.xlsx';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }finally{setExporting(false)}
  };
  return <section>
    <div className="toolbar accounting-toolbar">
      <label className="accounting-month">{t('Mes','Mes')}<input type="month" value={month} onChange={e=>setMonth(e.target.value||madridToday().slice(0,7))}/></label>
      <button type="button" className="primary" disabled={busy} onClick={openNew}><Plus size={18}/>{t('Nuevo servicio','Nou servei')}</button>
      <button type="button" className="secondary" disabled={busy||exporting||!monthEntries.length} onClick={exportExcel}><Download size={18}/>{exporting?t('Generando Excel…','Generant Excel…'):t('Descargar Excel del mes','Descarrega l’Excel del mes')}</button>
    </div>
    <div className="accounting-summary">
      <div className="panel padded"><small>{t('Servicios','Serveis')} · {monthLabel}</small><strong>{totals.count}</strong></div>
      <div className="panel padded"><small>{t('Importe servicios','Import serveis')}</small><strong>{eur(totals.amount)}</strong></div>
      <div className="panel padded"><small>{t('Peajes','Peatges')}</small><strong>{eur(totals.tolls)}</strong></div>
      <div className="panel padded"><small>{t('Descuento 15%','Descompte 15%')}</small><strong>−{eur(totals.discount)}</strong></div>
      <div className="panel padded accounting-total"><small>{t('Total del mes','Total del mes')}</small><strong>{eur(totals.total)}</strong></div>
    </div>
    <section className="panel padded accounting-discounts">
      <h2><Percent size={20}/> {t('Abonados con descuento del 15%','Abonats amb descompte del 15%')}</h2>
      <p>{t('Cuando me digas qué abonados tienen el 15%, se apuntan aquí y al meter un servicio de ese abonado el descuento se marcará solo. También puedes marcarlo a mano en cada servicio. El descuento se aplica sobre el importe del servicio; los peajes se suman enteros.','Quan em diguis quins abonats tenen el 15%, s’apunten aquí i en ficar un servei d’aquest abonat el descompte es marcarà sol. També el pots marcar a mà a cada servei. El descompte s’aplica sobre l’import del servei; els peatges se sumen sencers.')}</p>
      {!!discounts.length&&<div className="accounting-chips">{discounts.map(d=><span key={d.id} className="accounting-chip">{d.subscriberNumber}{d.subscriberName?' · '+d.subscriberName:''}<button type="button" aria-label={t('Quitar descuento a ','Treure el descompte a ')+d.subscriberNumber} disabled={busy} onClick={()=>act({type:'accounting.discount.delete',id:d.id},false)}><X size={15}/></button></span>)}</div>}
      <form className="accounting-discount-form" onSubmit={addDiscount}>
        <label>{t('Nº de abonado con 15%','Núm. d’abonat amb 15%')}<input value={discountNumber} onChange={e=>setDiscountNumber(e.target.value)} placeholder={t('Ej. 1000','Ex. 1000')} list="accounting-subscribers"/></label>
        <button type="submit" className="secondary" disabled={busy||!discountNumber.trim()}><Plus size={17}/>{t('Añadir','Afegeix')}</button>
      </form>
    </section>
    <datalist id="accounting-subscribers">{subscribers.map(s=><option key={s.id} value={s.number}>{s.name}</option>)}</datalist>
    {!monthEntries.length?<div className="panel empty"><Calculator size={42}/><p>{t('Todavía no hay servicios en ','Encara no hi ha serveis a ')+monthLabel+'. '+t('Toca «Nuevo servicio» y mete número de abonado, importe y peajes.','Toca «Nou servei» i fica número d’abonat, import i peatges.')}</p><button type="button" className="primary" disabled={busy} onClick={openNew}><Plus size={18}/>{t('Añadir el primer servicio','Afegeix el primer servei')}</button></div>
    :<>
      <section className="panel padded accounting-by-subscriber">
        <h2>{t('Totales por abonado','Totals per abonat')} · {monthLabel}</h2>
        <div className="accounting-table-wrap"><table className="accounting-table">
          <thead><tr><th>{t('Abonado','Abonat')}</th><th>{t('Servicios','Serveis')}</th><th>{t('Importe','Import')}</th><th>{t('Peajes','Peatges')}</th><th>{t('Descuento','Descompte')}</th><th>Total</th></tr></thead>
          <tbody>{bySubscriber.map(r=><tr key={r.subscriberNumber}><td><strong>{r.subscriberNumber}</strong>{r.subscriberName?' · '+r.subscriberName:''}</td><td>{r.count}</td><td>{eur(r.amount)}</td><td>{eur(r.tolls)}</td><td>−{eur(r.discount)}</td><td><strong>{eur(r.total)}</strong></td></tr>)}</tbody>
          <tfoot><tr><td>{t('Total del mes','Total del mes')}</td><td>{totals.count}</td><td>{eur(totals.amount)}</td><td>{eur(totals.tolls)}</td><td>−{eur(totals.discount)}</td><td>{eur(totals.total)}</td></tr></tfoot>
        </table></div>
      </section>
      <div className="accounting-list">{monthEntries.map(e=><article key={e.id} className="panel accounting-entry">
        <div className="accounting-entry-main">
          <strong>{t('Abonado','Abonat')} {e.subscriberNumber}{e.subscriberName?' · '+e.subscriberName:''}</strong>
          <small>{e.date}{e.note?' · '+e.note:''}</small>
          <span>{t('Importe','Import')} {eur(e.amount)} · {t('Peajes','Peatges')} {eur(e.tolls)}{Number(e.discountPercent)?' · −15% ('+eur(e.discountAmount)+')':''}</span>
        </div>
        <strong className="accounting-entry-total">{eur(e.total)}</strong>
        <div className="button-row">
          <button type="button" className="secondary" disabled={busy} onClick={()=>setForm({id:e.id,date:e.date,subscriberNumber:e.subscriberNumber,subscriberName:e.subscriberName||'',amount:String(e.amount).replace('.',','),tolls:String(e.tolls).replace('.',','),discount:Number(e.discountPercent)===15,note:e.note||''})}><Pencil size={16}/>{t('Modificar','Modifica')}</button>
          {confirmDelete!==e.id?<button type="button" className="secondary danger" disabled={busy} onClick={()=>setConfirmDelete(e.id)}><Trash2 size={16}/>{t('Eliminar','Elimina')}</button>
          :<button type="button" className="primary danger-solid" disabled={busy} onClick={()=>remove(e.id)}>{t('Confirmar eliminación','Confirma l’eliminació')}</button>}
        </div>
      </article>)}</div>
    </>}
    {form&&<div className="subscriber-overlay" role="dialog" aria-modal="true" aria-label={form.id?t('Modificar servicio','Modifica el servei'):t('Nuevo servicio','Nou servei')}>
      <form className="subscriber-sheet" onSubmit={save}>
        <button type="button" className="subscriber-close" aria-label={t('Cerrar','Tanca')} onClick={()=>setForm(null)}><X size={22}/></button>
        <h2>{form.id?t('Modificar servicio','Modifica el servei'):t('Nuevo servicio','Nou servei')}</h2>
        <label>{t('Fecha del servicio','Data del servei')}<input required type="date" value={form.date||''} onChange={e=>field('date',e.target.value)}/></label>
        <label>{t('Número de abonado','Número d’abonat')}<input required maxLength={40} value={form.subscriberNumber||''} onChange={e=>field('subscriberNumber',e.target.value)} placeholder={t('Ej. 1000','Ex. 1000')} list="accounting-subscribers"/></label>
        {!!form.subscriberName&&<p className="accounting-known">{form.subscriberName}</p>}
        <div className="form-columns">
          <label>{t('Importe del servicio (€)','Import del servei (€)')}<input required inputMode="decimal" value={form.amount||''} onChange={e=>field('amount',e.target.value)} placeholder="0,00"/></label>
          <label>{t('Peajes (€)','Peatges (€)')}<input inputMode="decimal" value={form.tolls||''} onChange={e=>field('tolls',e.target.value)} placeholder="0,00"/></label>
        </div>
        <label className="check-label"><input type="checkbox" checked={!!form.discount} onChange={e=>field('discount',e.target.checked)}/>{t('Descuento del 15% para este abonado','Descompte del 15% per a aquest abonat')}{hasDiscount(form.subscriberNumber)?' ('+t('configurado','configurat')+')':''}</label>
        <label>{t('Nota (opcional)','Nota (opcional)')}<input maxLength={300} value={form.note||''} onChange={e=>field('note',e.target.value)}/></label>
        {preview&&<div className="accounting-preview">
          <span>{t('Importe','Import')} {eur(preview.amount)}</span>
          {form.discount&&<span>−15% {eur(preview.discountAmount)}</span>}
          <span>+ {t('Peajes','Peatges')} {eur(preview.tolls)}</span>
          <strong>Total {eur(preview.total)}</strong>
        </div>}
        <div className="button-row">
          <button type="button" className="secondary" disabled={busy} onClick={()=>setForm(null)}>{t('Cancelar','Cancel·la')}</button>
          <button type="submit" className="primary" disabled={busy||!preview}>{t('Guardar servicio','Desa el servei')}</button>
        </div>
      </form>
    </div>}
  </section>;
}
