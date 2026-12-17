"use client";
// Cliente push + botón de instalar la app.
// Contratos con el núcleo (por nombre de acción):
//   push.subscribe   {subscription:{endpoint, keys:{p256dh, auth}}}
//   push.unsubscribe {endpoint}
// La clave pública VAPID llega por NEXT_PUBLIC_VAPID_PUBLIC_KEY o por
// window.__TAXIMES_VAPID_PUBLIC_KEY__ / window.TAXIMES_CONFIG.vapidPublicKey.
// Sin clave pública no se inventa nada: se explica y los avisos internos
// (campana) siguen funcionando.
import {useEffect, useState} from 'react';
import {BellRing, BellOff, Download, Share} from 'lucide-react';
import type {Item} from '@/lib/model';

type Act = (action: Item, close?: boolean) => Promise<boolean>;
const tr = (lang: string) => (es: string, ca: string) => (lang === 'ca' ? ca : es);

// Clave pública VAPID de producción (es pública; la privada vive solo como
// secreto de Supabase). NEXT_PUBLIC_VAPID_PUBLIC_KEY la puede sustituir.
const FALLBACK_VAPID_PUBLIC_KEY = 'BE00BEDm4QHnaDyKWQrJJMmt8aGj_bNU0c882aTZOodcCDxhqGIhIqXEAEBqy1loWGKndcKV28OIlLd2bNv1PSY';

