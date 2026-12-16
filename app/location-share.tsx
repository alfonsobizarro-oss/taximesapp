"use client";
import {useEffect, useRef, useState} from 'react';
import type {Item} from '@/lib/model';

export default function LocationShare({user, lang, busy, act}: {user: Item; lang: string; busy: boolean; act: (action: Item) => Promise<boolean>}) {
  const t = (es: string, ca: string) => lang === 'ca' ? ca : es;
  const sharing = user.locationSharing === true;
  const [error, setError] = useState('');
  const lastSent = useRef<{at: number; lat: number; lng: number} | null>(null);
  const actRef = useRef(act);
  useEffect(() => {actRef.current = act;});

  useEffect(() => {
    if (!sharing) return;
    if (!('geolocation' in navigator)) return;
    const send = (pos: GeolocationPosition) => {
      const {latitude: lat, longitude: lng, accuracy} = pos.coords;
      const last = lastSent.current, now = Date.now();
      const moved = !last || Math.abs(lat - last.lat) > 0.00025 || Math.abs(lng - last.lng) > 0.00025;
      if (last && !moved && now - last.at < 60000) return;
      if (last && now - last.at < 30000) return;
      lastSent.current = {at: now, lat, lng};
      void actRef.current({type: 'location.update', lat, lng, accuracy});
    };
    const watch = navigator.geolocation.watchPosition(send, err => {
      setError(err.code === err.PERMISSION_DENIED
        ? t('Permiso de ubicación denegado en el navegador. Actívalo en los ajustes del sitio para compartir.', 'Permís d’ubicació denegat al navegador. Activa’l als ajustos del lloc per compartir.')
        : t('No se ha podido obtener tu ubicación.', 'No s’ha pogut obtenir la teva ubicació.'));
    }, {enableHighAccuracy: false, maximumAge: 30000, timeout: 20000});
    return () => navigator.geolocation.clearWatch(watch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharing]);

  return <section className="location-share" aria-label={t('Compartir mi ubicación', 'Comparteix la meva ubicació')}>
    <div>
      <strong>📍 {t('Compartir mi ubicación', 'Comparteix la meva ubicació')}</strong>
      <small>{t('Solo la ve el superadministrador y solo mientras la app está abierta. Desactivado por defecto; al desactivarlo se borra tu posición.', 'Només la veu el superadministrador i només mentre l’app està oberta. Desactivat per defecte; en desactivar-lo s’esborra la teva posició.')}</small>
      {error && <small className="error" role="alert">{error}</small>}
    </div>
    <button type="button" className={sharing ? 'primary' : 'secondary'} disabled={busy} aria-pressed={sharing}
      onClick={async () => {setError(''); lastSent.current = null; await act({type: 'location.share', sharing: !sharing});}}>
      {sharing ? t('Compartiendo · Desactivar', 'Compartint · Desactiva') : t('Activar', 'Activa')}
    </button>
  </section>;
}
