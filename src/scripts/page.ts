/**
 * The ONE script of Base.astro: header menu, consent effects, GA4 and Meta pixel. Loaded from <head> on every page.
 * One entry on purpose: Astro's compiler numbers several <script> blocks of a component in reverse, so in the built
 * site each block loads the code of another one, and a block behind a condition takes the wrong code away with it.
 */
import './menu.ts';
import { startTracking } from 'arena-site-kit/scripts/tracking';
import { startConsentEffects } from './consent-effects.ts';
import { consent } from './consent.ts';

startConsentEffects(consent);
// Never on the personal pages (order status, my tickets). Elsewhere only after Accept: on that very page, or on load
// when the choice is stored. The ids are data attributes of <body>; empty ones load nothing. No GTM.
if (document.body.dataset.personal === undefined) startTracking({ consent });