function vapidPublicKey(): string {
  const fromEnv = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || FALLBACK_VAPID_PUBLIC_KEY;
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined') {
    const w = window as Window & {
      __TAXIMES_VAPID_PUBLIC_KEY__?: string;
      TAXIMES_CONFIG?: {vapidPublicKey?: string};
    };
    return w.__TAXIMES_VAPID_PUBLIC_KEY__ || w.TAXIMES_CONFIG?.vapidPublicKey || '';
  }
  return '';
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & {standalone?: boolean}).standalone === true;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function PushClient({lang, busy, act, pushSubscriptions}: {
  lang: string;
  busy: boolean;
  act: Act;
  pushSubscriptions?: Item[];
}) {
  const t = tr(lang);
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      if (!active) return;
      setSupported(ok);
      setHasKey(Boolean(vapidPublicKey()));
      if (ok) {
        try {
          const registration = await navigator.serviceWorker.register('/sw.js');
          const subscription = await registration.pushManager.getSubscription();
          if (active && subscription) setEndpoint(subscription.endpoint);
        } catch { /* sin service worker: se explica al pulsar */ }
      }
      if (active) setReady(true);
    })();
    return () => { active = false; };
  }, []);

  // Si el navegador renueva la suscripción push, el service worker avisa por
  // postMessage y reenviamos la nueva al servidor para no perder los avisos.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = async (event: MessageEvent) => {
      if (event.data?.type !== 'taximes:pushsubscriptionchange') return;
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) return;
        const json = subscription.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
        setEndpoint(json.endpoint);
        await act({type: 'push.subscribe', subscription: {endpoint: json.endpoint, keys: {p256dh: json.keys.p256dh, auth: json.keys.auth}}}, false);
      } catch { /* se reintentará al activar avisos */ }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [act]);

  const subscribed = Boolean(endpoint)
    && (!pushSubscriptions?.length || pushSubscriptions.some((s) => s.endpoint === endpoint));

  async function enable() {
    setMessage('');
    if (!supported) {
      setMessage(isIos() && !isStandalone()
        ? t('En iPhone/iPad primero instala la app: Compartir → Añadir a pantalla de inicio. Después podrás activar los avisos.',
            'A iPhone/iPad primer instal·la l’app: Compartir → Afegeix a la pantalla d’inici. Després podràs activar els avisos.')
        : t('Este navegador no admite avisos push. Los avisos internos de la campana siguen funcionando.',
            'Aquest navegador no admet avisos push. Els avisos interns de la campaneta continuen funcionant.'));
      return;
    }
    const key = vapidPublicKey();
    if (!key) {
      setHasKey(false);
      setMessage(t(
        'Falta activar las claves de avisos en el servidor. Mientras tanto, los avisos internos de la campana siguen funcionando.',
        'Falta activar les claus d’avisos al servidor. Mentrestant, els avisos interns de la campaneta continuen funcionant.',
      ));
      return;
    }
    setWorking(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setMessage(t(
          'No has dado permiso de notificaciones. Puedes activarlo en los ajustes del navegador o del móvil.',
          'No has donat permís de notificacions. Pots activar-lo als ajustos del navegador o del mòbil.',
        ));
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
      const json = subscription.toJSON();
      const saved = await act({
        type: 'push.subscribe',
        subscription: {
          endpoint: subscription.endpoint,
          keys: {p256dh: json.keys?.p256dh || '', auth: json.keys?.auth || ''},
        },
      }, false);
      if (!saved) {
        await subscription.unsubscribe().catch(() => {});
        setMessage(t(
          'No se ha podido guardar la suscripción en el servidor. Los avisos internos siguen funcionando.',
          'No s’ha pogut desar la subscripció al servidor. Els avisos interns continuen funcionant.',
        ));
        return;
      }
      setEndpoint(subscription.endpoint);
      setMessage(t('Avisos activados en este móvil.', 'Avisos activats en aquest mòbil.'));
    } catch {
      setMessage(t(
        'No se han podido activar los avisos en este móvil. Los avisos internos de la campana siguen funcionando.',
        'No s’han pogut activar els avisos en aquest mòbil. Els avisos interns de la campaneta continuen funcionant.',
      ));
    } finally {
      setWorking(false);
    }
  }

  async function disable() {
    setMessage('');
    setWorking(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration('/sw.js')
        || await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      const target = subscription?.endpoint || endpoint;
      if (target) await act({type: 'push.unsubscribe', endpoint: target}, false);
      await subscription?.unsubscribe().catch(() => {});
      setEndpoint('');
      setMessage(t('Avisos desactivados en este móvil.', 'Avisos desactivats en aquest mòbil.'));
    } catch {
      setMessage(t('No se han podido desactivar los avisos.', 'No s’han pogut desactivar els avisos.'));
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="panel padded push-card">
      <div className="panel-heading">
        <h2><BellRing size={20}/> {t('Avisos en este móvil', 'Avisos en aquest mòbil')}</h2>
      </div>
      <p>{subscribed
        ? t('Este móvil recibirá avisos aunque la app esté cerrada.', 'Aquest mòbil rebrà avisos encara que l’app estigui tancada.')
        : t('Recibe un aviso en este móvil cuando haya actividad importante, aunque la app esté cerrada.',
            'Rep un avís en aquest mòbil quan hi hagi activitat important, encara que l’app estigui tancada.')}</p>
      {ready && supported && !hasKey && !subscribed && (
        <p className="push-note">{t(
          'Falta activar las claves de avisos en el servidor. Mientras tanto, los avisos internos de la campana siguen funcionando.',
          'Falta activar les claus d’avisos al servidor. Mentrestant, els avisos interns de la campaneta continuen funcionant.',
        )}</p>
      )}
      {ready && !supported && isIos() && !isStandalone() && (
        <p className="push-note">{t(
          'En iPhone/iPad primero instala la app: Compartir → Añadir a pantalla de inicio.',
          'A iPhone/iPad primer instal·la l’app: Compartir → Afegeix a la pantalla d’inici.',
        )}</p>
      )}
      {subscribed ? (
        <button type="button" className="secondary push-button" disabled={busy || working} onClick={disable}>
          <BellOff size={20}/>{t('Desactivar avisos en este móvil', 'Desactiva els avisos en aquest mòbil')}
        </button>
      ) : (
        <button type="button" className="primary push-button" disabled={busy || working} onClick={enable}>
          <BellRing size={20}/>{working
            ? t('Activando…', 'Activant…')
            : t('Activar avisos en este móvil', 'Activa els avisos en aquest mòbil')}
        </button>
      )}
      {message && <p className="push-message" role="status">{message}</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 10 UI) Botón instalar app                                          */
/* ------------------------------------------------------------------ */

export function InstallApp({lang}: {lang: string}) {
  const t = tr(lang);
  const [promptEvent, setPromptEvent] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{outcome: string}>;
  } | null>(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [showIosHelp] = useState(() => !isStandalone() && isIos());

  useEffect(() => {
    if (isStandalone()) return;
    const onPrompt = (event: Event) => { event.preventDefault(); setPromptEvent(event as unknown as typeof promptEvent); };
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;
  if (!promptEvent && !showIosHelp) return null;

  return (
    <section className="panel padded install-card">
      <div className="panel-heading">
        <h2><Download size={20}/> {t('Instalar Staff Taximés', 'Instal·la Staff Taximés')}</h2>
      </div>
      {promptEvent ? (
        <>
          <p>{t('Ten la app en la pantalla de inicio, como una aplicación más.',
            'Tingues l’app a la pantalla d’inici, com una aplicació més.')}</p>
          <button type="button" className="primary push-button" onClick={async () => {
            await promptEvent.prompt();
            const choice = await promptEvent.userChoice.catch(() => null);
            if (choice?.outcome === 'accepted') setInstalled(true);
            setPromptEvent(null);
          }}>
            <Download size={20}/>{t('Instalar Staff Taximés', 'Instal·la Staff Taximés')}
          </button>
        </>
      ) : (
        <p className="install-ios">
          <Share size={18}/>
          {t('En iPhone/iPad: toca Compartir y después «Añadir a pantalla de inicio».',
            'A iPhone/iPad: toca Compartir i després «Afegeix a la pantalla d’inici».')}
        </p>
      )}
    </section>
  );
}
