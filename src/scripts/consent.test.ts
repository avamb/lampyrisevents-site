import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { startTracking } from 'arena-site-kit/scripts/tracking';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uiExtra } from '../lib/ui-extra.ts';
import { startConsentEffects } from './consent-effects.ts';
import { chooseConsent, consent } from './consent.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

type Fbq = { queue: unknown[][]; callMethod?: (...a: unknown[]) => void };
let jar: Map<string, string>;
let writes: string[];
let scripts: string[];
let widget: Map<string, string> | null;
let win: EventTarget & Record<string, unknown>;
const reload = vi.fn();

/** A page with the two tracking ids, a cookie jar and (when `widget` is set) one ticket widget. */
beforeEach(() => {
  jar = new Map();
  writes = [];
  scripts = [];
  widget = null;
  reload.mockReset();
  win = new EventTarget() as typeof win;
  const doc = Object.assign(new EventTarget(), {
    body: { dataset: { ga4Id: 'G-1', metaPixelId: '42' } },
    head: { appendChild: (s: { src: string }) => scripts.push(s.src) },
    createElement: () => ({}),
    querySelectorAll: () => (widget ? [{ setAttribute: (k: string, v: string) => widget!.set(k, v), removeAttribute: (k: string) => widget!.delete(k) }] : []),
    querySelector: () => widget,
  });
  Object.defineProperty(doc, 'cookie', {
    configurable: true,
    get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
    set: (line: string) => {
      writes.push(line);
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      if (line.includes('max-age=0')) jar.delete(name);
      else jar.set(name, value);
    },
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', { protocol: 'https:', hostname: 'www.lampyrisevents.com', reload });
});
afterEach(() => vi.unstubAllGlobals());

const store = (choice: unknown) => jar.set('lp_consent', encodeURIComponent(JSON.stringify(choice)));
/** The page as Base.astro loads it: effects first, then the tracking loader. */
const loadPage = () => {
  startConsentEffects(consent);
  startTracking({ consent });
};
const pageViews = () => ((win.fbq as Fbq | undefined)?.queue ?? []).filter((a) => a[1] === 'PageView').length;

describe('consent', () => {
  it('allows nothing without a choice', () => {
    expect(consent.trackingAllowed()).toBe(false);
    loadPage();
    expect(scripts).toEqual([]);
    expect(win.fbq).toBeUndefined();
    expect(win.gtag).toBeUndefined();
  });

  it('asks again when the choice was made under the old notice text', () => {
    store({ granted: true, version: '2026-11-06', at: '2026-11-20T00:00:00Z' });
    expect(consent.readConsent()).toBeNull();
    expect(consent.trackingAllowed()).toBe(false);
  });

  it('allows only a stored granted === true', () => {
    for (const granted of [false, 'true', 1, null, undefined]) {
      store({ granted, version: consent.version });
      expect(consent.trackingAllowed()).toBe(false);
    }
    store({ granted: true, version: consent.version });
    expect(consent.trackingAllowed()).toBe(true);
  });

  it('is not allowed on a broken cookie or without cookie access', () => {
    jar.set('lp_consent', '%7Bbroken');
    expect(consent.trackingAllowed()).toBe(false);
    vi.stubGlobal('document', { get cookie(): string { throw new Error('blocked'); } });
    expect(consent.trackingAllowed()).toBe(false);
  });
});

describe('tracking on the page', () => {
  it('starts on Accept with one PageView, and a second Accept sends nothing', () => {
    loadPage();
    chooseConsent(true);
    chooseConsent(true);
    expect(scripts).toHaveLength(2);
    expect(pageViews()).toBe(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('starts nothing on Decline, and does not reload: nothing was running', () => {
    loadPage();
    chooseConsent(false);
    expect(scripts).toEqual([]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('starts nothing when the grant could not be stored', () => {
    Object.defineProperty(document, 'cookie', { get: () => '', set: () => undefined });
    loadPage();
    chooseConsent(true);
    expect(scripts).toEqual([]);
  });

  it('reloads after a revoke, so Accept -> Decline -> Accept tracks again', () => {
    loadPage();
    chooseConsent(true);
    chooseConsent(false);
    expect(reload).toHaveBeenCalledTimes(1);
    // the reloaded page: a fresh window without scripts
    scripts = [];
    win = new EventTarget() as typeof win;
    vi.stubGlobal('window', win);
    loadPage();
    expect(scripts).toEqual([]);
    chooseConsent(true);
    expect(scripts).toHaveLength(2);
    expect(win['ga-disable-G-1']).toBeUndefined();
    expect(pageViews()).toBe(1);
  });

  it('keeps the sales page (its cart lives in memory) and stops the pixel there', () => {
    widget = new Map();
    loadPage();
    chooseConsent(true);
    const callMethod = vi.fn();
    (win.fbq as Fbq).callMethod = callMethod;
    chooseConsent(false);
    expect(reload).not.toHaveBeenCalled();
    expect(pageViews()).toBe(0);
    expect(callMethod).toHaveBeenCalledWith('consent', 'revoke');
    expect(win['ga-disable-G-1']).toBe(true);
  });

  it('stops when the choice was revoked in another tab', () => {
    loadPage();
    chooseConsent(true);
    store({ granted: false, version: consent.version });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(win['ga-disable-G-1']).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('tracking cookies', () => {
  const tracking = ['_ga', '_ga_ABC123', '_fbp', '_fbc'];

  it('are deleted on Decline for the host and every parent domain, the others stay', () => {
    loadPage();
    chooseConsent(true);
    for (const n of [...tracking, 'other']) jar.set(n, 'x');
    chooseConsent(false);
    expect([...jar.keys()].sort()).toEqual(['lp_consent', 'other']);
    for (const n of tracking) {
      for (const end of ['', '; domain=.www.lampyrisevents.com', '; domain=.lampyrisevents.com']) expect(writes).toContain(`${n}=; path=/; max-age=0${end}`);
    }
  });

  it('left from before the question are deleted on load, and kept after Accept', () => {
    jar.set('_fbp', 'x');
    startConsentEffects(consent);
    expect(jar.has('_fbp')).toBe(false);
    store({ granted: true, version: consent.version });
    jar.set('_fbp', 'x');
    startConsentEffects(consent);
    expect(jar.has('_fbp')).toBe(true);
  });
});

describe('ticket widget', () => {
  it('has no attribute without a choice and follows the choice live', () => {
    widget = new Map();
    startConsentEffects(consent);
    expect(widget.size).toBe(0);
    chooseConsent(true);
    expect(Object.fromEntries(widget)).toEqual({ 'tracking-consent': 'granted', 'tracking-consent-version': consent.version });
    chooseConsent(false);
    expect(widget.get('tracking-consent')).toBe('denied');
  });

  it('gets the stored choice on load', () => {
    widget = new Map();
    store({ granted: true, version: consent.version });
    startConsentEffects(consent);
    expect(widget.get('tracking-consent')).toBe('granted');
  });

  it('follows a choice made in another tab, also without tracking ids', () => {
    widget = new Map();
    document.body.dataset.ga4Id = document.body.dataset.metaPixelId = '';
    loadPage();
    chooseConsent(true);
    jar.set('_fbp', 'x');
    store({ granted: false, version: consent.version });
    window.dispatchEvent(new Event('focus'));
    expect(widget.get('tracking-consent')).toBe('denied');
    expect(jar.has('_fbp')).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(['focus', 'pageshow', 'visibilitychange'])('follows decline, accept, then decline in another tab (%s)', (type) => {
    widget = new Map();
    loadPage();
    chooseConsent(true);
    chooseConsent(false);
    chooseConsent(true);
    expect(widget.get('tracking-consent')).toBe('granted');
    jar.set('_ga', 'x');
    store({ granted: false, version: consent.version });
    (type === 'visibilitychange' ? document : window).dispatchEvent(new Event(type));
    expect(widget.get('tracking-consent')).toBe('denied');
    expect(jar.has('_ga')).toBe(false);
    expect(win['ga-disable-G-1']).toBe(true);
  });
});

describe('page script', () => {
  /** What the COMPILED layout loads, in page order: Astro numbers script blocks in reverse, so the source order proves nothing. */
  it('is the only one of the layout and comes before the head slot', async () => {
    const url = new URL('../layouts/Base.astro', import.meta.url);
    const out = await transform(readFileSync(url, 'utf8'), { filename: fileURLToPath(url), renderScript: true, resolvePath: async (s) => s });
    const calls = [...out.code.matchAll(/renderScript\(\$\$result,"[^"]*index=(\d+)/g)];
    const loaded = calls.map((m) => /import '(.*)'/.exec((out.scripts[Number(m[1])] as { code: string }).code)?.[1]);
    expect(loaded).toEqual(['../scripts/page.ts']);
    expect(calls[0].index).toBeLessThan(out.code.indexOf('$$slots["head"]'));
  });

  it.each([[undefined, 2], ['', 0]])('with data-personal=%o loads %i tracking scripts, and always runs the effects', async (personal, count) => {
    if (personal !== undefined) document.body.dataset.personal = personal;
    store({ granted: true, version: consent.version });
    vi.resetModules();
    await import('./page.ts');
    expect(scripts).toHaveLength(count);
    jar.set('_ga', 'x');
    chooseConsent(false);
    expect(jar.has('_ga')).toBe(false);
  });
});

describe('cookie banner', () => {
  it('asks in all 11 languages', () => {
    const texts = Object.values(uiExtra).map((x) => x.cookieAsk);
    expect(new Set(texts).size).toBe(11);
    for (const t of texts) expect(t).toMatch(/\?.+\.$/);
    expect(read('../layouts/Base.astro')).toContain('text={t.x.cookieAsk}');
  });

  it('shows Accept and Decline in one style', () => {
    expect(read('../components/islands/CookieBanner.svelte').match(/class="cn-bar__button"/g)).toHaveLength(2);
    expect(read('../styles/global.css')).not.toContain('cn-bar__button--');
  });

  it('can be reopened from the site footer and from the sales page footer', () => {
    for (const f of ['Footer', 'TicketsView']) expect(read(`../components/${f}.astro`)).toContain('<button type="button" data-lp-cookie-settings>{t.cookie.settings}</button>');
  });
});
