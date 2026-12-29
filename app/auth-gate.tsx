"use client";
import {useEffect, useRef, useState} from 'react';
import type {Session} from '@supabase/supabase-js';
import {supabase} from '@/lib/supabase-client';
import {supabaseUrl, supabaseKey} from '@/lib/supabase-config';
import {fetchEnabledOAuthProviders, oauthReturnError, stripOAuthErrorParams, type OAuthProvider} from '@/lib/oauth-providers';
import {confirmRegistration, resendRegistration, expiredEmailLink, isRateLimited, cooldownSeconds, EMAIL_COOLDOWN_KEY, EMAIL_COOLDOWN_MS, type AuthFailure} from '@/lib/registration';
import Workspace from './workspace';
import {NewYearGarland,NewYearGreeting,NewYearBadge} from './season';

type Mode = 'login' | 'register' | 'confirm' | 'reset' | 'password';

function GoogleIcon() {
  return <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/><path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/><path fill="#4CAF50" d="M24 44c5.166 0 9.86-2 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/><path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/></svg>;
}

function AppleIcon() {
  return <svg width="20" height="24" viewBox="0 0 384 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 20.3-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>;
}

export default function AuthGate() {
  const [session, setSession] = useState<Session | null>(null), [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [lang, setLang] = useState('es');
  // Only providers Supabase reports as enabled get a button (see lib/oauth-providers.ts).
  const [oauthProviders, setOauthProviders] = useState<OAuthProvider[]>([]), [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null);
  const [wait, setWait] = useState(0);
  const requestInFlight = useRef(false), sendAfter = useRef(0);
  const t = (es: string, ca: string) => lang === 'ca' ? ca : es;

  useEffect(() => {
    let language = 'es';
    try {language = localStorage.getItem('taximes-language') || 'es';} catch {}
    // Restore browser-only preferences after hydration; the server cannot read localStorage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLang(language);
    function refreshCooldown() {
      try {sendAfter.current = Math.max(sendAfter.current, Number(localStorage.getItem(EMAIL_COOLDOWN_KEY)) || 0);} catch {}
      setWait(cooldownSeconds(sendAfter.current));
    }
    refreshCooldown();
    const timer = window.setInterval(refreshCooldown, 1000);
    window.addEventListener('storage', refreshCooldown);
    const url = new URL(window.location.href);
    if (url.searchParams.get('confirm') === 'email') setMode('confirm');
    if (expiredEmailLink(url)) {
      setMode('confirm');
      setError(language === 'ca' ? 'L’enllaç ja no és vàlid. Introdueix el correu i demana un codi nou.' : 'El enlace ya no es válido. Introduce tu correo y solicita un código nuevo.');
      window.history.replaceState(null, '', stripOAuthErrorParams(url));
    } else if (oauthReturnError(url)) {
      // Failed/cancelled Google or Apple return. A successful return carries
      // ?code= instead, which supabase-js exchanges itself (PKCE); leave it.
      setError(language === 'ca' ? 'No s’ha pogut completar l’accés amb Google o Apple. Torna-ho a provar o entra amb el correu i la contrasenya.' : 'No se ha podido completar el acceso con Google o Apple. Inténtalo de nuevo o entra con tu correo y contraseña.');
      window.history.replaceState(null, '', stripOAuthErrorParams(url));
    }
    // Show Google/Apple buttons only for providers enabled in Supabase.
    // On any failure this stays empty and email/password access is untouched.
    fetchEnabledOAuthProviders(supabaseUrl, supabaseKey).then(providers => {if (providers.length) setOauthProviders(providers);});
    const client = supabase();
    const {data: {subscription}} = client.auth.onAuthStateChange((event, next) => {
      setSession(next); setReady(true);
      if (event === 'PASSWORD_RECOVERY') setMode('password');
    });
    let active = true;
    // Red de seguridad (2026-12-29): si recuperar la sesión se cuelga, a los
    // 8 s se muestra la pantalla de acceso en vez de «Conectando…» eterno.
    const readyTimer = window.setTimeout(() => {if (active) setReady(true);}, 8000);
    function clearStoredSession() {
      try {
        const borrar: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.indexOf('sb-') === 0 || k.indexOf('supabase') !== -1)) borrar.push(k);
        }
        borrar.forEach(k => localStorage.removeItem(k));
      } catch {}
    }
    client.auth.getSession().then(({data, error}) => {
      if (!active) return;
      const s = data.session;
      if (error || (s && (!s.access_token || !s.user || !s.user.id))) {
        // Sesión local corrupta: se descarta y se muestra el acceso, sin bucle.
        clearStoredSession();
        setSession(null);
        setError(language === 'ca' ? 'S’ha restablert la sessió guardada. Torna a entrar.' : 'Se ha restablecido la sesión guardada. Vuelve a entrar.');
      } else setSession(s);
      setReady(true);
    }).catch(() => {if (active) {clearStoredSession(); setSession(null); setReady(true);}});
    // 2026-12-29: SW en pausa (kill switch v10 en /sw.js). No registrar:
    // desregistrar cualquier SW anterior y borrar sus cachés para que los
    // clientes rotos por la v8 entren limpios. Push queda en pausa.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then(regs => Promise.all(regs.map(r => r.unregister())))
        .catch(() => {});
      if (window.caches) caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.indexOf('taximes-') === 0).map(k => caches.delete(k))))
        .catch(() => {});
    }
    return () => {active = false; subscription.unsubscribe(); window.clearInterval(timer); window.clearTimeout(readyTimer); window.removeEventListener('storage', refreshCooldown);};
  }, []);

  function change(next: Mode) {setMode(next); setError(''); setMessage(''); setPassword(''); setCode('');}
  function emailBlocked() {
    try {sendAfter.current = Math.max(sendAfter.current, Number(localStorage.getItem(EMAIL_COOLDOWN_KEY)) || 0);} catch {}
    const remaining = cooldownSeconds(sendAfter.current);
    setWait(remaining);
    return remaining > 0;
  }
  function pauseEmail() {
    sendAfter.current = Date.now() + EMAIL_COOLDOWN_MS;
    try {localStorage.setItem(EMAIL_COOLDOWN_KEY, String(sendAfter.current));} catch {}
    setWait(cooldownSeconds(sendAfter.current));
  }
  function authMessage(e: AuthFailure) {
    if (e.code === 'invalid_credentials') return t('Correo o contraseña incorrectos.', 'Correu o contrasenya incorrectes.');
    if (e.code === 'email_not_confirmed') return t('Tu correo aún no está confirmado. Introduce el código recibido o solicita uno nuevo.', 'El correu encara no està confirmat. Introdueix el codi rebut o demana’n un de nou.');
    if (e.code === 'otp_expired' || e.code === 'invalid_otp') return t('El código no es válido o ha caducado. Comprueba el último correo recibido o solicita un código nuevo.', 'El codi no és vàlid o ha caducat. Comprova l’últim correu rebut o demana un codi nou.');
    if (isRateLimited(e)) return t('Se ha alcanzado el límite de intentos o correos. Espera antes de volver a probar; el límite del proveedor puede durar más que la cuenta atrás. Si persiste, contacta con administración.', 'S’ha arribat al límit d’intents o correus. Espera abans de tornar-ho a provar; el límit del proveïdor pot durar més que el compte enrere. Si persisteix, contacta amb administració.');
    if (e.code === 'email_address_not_authorized' || /sending emails|not authorized/i.test(e.message || '')) return t('El envío de correos todavía no está configurado. Contacta con administración.', 'L’enviament de correus encara no està configurat. Contacta amb administració.');
    return t('No se ha podido completar la solicitud. Comprueba los datos o contacta con administración.', 'No s’ha pogut completar la sol·licitud. Comprova les dades o contacta amb administració.');
  }
  async function signInWithProvider(provider: OAuthProvider) {
    if (requestInFlight.current) return;
    requestInFlight.current = true; setBusy(true); setOauthBusy(provider); setError(''); setMessage('');
    try {
      const {error} = await supabase().auth.signInWithOAuth({provider, options: {redirectTo: window.location.origin + window.location.pathname}});
      if (error) throw error;
      // On success the browser leaves for Google/Apple and returns with
      // ?code=, which supabase-js exchanges (PKCE). Keep busy until then.
    } catch {
      requestInFlight.current = false; setBusy(false); setOauthBusy(null);
      setError(provider === 'google'
        ? t('No se ha podido iniciar el acceso con Google. Inténtalo de nuevo o entra con tu correo y contraseña.', 'No s’ha pogut iniciar l’accés amb Google. Torna-ho a provar o entra amb el correu i la contrasenya.')
        : t('No se ha podido iniciar el acceso con Apple. Inténtalo de nuevo o entra con tu correo y contraseña.', 'No s’ha pogut iniciar l’accés amb Apple. Torna-ho a provar o entra amb el correu i la contrasenya.'));
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // A synchronous lock also covers rapid clicks before React renders disabled controls.
    if (requestInFlight.current) return;
    const resend = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'resend';
    const sendsEmail = mode === 'register' || mode === 'reset' || resend;
    if (sendsEmail && emailBlocked()) return;
    requestInFlight.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const auth = supabase().auth;
      if (resend && mode === 'confirm') {
        await resendRegistration(auth, email);
        pauseEmail(); setCode('');
        setMessage(t('Si hay un registro pendiente para este correo, recibirás un código nuevo. Revisa también el correo no deseado y utiliza el último código recibido.', 'Si hi ha un registre pendent per a aquest correu, rebràs un codi nou. Revisa també el correu brossa i utilitza l’últim codi rebut.'));
      } else if (mode === 'confirm') {
        const next = await confirmRegistration(auth, email, code);
        setCode(''); setPassword(''); setSession(next);
      } else if (mode === 'login') {
        const {error} = await auth.signInWithPassword({email: email.trim(), password});
        if (error) {if (error.code === 'email_not_confirmed') change('confirm'); throw error;}
        setPassword('');
      } else if (mode === 'register') {
        const {data, error} = await auth.signUp({email: email.trim(), password, options: {data: {name: name.trim()}}});
        if (error) throw error;
        pauseEmail(); setPassword('');
        if (!data.session) {
          setMode('confirm');
          setMessage(t('Introduce el código enviado a tu correo. Si ya tenías una cuenta confirmada, vuelve al inicio de sesión. El acceso requiere la aprobación de administración.', 'Introdueix el codi enviat al correu. Si ja tenies un compte confirmat, torna a l’inici de sessió. L’accés requereix l’aprovació d’administració.'));
        }
      } else if (mode === 'reset') {
        const {error} = await auth.resetPasswordForEmail(email.trim(), {redirectTo: window.location.origin + window.location.pathname});
        if (error) throw error;
        pauseEmail();
        setMessage(t('Si el correo corresponde a una cuenta, recibirás las instrucciones de recuperación.', 'Si el correu correspon a un compte, rebràs les instruccions de recuperació.'));
      } else {
        const {error} = await auth.updateUser({password});
        if (error) throw error;
        setPassword(''); setMode('login');
      }
    } catch (e) {
      const failure = (e || {}) as AuthFailure;
      if (isRateLimited(failure)) {
        pauseEmail();
        if (mode === 'register') change('confirm');
      }
      setError(authMessage(failure));
    } finally {requestInFlight.current = false; setBusy(false);}
  }

  if (!ready) return <div className="loading"><img src="/taximes-logo.png" alt="Taximés"/><p>Conectando…</p></div>;
  if (session && mode !== 'password') return <Workspace key={session.user.id}/>;
  return <main className="welcome auth-page">
    <div className="welcome-brand"><span className="brand-logo"><img src="/taximes-logo.png" alt="Taximés"/><NewYearBadge/></span><NewYearGarland/><p>Staff Taximés</p><h1>{t('Toda la flota.\nUn mismo equipo.', 'Tota la flota.\nUn mateix equip.')}</h1><p>{t('Nuestro espacio para coordinar turnos, compartir incidencias y trabajar juntos.', 'El nostre espai per coordinar torns, compartir incidències i treballar junts.')}</p><NewYearGreeting lang={lang}/></div>
    <div className="welcome-card"><div className="auth-heading"><span className="eyebrow">Staff Taximés</span><button className="language" onClick={() => {const next = lang === 'es' ? 'ca' : 'es'; setLang(next); try {localStorage.setItem('taximes-language', next);} catch {}}}>{lang.toUpperCase()} / {lang === 'es' ? 'CA' : 'ES'}</button></div>
      <h2>{mode === 'login' ? t('Bienvenido de nuevo', 'Benvingut de nou') : mode === 'register' ? t('Crea tu cuenta', 'Crea el teu compte') : mode === 'confirm' ? t('Confirma tu correo', 'Confirma el correu') : mode === 'reset' ? t('Recupera tu acceso', 'Recupera l’accés') : t('Nueva contraseña', 'Nova contrasenya')}</h2>
      <p>{mode === 'register' ? t('El acceso a la información requiere la aprobación del superadministrador.', 'L’accés a la informació requereix l’aprovació del superadministrador.') : mode === 'confirm' ? t('Copia el código del correo de Taximés. Puedes hacerlo aunque hayas abierto el correo en otro dispositivo.', 'Copia el codi del correu de Taximés. Pots fer-ho encara que hagis obert el correu en un altre dispositiu.') : t('Acceso exclusivo para el equipo de Taximés.', 'Accés exclusiu per a l’equip de Taximés.')}</p>
      <form onSubmit={submit} className="auth-form">
        {mode === 'register' && <label>{t('Nombre completo', 'Nom complet')}<input disabled={busy} autoComplete="name" value={name} required maxLength={100} onChange={e => setName(e.target.value)}/></label>}
        {mode !== 'password' && <label>{t('Correo electrónico', 'Correu electrònic')}<input disabled={busy} type="email" autoComplete="email" value={email} required maxLength={254} onChange={e => {setEmail(e.target.value); setCode(''); setError(''); setMessage('');}}/></label>}
        {mode === 'confirm' && <label>{t('Código de verificación', 'Codi de verificació')}<input disabled={busy} type="text" inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={10} onChange={e => setCode(e.target.value.replace(/\s/g, ''))}/><small>{t('Usa el último código recibido. Si todavía tienes un correo con enlace, solicita un código nuevo.', 'Utilitza l’últim codi rebut. Si encara tens un correu amb enllaç, demana un codi nou.')}</small></label>}
        {mode !== 'reset' && mode !== 'confirm' && <label>{t('Contraseña', 'Contrasenya')}<input disabled={busy} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? 1 : 12} value={password} required onChange={e => setPassword(e.target.value)}/>{mode !== 'login' && <small>{t('Utiliza al menos 12 caracteres.', 'Utilitza almenys 12 caràcters.')}</small>}</label>}
        {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-message" role="status">{message}</p>}
        <button type="submit" className="primary" disabled={busy || ((mode === 'register' || mode === 'reset') && wait > 0)}>{busy ? t('Un momento…', 'Un moment…') : mode === 'login' ? t('Entrar', 'Entra') : mode === 'register' ? t('Crear cuenta', 'Crea el compte') : mode === 'confirm' ? t('Confirmar correo', 'Confirma el correu') : mode === 'reset' ? t('Enviar instrucciones', 'Envia les instruccions') : t('Guardar contraseña', 'Desa la contrasenya')}</button>
        {mode === 'confirm' && <button type="submit" name="resend" className="secondary" disabled={busy || wait > 0}>{t('Enviar un código nuevo', 'Envia un codi nou')}</button>}
        {wait > 0 && ['register', 'confirm', 'reset'].includes(mode) && <small>{t(`Podrás solicitar otro correo en ${wait} s.`, `Podràs demanar un altre correu en ${wait} s.`)}</small>}
      </form>
      {(mode === 'login' || mode === 'register') && oauthProviders.length > 0 && <div className="oauth-access">
        <div className="oauth-divider" aria-hidden="true"><span>{t('o', 'o')}</span></div>
        {oauthProviders.map(provider => <button key={provider} type="button" className="oauth-button" disabled={busy} onClick={() => signInWithProvider(provider)}>
          {provider === 'google' ? <GoogleIcon/> : <AppleIcon/>}
          <span>{oauthBusy === provider ? t('Un momento…', 'Un moment…') : provider === 'google' ? t('Continuar con Google', 'Continua amb Google') : t('Continuar con Apple', 'Continua amb Apple')}</span>
        </button>)}
        <small className="oauth-note">{t('Con Google o Apple también hace falta la aprobación de administración: una cuenta nueva queda pendiente, sin permisos, hasta que se apruebe y se vincule a la flota.', 'Amb Google o Apple també cal l’aprovació d’administració: un compte nou queda pendent, sense permisos, fins que s’aprovi i es vinculi a la flota.')}</small>
      </div>}
      <div className="auth-links">{mode === 'login' ? <><button disabled={busy} onClick={() => change('reset')}>{t('He olvidado mi contraseña', 'He oblidat la contrasenya')}</button><button disabled={busy} onClick={() => change('register')}>{t('Soy nuevo · Crear cuenta', 'Soc nou · Crea un compte')}</button><button disabled={busy} onClick={() => change('confirm')}>{t('Tengo un código · Confirmar correo', 'Tinc un codi · Confirma el correu')}</button></> : <button disabled={busy} onClick={() => change('login')}>{t('Volver al inicio de sesión', 'Torna a l’inici de sessió')}</button>}</div>
    </div>
  </main>;
}
