"use client";
import {useMemo,useState} from 'react';
import {BadgeCheck,ChevronRight,ClipboardList,Pencil,Plus,Search,Trash2,X} from 'lucide-react';
import type {Item} from '@/lib/model';

// Apartado «Abonados» (2026-12-29): administración introduce a mano número,
// nombre y «Operativo» (peculiaridades, requisitos y cómo se opera).
// Alta/edición/baja solo superadministrador y administradores (validado en
// servidor); consulta para administración y delegados/asesores de flota.
export default function Subscribers({items,admin,lang,busy,act}:{items:Item[];admin:boolean;lang:string;busy:boolean;act:(a:Item,close?:boolean)=>Promise<boolean>}){
  const t=(es:string,ca:string)=>lang==='ca'?ca:es;
  const [query,setQuery]=useState('');
  const [detailId,setDetailId]=useState<string|null>(null);
  const [form,setForm]=useState<Item|null>(null);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const norm=(v:any)=>String(v??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const list=useMemo(()=>[...items].sort((a,b)=>String(a.number).localeCompare(String(b.number),'es',{numeric:true})),[items]);
  const q=norm(query.trim());
  const shown=q?list.filter(x=>norm(x.number).includes(q)||norm(x.name).includes(q)||norm(x.operative).includes(q)):list;
  const detail=detailId?items.find(x=>x.id===detailId)||null:null;
  const field=(k:string,v:string)=>setForm(f=>({...f,[k]:v}));
  const save=async(e:any)=>{e.preventDefault();if(!form)return;const ok=await act({type:'subscriber.save',id:form.id||undefined,number:String(form.number||'').trim(),name:String(form.name||'').trim(),operative:String(form.operative||'').trim()},false);if(ok){setForm(null);setDetailId(null)}};
  const remove=async()=>{if(!detail)return;const ok=await act({type:'subscriber.delete',id:detail.id},false);if(ok){setConfirmDelete(false);setDetailId(null)}};
  return <section>
    <div className="toolbar">
      <div className="search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Buscar por número o nombre de abonado…','Cerca per número o nom d’abonat…')} aria-label={t('Buscar abonado','Cerca abonat')}/></div>
      {admin&&<button type="button" className="primary" disabled={busy} onClick={()=>setForm({number:'',name:'',operative:''})}><Plus size={18}/>{t('Nuevo abonado','Nou abonat')}</button>}
    </div>
    <p className="subscribers-note"><ClipboardList size={17}/>{admin?t('Administración introduce y modifica los abonados. Delegados, asesores de flota y centrales pueden consultar el operativo.','Administració introdueix i modifica els abonats. Delegats, assessors de flota i centrals poden consultar l’operatiu.'):t('Consulta el operativo de cada abonado antes de atender el servicio.','Consulta l’operatiu de cada abonat abans d’atendre el servei.')}</p>
    {!shown.length?<div className="panel empty"><BadgeCheck size={42}/><p>{items.length?t('Ningún abonado coincide con la búsqueda.','Cap abonat coincideix amb la cerca.'):t('Todavía no hay abonados. Cuando administración los introduzca, aparecerán aquí con su operativo.','Encara no hi ha abonats. Quan administració els introdueixi, apareixeran aquí amb el seu operatiu.')}</p>{admin&&!items.length&&<button type="button" className="primary" disabled={busy} onClick={()=>setForm({number:'',name:'',operative:''})}><Plus size={18}/>{t('Añadir el primer abonado','Afegeix el primer abonat')}</button>}</div>
    :<div className="subscriber-grid">{shown.map(x=><button key={x.id} type="button" className="subscriber-card" onClick={()=>{setDetailId(x.id);setConfirmDelete(false)}}>
      <span className="subscriber-card-top"><span className="subscriber-icon"><BadgeCheck size={30}/></span><span className="subscriber-number"><small>{t('Abonado','Abonat')}</small><strong>{x.number}</strong></span><ChevronRight size={22}/></span>
      <strong className="subscriber-name">{x.name}</strong>
      <span className="subscriber-operative-preview">{x.operative}</span>
    </button>)}</div>}
    {detail&&<div className="subscriber-overlay" role="dialog" aria-modal="true" aria-label={t('Ficha de abonado','Fitxa d’abonat')}>
      <div className="subscriber-sheet">
        <button type="button" className="subscriber-close" aria-label={t('Cerrar','Tanca')} onClick={()=>setDetailId(null)}><X size={22}/></button>
        <span className="subscriber-icon big"><BadgeCheck size={38}/></span>
        <p className="eyebrow">{t('Abonado','Abonat')} {detail.number}</p>
        <h2>{detail.name}</h2>
        <h3>{t('Operativo','Operatiu')}</h3>
        <p className="subscriber-operative">{detail.operative}</p>
        {detail.updatedByName&&<small>{t('Última modificación','Última modificació')}: {detail.updatedByName}</small>}
        {admin&&<div className="button-row">
          <button type="button" className="primary" disabled={busy} onClick={()=>setForm({...detail})}><Pencil size={17}/>{t('Modificar','Modifica')}</button>
          {!confirmDelete?<button type="button" className="secondary danger" disabled={busy} onClick={()=>setConfirmDelete(true)}><Trash2 size={17}/>{t('Eliminar','Elimina')}</button>
          :<button type="button" className="primary danger-solid" disabled={busy} onClick={remove}>{t('Confirmar eliminación','Confirma l’eliminació')}</button>}
        </div>}
      </div>
    </div>}
    {form&&<div className="subscriber-overlay" role="dialog" aria-modal="true" aria-label={form.id?t('Modificar abonado','Modifica abonat'):t('Nuevo abonado','Nou abonat')}>
      <form className="subscriber-sheet" onSubmit={save}>
        <button type="button" className="subscriber-close" aria-label={t('Cerrar','Tanca')} onClick={()=>setForm(null)}><X size={22}/></button>
        <h2>{form.id?t('Modificar abonado','Modifica abonat'):t('Nuevo abonado','Nou abonado')}</h2>
        <label>{t('Número de abonado','Número d’abonat')}<input required maxLength={40} value={form.number||''} onChange={e=>field('number',e.target.value)} placeholder={t('Ej. 1234','Ex. 1234')}/></label>
        <label>{t('Nombre de abonado','Nom d’abonat')}<input required maxLength={160} value={form.name||''} onChange={e=>field('name',e.target.value)}/></label>
        <label>{t('Operativo: peculiaridades, requisitos y cómo se opera','Operatiu: peculiaritats, requisits i com s’opera')}<textarea required rows={9} maxLength={10000} value={form.operative||''} onChange={e=>field('operative',e.target.value)} placeholder={t('Escribe aquí qué peculiaridades o requisitos tiene este abonado y cómo se opera con él…','Escriu aquí quines peculiaritats o requisits té aquest abonat i com s’opera amb ell…')}/></label>
        <div className="button-row">
          <button type="button" className="secondary" disabled={busy} onClick={()=>setForm(null)}>{t('Cancelar','Cancel·la')}</button>
          <button type="submit" className="primary" disabled={busy}>{t('Guardar abonado','Desa l’abonat')}</button>
        </div>
      </form>
    </div>}
  </section>;
}
