"use client";

import {AlertCircle, Check, Moon, Sun} from 'lucide-react';
import {madridMinute} from '@/lib/advisers';
import type {Item, State} from '@/lib/model';
import {hasQuickShift, hasShiftToday, quickShiftRange, type QuickShiftKind} from '@/lib/quick-shift';

type Props = {
  state: State;
  user: Item;
  lang: string;
  busy: boolean;
  act: (action: Item) => Promise<boolean>;
  today?: string;
};

// Apunte diario rápido: turno de día 06:00–18:00 o de noche 18:00–06:00,
// reutilizando la acción shift.create existente (validaciones de servidor incluidas).
export default function QuickShift({state, user, lang, busy, act, today}: Props) {
  const t = (es: string, ca: string) => lang === 'ca' ? ca : es;
  if (user.status !== 'active' || !['root', 'admin', 'delegate'].includes(user.role)) return null;
  const day = today || madridMinute().slice(0, 10);
  const signedUp = hasShiftToday(state.shifts, user.id, day);
  const options: {kind: QuickShiftKind; icon: React.ReactNode; label: string}[] = [
    {kind: 'day', icon: <Sun size={20}/>, label: t('Turno de día 06:00–18:00', 'Torn de dia 06:00–18:00')},
    {kind: 'night', icon: <Moon size={20}/>, label: t('Turno de noche 18:00–06:00', 'Torn de nit 18:00–06:00')},
  ];
  return <section className={'quick-shift' + (signedUp ? '' : ' quick-shift-pending')} aria-label={t('Apunte diario de turno', 'Apunt diari de torn')}>
    {!signedUp && <p className="quick-shift-warning" role="alert"><AlertCircle size={20}/>{t('Todavía no te has apuntado al turno de hoy', 'Encara no t’has apuntat al torn d’avui')}</p>}
    <div className="quick-shift-buttons">
      {options.map(option => {
        const done = hasQuickShift(state.shifts, user.id, option.kind, day);
        const range = quickShiftRange(option.kind, day);
        return <button key={option.kind} className={done ? 'secondary' : 'primary'} disabled={busy || done}
          onClick={() => act({type: 'shift.create', userId: user.id, start: range.start, end: range.end})}>
          {done ? <Check size={20}/> : option.icon}
          {done ? t('Ya apuntado: ', 'Ja apuntat: ') + option.label : option.label}
        </button>;
      })}
    </div>
  </section>;
}
