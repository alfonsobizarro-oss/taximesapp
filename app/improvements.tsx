"use client";
// Componentes nuevos de interfaz: buscador único, foto/voz en incidencias,
// relevo de turno, avisos importantes y panel de cifras mensual.
// Se apoyan en los contratos del núcleo por nombre de acción
// ('handover.create') y en los helpers puros de lib/client-alerts.
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera, ChevronRight, ClipboardList, Download, Mic, Paperclip,
  Repeat2, Search, Square, TriangleAlert, CarTaxiFront, X,
} from 'lucide-react';
import type {Item} from '@/lib/model';
import {apiFetch} from '@/lib/supabase-client';
import PrivateFile from './private-file';
import {
  currentMonth, effectivePriority, escalatedIncidents, escalationLevel,
  latestHandovers, monthlyStats, repeatOffenders, searchAll,
} from '@/lib/client-alerts';

export type Lang = string;
const tr = (lang: Lang) => (es: string, ca: string) => (lang === 'ca' ? ca : es);

function fmtDateTime(lang: Lang, value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(lang === 'ca' ? 'ca-ES' : 'es-ES', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid',
  }).format(date);
}

/* ------------------------------------------------------------------ */
/* 6) Buscador único de Inicio                                        */
/* ------------------------------------------------------------------ */

