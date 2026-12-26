import { randomBytes } from 'node:crypto';
import { WeeklyError } from './http.js';

const lifetime = 8 * 60 * 60 * 1000;
const limit = 128;

// Per route registration. Keep simultaneous windows independent, never persist
// page proofs, and bind each one to the local authority that served the page.
export function reviewPanelGuard() {
  const pages = new Map();
  function issue(request) {
    const url = new URL(request.url);
    const host = request.headers.get('host') || url.host;
    const origin = url.protocol + '//' + host;
    const desktopCandidate = !request.headers.has('sec-fetch-site') && !request.headers.has('origin');
    const now = Date.now();
    for (const [key, page] of pages) if (page.until <= now) pages.delete(key);
    if (pages.size >= limit) pages.delete(pages.keys().next().value);
    const key = randomBytes(32).toString('hex');
    pages.set(key, { host, origin, desktopCandidate, until: now + lifetime });
    return key;
  }

  function requireReviewPanel(request) {
    const deny = () => {
      throw new WeeklyError('请重新打开教师面板后确认', {status:403, code:'PANEL_REQUIRED'});
    };
    const h = request.headers;
    const site = h['sec-fetch-site'];
    if (request.method !== 'POST' || h['x-tiku-review'] !== 'panel' ||
        (site !== undefined && site !== 'same-origin')) deny();
    const page = pages.get(h['x-tiku-panel-key']);
    if (!page || page.until <= Date.now() || !h.host || h.host !== page.host) deny();

    if (h.origin !== undefined && h.origin !== page.origin) deny();
    if (site === 'same-origin') return;

    // Desktop forwardWebRequest verifies dsh-app://app before stripping both
    // Origin and Sec-Fetch-Site. Never accept a missing browser Origin on its
    // own, or let the desktop marker override either native header.
    if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(page.host)) deny();
    if (h.origin === undefined) {
      if (!page.desktopCandidate || h['x-tiku-panel-origin'] !== 'dsh-app://app' || !page.host.startsWith('127.0.0.1:')) deny();
    } else if (h['x-tiku-panel-origin'] !== undefined) deny();
  }
  return { issue, requireReviewPanel };
}
