// Envío Web Push (VAPID) tras el commit de una acción que crea avisos.
// Sin claves VAPID en los secretos, no envía nada y los avisos internos
// (campana) siguen funcionando. La clave privada nunca sale de Supabase.
import webpush from 'npm:web-push@3.6.7';
import {pushTargetsForNotification} from './alerts.ts';
import type {Item} from './model.ts';

export function pushConfigured(): boolean {
  return Boolean(Deno.env.get('VAPID_PUBLIC_KEY') && Deno.env.get('VAPID_PRIVATE_KEY'));
}

// Envía push por cada notificación nueva (ids no presentes antes de la
// acción). Devuelve los endpoints caducados (404/410) para podarlos.
export async function sendPushForNewNotifications(state: Item, beforeIds: Set<string>): Promise<string[]> {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return [];
  const fresh = (state.notifications || []).filter((n: Item) => n.id && !beforeIds.has(n.id));
  if (!fresh.length || !(state.pushSubscriptions || []).length) return [];
  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') || 'mailto:taximes@taximes.com',
    publicKey,
    privateKey,
  );
  const gone: string[] = [];
  const jobs: Promise<void>[] = [];
  for (const notification of fresh) {
    const payload = JSON.stringify({
      title: 'Staff Taximés',
      body: String(notification.title || '').slice(0, 300),
      tag: String(notification.id),
      url: '/',
      lang: 'es',
    });
    for (const subscription of pushTargetsForNotification(state, notification)) {
      jobs.push((async () => {
        try {
          await webpush.sendNotification(
            {endpoint: subscription.endpoint, keys: subscription.keys},
            payload,
            {TTL: 3600, urgency: 'normal'},
          );
        } catch (error) {
          const status = (error as {statusCode?: number})?.statusCode;
          if (status === 404 || status === 410) gone.push(subscription.endpoint);
          else console.error('Push send failed', status || 'unknown');
        }
      })());
    }
  }
  await Promise.allSettled(jobs);
  return gone;
}
