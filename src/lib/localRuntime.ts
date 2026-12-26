/**
 * Offline desktop edition: imported before anything else in main.tsx.
 *
 * The app's server runs on this laptop, so losing Wi-Fi never means losing the
 * server. Browsers still report "offline" in that case, which would switch the
 * app into its reconnect-later mode and disable uploads and AI. This module
 * makes the browser's connectivity flag describe the local server instead.
 */
Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => true });
window.addEventListener('offline', (e) => e.stopImmediatePropagation(), { capture: true });

/**
 * Same interface as Chrome's built-in Translator, answered by the offline AI,
 * so podcast translation works without downloading browser language packs.
 */
const TARGETS = ['fr', 'ru', 'hi'];

async function translate(text: string, target: string): Promise<string> {
  const { authFetch } = await import('@/lib/firebase');
  const resp = await authFetch('/api/local/translate', {
    method: 'POST',
    body: JSON.stringify({ text, target }),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || 'Translation failed');
  return json.text;
}

(window as any).Translator = {
  async availability({ sourceLanguage, targetLanguage }: { sourceLanguage: string; targetLanguage: string }) {
    if (sourceLanguage !== 'en' || !TARGETS.includes(targetLanguage)) return 'unavailable';
    const { authFetch } = await import('@/lib/firebase');
    const info = await authFetch('/api/local/info').then((r) => (r.ok ? r.json() : null));
    return info?.ai?.installed ? 'available' : 'unavailable';
  },
  async create({ targetLanguage }: { targetLanguage: string }) {
    return { translate: (text: string) => translate(text, targetLanguage), destroy() {} };
  },
};

export {};
