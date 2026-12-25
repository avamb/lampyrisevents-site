/**
 * The site's ONE consent instance. This site ASKS: nothing is tracked until the visitor presses Accept.
 * The kit's own trackingAllowed() is notice mode (on until declined), so it is replaced here: only a stored
 * "granted" of the current version allows tracking; no choice, an old version or any error means no.
 */
import { createConsent, type ConsentApi } from 'arena-site-kit/scripts/consent';

/** Bump when the banner text changes: an older choice is asked again. */
const kit = createConsent({ cookie: 'lp_consent', event: 'lp:consent', version: '2026-12-25' });

function readConsent() {
  try {
    return kit.readConsent();
  } catch {
    return null; // no cookie access
  }
}

export const consent: ConsentApi = {
  ...kit,
  readConsent,
  trackingAllowed: () => readConsent()?.granted === true,
};

/** The banner's buttons: stores the choice and tells the page. A grant that could not be stored counts as declined. */
export function chooseConsent(granted: boolean): void {
  try {
    consent.writeConsent(granted);
  } catch {
    /* no cookie access: nothing is stored, so nothing is allowed */
  }
  window.dispatchEvent(new CustomEvent(consent.event, { detail: { granted: granted && consent.trackingAllowed() } }));
}
