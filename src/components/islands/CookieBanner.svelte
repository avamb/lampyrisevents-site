<script lang="ts">
  /**
   * Cookie question: analytics and advertising are OFF until the visitor presses Accept (one shared
   * choice, cookie lp_consent). The banner is a bar at the bottom: both buttons look the same and are visible
   * without scrolling at 320 px. Any element with [data-lp-cookie-settings] reopens it, also after a choice: then it
   * shows even over an open checkout sheet, Escape closes it without a choice, and focus returns to that element.
   */
  import { onMount, tick } from 'svelte';
  import { chooseConsent, consent } from '../../scripts/consent.ts';

  interface Props {
    text: string;
    accept: string;
    decline: string;
    label: string;
  }
  let { text, accept, decline, label }: Props = $props();
  let open = $state(false);
  let reopened = $state(false);
  let bar = $state<HTMLElement>();
  let opener: HTMLElement | null = null;

  onMount(() => {
    open = consent.readConsent() === null;
    const reopen = async (e: Event) => {
      opener = e.currentTarget as HTMLElement;
      open = reopened = true;
      await tick();
      bar?.focus({ preventScroll: true });
    };
    const els = document.querySelectorAll('[data-lp-cookie-settings]');
    els.forEach((el) => el.addEventListener('click', reopen));
    return () => els.forEach((el) => el.removeEventListener('click', reopen));
  });

  function choose(granted: boolean) {
    chooseConsent(granted);
    open = false;
    leave();
  }

  function leave() {
    reopened = false;
    opener?.focus({ preventScroll: true });
    opener = null;
  }

  /** Escape is not an answer: a question that has none stays open. */
  function onEscape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !reopened) return;
    e.stopPropagation(); // the bar is on top: a menu or a checkout sheet below it stays
    open = consent.readConsent() === null;
    leave();
  }
</script>

<svelte:window onkeydowncapture={onEscape} />

{#if open}
  <div class="cn-bar" class:cn-bar--reopened={reopened} role="dialog" tabindex="-1" bind:this={bar} aria-label={label}>
    <div class="cn-bar__container">
      <span class="cn-bar__text">{text}</span>
      <span class="cn-bar__buttons">
        <button type="button" class="cn-bar__button" onclick={() => choose(true)}>{accept}</button>
        <button type="button" class="cn-bar__button" onclick={() => choose(false)}>{decline}</button>
      </span>
    </div>
  </div>
{/if}
