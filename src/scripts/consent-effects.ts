/**
 * What the visitor's choice does to a page besides starting the scripts (page.ts):
 * tells the ticket widget, deletes the tracking cookies and unloads scripts that already run after a revoke.
 * Loaded on every page from <head>, before the widget script, so the widget starts with the right attributes.
 */
import type { ConsentApi } from 'arena-site-kit/scripts/consent';

const TRACKING_COOKIE = /^(_ga(_.+)?|_gid|_gat.*|_gac_.+|_gcl_.+|_fbp|_fbc)$/;

/** Deletes the GA and Meta cookies, host-only and for every parent domain. */
export function deleteTrackingCookies(): void {
  try {
    const labels = location.hostname.split('.');
    const domains = labels.slice(0, -1).map((_, i) => `; domain=.${labels.slice(i).join('.')}`);
    for (const pair of document.cookie.split('; ')) {
      const name = pair.split('=')[0];
      if (!TRACKING_COOKIE.test(name)) continue;
      for (const domain of ['', ...domains]) document.cookie = `${name}=; path=/; max-age=0${domain}`;
    }
  } catch {
    /* no cookie access */
  }
}

/** tracking-consent of the ticket widget: granted, denied, or no attribute while there is no choice. */
function setWidgetConsent(consent: ConsentApi): void {
  const choice = consent.readConsent();
  document.querySelectorAll('arena-tickets').forEach((el) => {
    if (choice) {
      // The version goes first: the widget must never see an answer without it.
      el.setAttribute('tracking-consent-version', choice.version);
      el.setAttribute('tracking-consent', choice.granted === true ? 'granted' : 'denied');
    } else {
      el.removeAttribute('tracking-consent');
      el.removeAttribute('tracking-consent-version');
    }
  });
}

/** True when the kit loader really started a script on this page. */
const trackingRuns = () => typeof window.fbq === 'function' || typeof window.gtag === 'function';

/**
 * The kit's fbq stub only queues, and the loaded Meta script reads that queue once, so the kit's own revoke may never
 * arrive: it is handed over directly here. Before the script has loaded, the queue still holds PageView: dropped.
 */
function revokePixel(): void {
  const fbq = window.fbq as (NonNullable<typeof window.fbq> & { callMethod?: (...args: unknown[]) => void }) | undefined;
  if (!fbq) return;
  if (fbq.queue) fbq.queue.length = 0;
  fbq.callMethod?.('consent', 'revoke');
}

export function startConsentEffects(consent: ConsentApi): void {
  const sweep = () => {
    if (!consent.trackingAllowed()) deleteTrackingCookies();
  };
  const apply = () => {
    setWidgetConsent(consent);
    sweep();
  };
  apply(); // also deletes cookies left from the time the site tracked without asking

  let revoked = false;
  window.addEventListener(consent.event, () => {
    apply();
    if (consent.trackingAllowed() || !trackingRuns() || revoked) return;
    revoked = true;
    revokePixel();
    // The kit has switched the running scripts off (ga-disable, consent revoke) and never starts them again on this
    // page, so a reload unloads them. Not on the sales page: the widget keeps a chosen ticket quantity in memory only,
    // and a reload would lose it. There the scripts stay off, and a new Accept starts them on the next page.
    if (!document.querySelector('arena-tickets')) location.reload();
  });
  window.addEventListener('pagehide', sweep);

  // The choice may have changed in another tab, or before this page came back from the back/forward cache:
  // the widget and the cookies always follow it, a running script is shut down.
  const recheck = () => {
    apply();
    if (!revoked && trackingRuns() && !consent.trackingAllowed()) window.dispatchEvent(new CustomEvent(consent.event, { detail: { granted: false } }));
  };
  window.addEventListener('pageshow', recheck);
  window.addEventListener('focus', recheck);
  document.addEventListener('visibilitychange', recheck);
}