export function GlobalSearch({lang, members, incidents, onMember, onIncident}: {
  lang: Lang;
  members: Item[];
  incidents: Item[];
  onMember: (member: Item) => void;
  onIncident: (incident: Item) => void;
}) {
  const t = tr(lang);
  const [query, setQuery] = useState('');
  const results = useMemo(
    () => searchAll(members, incidents, query),
    [members, incidents, query],
  );
  const searching = query.trim().length > 0;
  const memberOf = (id: string) => members.find((m) => m.id === id);
  const pick = (fn: () => void) => { setQuery(''); fn(); };

  return (
    <section className="global-search" aria-label={t('Buscador', 'Cercador')}>
      <label className="global-search-box">
        <Search size={24}/>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('Buscar flota, matrícula, conductor o incidencia…', 'Cerca flota, matrícula, conductor o incidència…')}
          aria-label={t('Buscar en flota e incidencias', 'Cerca a flota i incidències')}
          inputMode="search"
          autoComplete="off"
        />
        {searching && (
          <button type="button" className="global-search-clear" onClick={() => setQuery('')}
            aria-label={t('Limpiar búsqueda', 'Neteja la cerca')}>
            <X size={20}/>
          </button>
        )}
      </label>
      {searching && (
        <div className="global-search-results">
          {results.members.length > 0 && (
            <>
              <h3><CarTaxiFront size={17}/>{t('Flota', 'Flota')}</h3>
              {results.members.map((m) => (
                <button key={m.id} type="button" className="global-search-row"
                  onClick={() => pick(() => onMember(m))}>
                  <span className="global-search-fleet">{m.fleet}</span>
                  <span className="row-main">
                    <strong>{m.name}</strong>
                    <small>{[m.plate, m.model, m.license ? `${t('Licencia', 'Llicència')} ${m.license}` : '']
                      .filter(Boolean).join(' · ')}</small>
                  </span>
                  <ChevronRight size={18}/>
                </button>
              ))}
            </>
          )}
          {results.incidents.length > 0 && (
            <>
              <h3><ClipboardList size={17}/>{t('Incidencias', 'Incidències')}</h3>
              {results.incidents.map((i) => (
                <button key={i.id} type="button" className="global-search-row"
                  onClick={() => pick(() => onIncident(i))}>
                  <span className="global-search-fleet">{memberOf(i.memberId)?.fleet || '—'}</span>
                  <span className="row-main">
                    <strong>{i.title}</strong>
                    <small>{[i.category, i.driver, fmtDateTime(lang, i.created)].filter(Boolean).join(' · ')}</small>
                  </span>
                  <EscalationBadge incident={i} lang={lang}/>
                  <ChevronRight size={18}/>
                </button>
              ))}
            </>
          )}
          {!results.members.length && !results.incidents.length && (
            <p className="empty">{t(
              'Sin resultados. Prueba con el número de flota, la matrícula o parte del nombre.',
              'Sense resultats. Prova amb el número de flota, la matrícula o part del nom.',
            )}</p>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 4)5) Distintivo de escalado y avisos importantes                   */
/* ------------------------------------------------------------------ */

export function EscalationBadge({incident, lang}: {incident: Item; lang: Lang}) {
  const t = tr(lang);
  const level = escalationLevel(incident);
  if (!level) return null;
  const priority = effectivePriority(incident);
  const priorityLabel = incident.priority === 'urgent'
    ? ''
    : priority === 'urgent'
      ? ` · ${t('Urgente', 'Urgent')}`
      : ` · ${t('Prioridad alta', 'Prioritat alta')}`;
  return (
    <span className={`tag escalation-badge level-${level}`}
      title={t('Incidencia abierta sin resolver', 'Incidència oberta sense resoldre')}>
      <TriangleAlert size={13}/>{level === 2 ? '48 h+' : '24 h+'}{priorityLabel}
    </span>
  );
}

export function ImportantAlerts({lang, incidents, members, onIncident, onMember}: {
  lang: Lang;
  incidents: Item[];
  members: Item[];
  onIncident: (incident: Item) => void;
  onMember: (member: Item) => void;
}) {
  const t = tr(lang);
  const repeats = useMemo(() => repeatOffenders(incidents, members), [incidents, members]);
  const escalated = useMemo(() => escalatedIncidents(incidents), [incidents]);
  const memberOf = (id: string) => members.find((m) => m.id === id);
  if (!repeats.length && !escalated.length) return null;

  return (
    <section className="panel padded important-alerts">
      <div className="panel-heading">
        <h2><TriangleAlert size={20}/> {t('Avisos importantes', 'Avisos importants')}</h2>
        <span className="tag urgent">{repeats.length + escalated.length}</span>
      </div>
      {repeats.length > 0 && (
        <>
          <h3>{t('Reincidencias (3 o más en 30 días)', 'Reincidències (3 o més en 30 dies)')}</h3>
          {repeats.map(({member, count, latest}) => (
            <div key={member.id} className="important-alert-row">
              <button type="button" className="important-alert-main" onClick={() => onMember(member)}>
                <span className="global-search-fleet">{member.fleet}</span>
                <span className="row-main">
                  <strong>{member.name}</strong>
                  <small>{count} {t('incidencias en 30 días', 'incidències en 30 dies')} · {t('última', 'última')}: {latest.title}</small>
                </span>
              </button>
              <button type="button" className="secondary" onClick={() => onIncident(latest)}>
                {t('Ver última', 'Veure l’última')}
              </button>
            </div>
          ))}
        </>
      )}
      {escalated.length > 0 && (
        <>
          <h3>{t('Abiertas desde hace más de 24 horas', 'Obertes des de fa més de 24 hores')}</h3>
          {escalated.slice(0, 8).map((i) => (
            <button key={i.id} type="button" className="important-alert-row as-button"
              onClick={() => onIncident(i)}>
              <span className="global-search-fleet">{memberOf(i.memberId)?.fleet || '—'}</span>
              <span className="row-main">
                <strong>{i.title}</strong>
                <small>{[i.category, i.driver, fmtDateTime(lang, i.created)].filter(Boolean).join(' · ')}</small>
              </span>
              <EscalationBadge incident={i} lang={lang}/>
              <ChevronRight size={18}/>
            </button>
          ))}
          {escalated.length > 8 && (
            <p className="empty">{t(
              `Y ${escalated.length - 8} más en la lista de incidencias.`,
              `I ${escalated.length - 8} més a la llista d’incidències.`,
            )}</p>
          )}
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 2) Foto, nota de voz y vista previa de adjuntos                    */
/* ------------------------------------------------------------------ */

function fileKind(file: Item): 'image' | 'audio' | 'other' {
  const type = String(file.type || '');
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  const name = String(file.name || '').toLowerCase();
  if (/\.(jpe?g|png|webp|gif|heic|heif)$/.test(name)) return 'image';
  if (/\.(webm|m4a|mp3|ogg|wav|aac)$/.test(name)) return 'audio';
  return 'other';
}

function AttachmentPreview({file, lang, onRemove}: {
  file: Item;
  lang: Lang;
  onRemove?: () => void;
}) {
  const t = tr(lang);
  const kind = fileKind(file);
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (kind === 'other') return;
    let active = true;
    let objectUrl = '';
    apiFetch('/api/files/' + encodeURIComponent(file.id))
      .then(async (r) => { if (!r.ok) throw Error(); return r.blob(); })
      .then((blob) => { if (active) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); } })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file.id, kind]);

  if (kind === 'other' || error) {
    return (
      <div className="attachment-preview">
        <PrivateFile file={file}/>
        {onRemove && (
          <button type="button" className="attachment-remove" onClick={onRemove}
            aria-label={t('Quitar adjunto', 'Treu l’adjunt')}><X size={16}/></button>
        )}
      </div>
    );
  }
  return (
    <div className="attachment-preview">
      {url
        ? (kind === 'image'
          ? <a href={url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={file.name || t('Foto adjunta', 'Foto adjunta')} className="attachment-photo"/>
            </a>
          : <audio controls src={url} className="attachment-audio"/>)
        : <span className="attachment-loading">{t('Cargando adjunto…', 'Carregant l’adjunt…')}</span>}
      <span className="attachment-name">{file.name}</span>
      {onRemove && (
        <button type="button" className="attachment-remove" onClick={onRemove}
          aria-label={t('Quitar adjunto', 'Treu l’adjunt')}><X size={16}/></button>
      )}
    </div>
  );
}

export function AttachmentList({files, lang}: {files?: Item[]; lang: Lang}) {
  if (!files?.length) return null;
  return (
    <div className="attachment-list">
      {files.map((f) => <AttachmentPreview key={f.id} file={f} lang={lang}/>)}
    </div>
  );
}

export function AttachmentPicker({lang, attachments, busy, recording, recordError, onUpload, onRecord, onRemove}: {
  lang: Lang;
  attachments: Item[];
  busy: boolean;
  recording: boolean;
  recordError?: string;
  onUpload: (file: File) => void;
  onRecord: () => void;
  onRemove: (id: string) => void;
}) {
  const t = tr(lang);
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pick = (file?: File | null) => { if (file) onUpload(file); };

  return (
    <div className="attachment-box attachment-picker">
      <div className="attachment-actions">
        <button type="button" className="attachment-action" disabled={busy}
          onClick={() => photoRef.current?.click()}>
          <Camera size={22}/>{t('Añadir foto', 'Afegeix una foto')}
        </button>
        <button type="button" className={`attachment-action${recording ? ' recording' : ''}`}
          onClick={onRecord} aria-pressed={recording}>
          {recording ? <Square size={22}/> : <Mic size={22}/>}
          {recording ? t('Detener nota de voz', 'Atura la nota de veu') : t('Nota de voz', 'Nota de veu')}
        </button>
        <button type="button" className="attachment-action secondary-action" disabled={busy}
          onClick={() => fileRef.current?.click()}>
          <Paperclip size={20}/>{t('Adjuntar archivo', 'Adjunta un fitxer')}
        </button>
      </div>
      {/* capture="environment" abre la cámara trasera en el móvil */}
      <input ref={photoRef} type="file" hidden accept="image/*" capture="environment"
        aria-label={t('Añadir foto', 'Afegeix una foto')}
        onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }}/>
      <input ref={fileRef} type="file" hidden accept="image/*,.pdf,.docx,.xlsx,.txt,audio/*"
        aria-label={t('Adjuntar archivo', 'Adjunta un fitxer')}
        onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }}/>
      {recording && <p className="recording-note">{t('Grabando… toca «Detener» para adjuntar la nota.', 'Gravant… toca «Atura» per adjuntar la nota.')}</p>}
      {recordError && <p className="error">{recordError}</p>}
      <small>{t('Máximo 10 MB por archivo. La foto y la nota de voz quedan en la incidencia.', 'Màxim 10 MB per fitxer. La foto i la nota de veu queden a la incidència.')}</small>
      {attachments.map((f) => (
        <AttachmentPreview key={f.id} file={f} lang={lang} onRemove={() => onRemove(f.id)}/>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3) Relevo de turno                                                 */
/* ------------------------------------------------------------------ */

export function HandoverCard({lang, handovers, busy, onCreate}: {
  lang: Lang;
  handovers: Item[];
  busy: boolean;
  onCreate: (text: string) => Promise<boolean>;
}) {
  const t = tr(lang);
  const [text, setText] = useState('');
  const latest = latestHandovers(handovers, 5);
  const authorOf = (h: Item) => h.authorName || h.author || h.name || t('Equipo', 'Equip');

  return (
    <section className="panel padded handover-card">
      <div className="panel-heading">
        <h2><Repeat2 size={20}/> {t('Relevo de turno', 'Relleu de torn')}</h2>
      </div>
      {latest.length > 0 ? (
        <ol className="handover-list">
          {latest.map((h, index) => (
            <li key={h.id || index} className={index === 0 ? 'handover-latest' : ''}>
              {index === 0 && <span className="tag blue">{t('Último relevo', 'Últim relleu')}</span>}
              <p>{h.text}</p>
              <small>{authorOf(h)} · {fmtDateTime(lang, h.created || h.at)}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">{t(
          'Todavía no hay relevos. Deja aquí lo que el siguiente turno debe saber.',
          'Encara no hi ha relleus. Deixa aquí el que el torn següent ha de saber.',
        )}</p>
      )}
      <form className="handover-form" onSubmit={async (e) => {
        e.preventDefault();
        const value = text.trim();
        if (!value) return;
        if (await onCreate(value)) setText('');
      }}>
        <label>
          {t('Dejar un relevo', 'Deixa un relleu')}
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={t('Qué queda pendiente, qué hay que vigilar…', 'Què queda pendent, què cal vigilar…')}/>
        </label>
        <button type="submit" className="primary handover-submit" disabled={busy || !text.trim()}>
          {t('Guardar relevo', 'Desa el relleu')}
        </button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 7) Panel de cifras mensual (Administración)                        */
/* ------------------------------------------------------------------ */

export function MonthlyStatsPanel({lang, incidents, members}: {
  lang: Lang;
  incidents: Item[];
  members: Item[];
}) {
  const t = tr(lang);
  const [month, setMonth] = useState(currentMonth());
  const stats = useMemo(() => monthlyStats(incidents, members, month), [incidents, members, month]);
  const memberOf = (id: string) => members.find((m) => m.id === id);
  const monthLabel = useMemo(() => {
    const date = new Date(`${month}-15T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? month : new Intl.DateTimeFormat(
      lang === 'ca' ? 'ca-ES' : 'es-ES', {month: 'long', year: 'numeric', timeZone: 'Europe/Madrid'},
    ).format(date);
  }, [month, lang]);

  async function exportExcel() {
    const ExcelJS = await import('exceljs');
    const book = new ExcelJS.Workbook();
    const styleHeader = (sheet: import('exceljs').Worksheet) => {
      sheet.getRow(1).font = {bold: true, color: {argb: 'FFFFFFFF'}};
      sheet.getRow(1).fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1163E8'}};
    };
    const summary = book.addWorksheet(t('Resumen', 'Resum'));
    summary.columns = [{header: t('Concepto', 'Concepte'), key: 'label', width: 34}, {header: t('Total', 'Total'), key: 'count', width: 12}];
    [
      [t('Mes', 'Mes'), month], [t('Incidencias del mes', 'Incidències del mes'), stats.total],
      [t('Abiertas', 'Obertes'), stats.open], [t('Resueltas', 'Resoltes'), stats.resolved],
      [t('Urgentes', 'Urgents'), stats.urgent], [t('Anuladas', 'Anul·lades'), stats.annulled],
      [t('Descartadas', 'Descartades'), stats.discarded],
    ].forEach(([label, count]) => summary.addRow({label, count}));
    styleHeader(summary);

    const addRows = (title: string, firstHeader: string, rows: typeof stats.byCategory) => {
      const sheet = book.addWorksheet(title.slice(0, 31));
      sheet.columns = [
        {header: firstHeader, key: 'label', width: 38}, {header: 'Total', key: 'count', width: 10},
        {header: t('Abiertas', 'Obertes'), key: 'open', width: 10},
        {header: t('Resueltas', 'Resoltes'), key: 'resolved', width: 11},
        {header: t('Urgentes', 'Urgents'), key: 'urgent', width: 10},
      ];
      rows.forEach((r) => sheet.addRow(r));
      styleHeader(sheet);
    };
    addRows(t('Por categoría', 'Per categoria'), t('Categoría', 'Categoria'), stats.byCategory);
    addRows(t('Por delegado', 'Per delegat'), t('Delegado', 'Delegat'), stats.byDelegate);
    addRows(t('Por asociado', 'Per associat'), t('Asociado', 'Associat'), stats.byMember);

    const detail = book.addWorksheet(t('Incidencias', 'Incidències'));
    detail.columns = [
      {header: t('Flota', 'Flota'), key: 'fleet', width: 12},
      {header: t('Conductor', 'Conductor'), key: 'driver', width: 25},
      {header: t('Incidencia', 'Incidència'), key: 'title', width: 40},
      {header: t('Categoría', 'Categoria'), key: 'category', width: 25},
      {header: t('Estado', 'Estat'), key: 'status', width: 16},
      {header: t('Prioridad', 'Prioritat'), key: 'priority', width: 14},
      {header: t('Delegado', 'Delegat'), key: 'authorName', width: 22},
      {header: t('Fecha', 'Data'), key: 'created', width: 25},
    ];
    stats.incidents.forEach((i) => detail.addRow({...i, fleet: memberOf(i.memberId)?.fleet}));
    styleHeader(detail);

    const buffer = await book.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Taximes_cifras_${month}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportPdf() {
    document.body.classList.add('printing-stats');
    const cleanup = () => document.body.classList.remove('printing-stats');
    window.addEventListener('afterprint', cleanup, {once: true});
    window.print();
    setTimeout(cleanup, 1000);
  }

  const table = (title: string, rows: typeof stats.byCategory, limit?: number) => (
    <div className="monthly-table-wrap">
      <h3>{title}</h3>
      {rows.length ? (
        <table className="monthly-table">
          <thead><tr>
            <th>{t('Nombre', 'Nom')}</th><th>Total</th>
            <th>{t('Abiertas', 'Obertes')}</th><th>{t('Resueltas', 'Resoltes')}</th>
          </tr></thead>
          <tbody>
            {rows.slice(0, limit).map((r) => (
              <tr key={r.key}><td>{r.label}</td><td>{r.count}</td><td>{r.open}</td><td>{r.resolved}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="empty">{t('Sin datos este mes.', 'Sense dades aquest mes.')}</p>}
    </div>
  );

  return (
    <section className="panel padded monthly-stats">
      <div className="panel-heading monthly-stats-head">
        <h2>{t('Cifras del mes', 'Xifres del mes')}</h2>
        <div className="monthly-stats-actions no-print">
          <label className="monthly-month">
            {t('Mes', 'Mes')}
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)}/>
          </label>
          <button type="button" className="secondary" onClick={exportExcel}>
            <Download size={16}/>Excel
          </button>
          <button type="button" className="secondary" onClick={exportPdf}>PDF</button>
        </div>
      </div>
      <p className="monthly-month-label">{monthLabel}</p>
      <div className="monthly-totals">
        {([
          [t('Total', 'Total'), stats.total],
          [t('Abiertas', 'Obertes'), stats.open],
          [t('Resueltas', 'Resoltes'), stats.resolved],
          [t('Urgentes', 'Urgents'), stats.urgent],
          [t('Anuladas', 'Anul·lades'), stats.annulled],
        ] as [string, number][]).map(([label, value]) => (
          <div key={label} className="monthly-total"><strong>{value}</strong><span>{label}</span></div>
        ))}
      </div>
      <div className="monthly-tables">
        {table(t('Por categoría', 'Per categoria'), stats.byCategory)}
        {table(t('Por delegado', 'Per delegat'), stats.byDelegate)}
        {table(t('Asociados con más incidencias', 'Associats amb més incidències'), stats.byMember, 10)}
      </div>
      <div className="print-only monthly-print">
        <h2>{t('Cifras del mes', 'Xifres del mes')} · {monthLabel}</h2>
        <p>{t('Total', 'Total')}: {stats.total} · {t('Abiertas', 'Obertes')}: {stats.open} ·{' '}
          {t('Resueltas', 'Resoltes')}: {stats.resolved} · {t('Urgentes', 'Urgents')}: {stats.urgent}</p>
        {stats.byCategory.map((r) => <p key={r.key}>{r.label}: {r.count}</p>)}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Incidencia en 10 segundos: escaneo + autocompletado flota/matrícula */
/* ------------------------------------------------------------------ */

const normalizePlate = (value: unknown) =>
  String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function QuickIncident({lang, members, onPick}: {
  lang: Lang;
  members: Item[];
  onPick: (member: Item) => void;
}) {
  const t = tr(lang);
  const [query, setQuery] = useState('');
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const active = useMemo(
    () => (members || []).filter((m) => m.status === 'active'),
    [members],
  );
  const needle = normalizePlate(query);
  const results = useMemo(() => {
    if (!needle) return [];
    return active.filter((m) =>
      normalizePlate(m.fleet) === needle
      || normalizePlate(m.plate).includes(needle)
      || normalizePlate(m.license) === needle
      || String(m.name || '').toLowerCase().includes(query.trim().toLowerCase()),
    ).slice(0, 6);
  }, [active, needle, query]);

  function stopScan() {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }
  useEffect(() => stopScan, []);

  function matchText(raw: string): boolean {
    const text = normalizePlate(raw);
    if (!text) return false;
    const member = active.find((m) =>
      (normalizePlate(m.plate) && text.includes(normalizePlate(m.plate)))
      || normalizePlate(m.fleet) === text
      || normalizePlate(m.license) === text);
    if (member) { stopScan(); onPick(member); return true; }
    const plate = text.match(/\d{4}[A-Z]{3}/)?.[0];
    if (plate) { setQuery(plate); setMessage(t(
      'Matrícula leída: elige el coche de la lista.',
      'Matrícula llegida: tria el cotxe de la llista.')); }
    return false;
  }

  async function scan() {
    setMessage('');
    const w = window as unknown as {
      BarcodeDetector?: new (options?: Item) => {detect: (source: CanvasImageSource) => Promise<{rawValue?: string}[]>};
      TextDetector?: new () => {detect: (source: CanvasImageSource) => Promise<{rawValue?: string}[]>};
    };
    if (!navigator.mediaDevices?.getUserMedia || (!w.BarcodeDetector && !w.TextDetector)) {
      setMessage(t(
        'Este móvil no permite leer matrícula/código desde la web. Teclea flota o matrícula y toca el coche.',
        'Aquest mòbil no permet llegir matrícula/codi des del web. Escriu flota o matrícula i toca el cotxe.'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment'}, audio: false,
      });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(async () => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        const detectors = [
          w.BarcodeDetector ? new w.BarcodeDetector() : null,
          w.TextDetector ? new w.TextDetector() : null,
        ].filter(Boolean) as {detect: (source: CanvasImageSource) => Promise<{rawValue?: string}[]>}[];
        timerRef.current = window.setInterval(async () => {
          if (!videoRef.current || video.readyState < 2) return;
          for (const detector of detectors) {
            try {
              const found = await detector.detect(video);
              for (const item of found) if (item.rawValue && matchText(item.rawValue)) return;
            } catch { /* siguiente intento */ }
          }
        }, 700);
        window.setTimeout(() => {
          if (streamRef.current) {
            stopScan();
            setMessage(t(
              'No se ha leído. Teclea flota o matrícula y toca el coche.',
              'No s’ha llegit. Escriu flota o matrícula i toca el cotxe.'));
          }
        }, 30000);
      });
    } catch {
      setMessage(t(
        'Sin permiso de cámara. Teclea flota o matrícula y toca el coche.',
        'Sense permís de càmera. Escriu flota o matrícula i toca el cotxe.'));
    }
  }

  return (
    <section className="panel padded quick-incident">
      <div className="panel-heading">
        <h2><Camera size={20}/> {t('Incidencia en 10 segundos', 'Incidència en 10 segons')}</h2>
      </div>
      <p>{t('Escanea la matrícula/código o teclea flota o matrícula. Al tocar el coche se abre la incidencia ya rellenada.',
        'Escaneja la matrícula/codi o escriu flota o matrícula. En tocar el cotxe s’obre la incidència ja emplenada.')}</p>
      <div className="quick-incident-row">
        <label className="search">
          <Search size={19}/>
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Flota o matrícula…', 'Flota o matrícula…')}
            autoComplete="off" inputMode="search"/>
        </label>
        {scanning
          ? <button type="button" className="secondary" onClick={stopScan}>
              <Square size={18}/>{t('Parar cámara', 'Atura la càmera')}</button>
          : <button type="button" className="primary" onClick={scan}>
              <Camera size={18}/>{t('Escanear', 'Escaneja')}</button>}
      </div>
      {scanning && <video ref={videoRef} className="quick-incident-video" playsInline muted/>}
      {!!results.length && (
        <div className="quick-incident-results">
          {results.map((m) => (
            <button key={m.id} type="button" className="global-search-row" onClick={() => onPick(m)}>
              <span className="global-search-fleet">{m.fleet}</span>
              <span className="row-main"><strong>{m.name}</strong>
                <small>{[m.plate, m.model].filter(Boolean).join(' · ')}</small></span>
              <ChevronRight size={18}/>
            </button>
          ))}
        </div>
      )}
      {needle && !results.length && (
        <p className="empty">{t('Ningún coche de alta con eso. Revisa flota/matrícula.',
          'Cap cotxe d’alta amb això. Revisa flota/matrícula.')}</p>
      )}
      {message && <p className="push-message" role="status">{message}</p>}
    </section>
  );
}
