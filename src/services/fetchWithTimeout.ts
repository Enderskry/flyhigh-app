// Aucune requête ne doit attendre sans fin : le client Supabase les fait passer une par une
// dès qu'il touche à la session, donc une seule réponse perdue bloquerait toute l'appli.
const READ_TIMEOUT = 8000;
const WRITE_TIMEOUT = 15000;
const UPLOAD_TIMEOUT = 60000;

function writeTimeout(url: string) {
  if (url.includes('/storage/v1/')) return UPLOAD_TIMEOUT;
  // Renouvellement de session : tout le reste attend derrière, et Supabase le retente lui-même
  if (url.includes('grant_type=refresh_token')) return READ_TIMEOUT;
  return WRITE_TIMEOUT;
}

async function attempt(fetcher: typeof fetch, input: RequestInfo | URL, init: RequestInit | undefined, timeout: number) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  init?.signal?.addEventListener('abort', abort);
  try {
    return await Promise.race([
      fetcher(input, { ...init, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new TypeError('Connexion trop lente, réessaie'));
          abort();
        }, timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
}

/** Une lecture est retentée une fois. Une écriture jamais : elle a pu être enregistrée. */
export const createFetch = (fetcher: typeof fetch = fetch, scale = 1): typeof fetch => async (input, init) => {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return attempt(fetcher, input, init, writeTimeout(String(input)) * scale);
  }
  try {
    return await attempt(fetcher, input, init, READ_TIMEOUT * scale);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    return attempt(fetcher, input, init, READ_TIMEOUT * scale);
  }
};
