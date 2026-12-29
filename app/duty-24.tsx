"use client";
import {isAdmin, type Item, type State} from '@/lib/model';

export default function Duty24({state, user, lang, busy, act}: {state: State; user: Item; lang: string; busy: boolean; act: (action: Item) => Promise<boolean>}) {
  const t = (es: string, ca: string) => lang === 'ca' ? ca : es;
  const delegates = state.users.filter(u => u.role === 'delegate' && u.status === 'active');
  if (!delegates.length) return null;
  const admin = isAdmin(user);
  return <section className="duty24" aria-label={t('Delegados de servicio 24 h', 'Delegats de servei 24 h')}>
    <h2>{t('🟢 Delegados de servicio · 24 h', '🟢 Delegats de servei · 24 h')}</h2>
    <p>{t('Disponibilidad manual, sin horario: cada delegado está de servicio salvo que se ponga fuera de servicio.', 'Disponibilitat manual, sense horari: cada delegat està de servei llevat que es posi fora de servei.')}</p>
    <ul>{delegates.map(d => {
      const presence = ['available','busy','off'].includes(d.presenceStatus) ? d.presenceStatus : (d.onDuty24h === false ? 'off' : 'available');
      const onDuty = presence !== 'off';
      const canToggle = admin || d.id === user.id;
      return <li key={d.id} className={onDuty ? 'on' : 'off'}>
        <span className="duty24-dot" aria-hidden="true">{presence === 'busy' ? '🟠' : onDuty ? '🟢' : '⚪'}</span>
        <span className="duty24-name"><strong>{[d.fleet, d.name].filter(Boolean).join(' · ')}{d.id === user.id ? t(' · Tú', ' · Tu') : ''}</strong>
        <small>{presence === 'busy' ? t('Ocupado', 'Ocupat') : onDuty ? t('Disponible · De servicio 24 h', 'Disponible · De servei 24 h') : t('Fuera de servicio', 'Fora de servei')}</small></span>
        {canToggle && <button type="button" className={onDuty ? 'secondary' : 'primary'} disabled={busy} aria-pressed={onDuty}
          onClick={() => act({type: 'delegate.availability', userId: d.id, onDuty: !onDuty})}>
          {onDuty ? t('Ponerme fuera de servicio', 'Posa’m fora de servei') : t('Ponerme de servicio', 'Posa’m de servei')}
        </button>}
      </li>;
    })}</ul>
  </section>;
}
