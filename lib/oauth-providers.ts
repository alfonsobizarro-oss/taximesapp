// OAuth (Google / Apple) via Supabase Auth.
//
// The buttons must never be shown broken: a provider button only appears
// when Supabase reports that provider as enabled in
// GET {supabaseUrl}/auth/v1/settings (external.google / external.apple).
// When Alfonso enables a provider in the Supabase dashboard, its button
// appears on its own, with no redeploy. If the settings request fails,
// no OAuth button is shown and email/password access stays untouched.

export type OAuthProvider = 'google' | 'apple';

export const OAUTH_PROVIDERS: OAuthProvider[] = ['google', 'apple'];

// Pure parser for the /auth/v1/settings payload. Anything unexpected
// (missing fields, wrong types, null) means "no provider enabled".
export function enabledOAuthProviders(settings: unknown): OAuthProvider[] {
  if (!settings || typeof settings !== 'object') return [];
  const external = (settings as {external?: unknown}).external;
  if (!external || typeof external !== 'object') return [];
  const flags = external as Record<string, unknown>;
  return OAUTH_PROVIDERS.filter(provider => flags[provider] === true);
}

export async function fetchEnabledOAuthProviders(
  supabaseUrl: string,
  publishableKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthProvider[]> {
  try {
    const response = await fetchImpl(`${supabaseUrl}/auth/v1/settings`, {
      headers: {apikey: publishableKey},
    });
    if (!response.ok) return [];
    return enabledOAuthProviders(await response.json());
  } catch {
    return [];
  }
}

// An OAuth return that failed comes back with error parameters in the
// query string or the hash (e.g. ?error=access_denied&error_description=…).
// Expired email links share some of those parameters and are handled
// separately (expiredEmailLink in lib/registration.ts) before this check,
// so anything left with an error parameter is an OAuth/access failure.
// The PKCE ?code= of a successful return is never an error and must be
// left alone for supabase-js to exchange.
export function oauthReturnError(url: URL): boolean {
  const hash = new URLSearchParams(url.hash.slice(1));
  return [url.searchParams, hash].some(params =>
    params.has('error') || params.has('error_code') || params.has('error_description'),
  );
}

export function stripOAuthErrorParams(url: URL): string {
  for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key);
  url.hash = '';
  return url.pathname + url.search;
}
