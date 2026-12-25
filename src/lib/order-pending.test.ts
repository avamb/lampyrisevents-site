import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { paymentLink, UNPAID_AFTER_MS } from './order-pending.ts';
import { uiExtra } from './ui-extra.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('pending order', () => {
  it('links to the payment page over http(s) only', () => {
    expect(paymentLink({ payment_url: 'https://pay.example/x' })).toBe('https://pay.example/x');
    expect(paymentLink({ payment_url: 'http://pay.example/x' })).toBe('http://pay.example/x');
    for (const payment_url of ['javascript:alert(1)', 'data:text/html,x', '/relative', '', null]) expect(paymentLink({ payment_url })).toBeNull();
    expect(paymentLink(null)).toBeNull();
  });

  it('calls the order unpaid 8 s after arrival, never after polling stopped', () => {
    expect(UNPAID_AFTER_MS).toBe(8000);
    const island = read('../components/islands/OrderStatus.svelte');
    expect(island).toContain('setTimeout(() => (waited = true), UNPAID_AFTER_MS)');
    expect(island).toContain('{#if !s.slow && waited && payUrl}');
  });

  it('has the three texts in all 11 languages', () => {
    expect(Object.keys(uiExtra)).toHaveLength(11);
    for (const x of Object.values(uiExtra)) for (const k of ['checkingPayment', 'orderNotPaid', 'continuePayment'] as const) expect(x[k]).toBeTruthy();
  });
});

describe('cookie bar on the sales page', () => {
  const css = read('../styles/tickets.css');

  it('is hidden while the widget has a checkout sheet open, unless opened from the footer', () => {
    expect(css).toContain('body:has(arena-tickets[data-cart-open]) .cn-bar:not(.cn-bar--reopened) { display: none; }');
  });

  it('sits at the top on phones, clear of the cart bar at the bottom', () => {
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s*body:has\(\.tk-page\) \.cn-bar \{ top: 0; bottom: auto;/);
  });
});
