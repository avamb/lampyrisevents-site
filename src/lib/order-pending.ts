/**
 * The order status page while the order is pending: first "we are checking your payment"; when the buyer is still
 * on the page UNPAID_AFTER_MS after arriving and the platform gave a payment page, "not paid yet" with a link to it.
 */

export const UNPAID_AFTER_MS = 8_000;

/** The payment page of the checkout status; only http(s) addresses pass. */
export function paymentLink(status: { payment_url?: string | null } | null | undefined): string | null {
  const url = status?.payment_url;
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
}
