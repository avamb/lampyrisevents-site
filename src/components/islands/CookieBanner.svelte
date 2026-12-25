<script lang="ts">
  /**
   * Cookie question: analytics and advertising are OFF until the visitor presses Accept (one shared
   * choice, cookie lp_consent). The banner is a bar at the bottom: both buttons look the same and are visible
   * without scrolling at 320 px. Any element with [data-lp-cookie-settings] reopens it, also after a choice.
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
  let bar = $state<HTMLElement>();

  onMount(() => {
    open = consent.readConsent() === null;
    const reopen = async () => {
      open = true;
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
  }
</script>

{#if open}
  <div class="cn-bar" role="dialog" tabindex="-1" bind:this={bar} aria-label={label}>
    <div class="cn-bar__container">
      <span class="cn-bar__text">{text}</span>
      <span class="cn-bar__buttons">
        <button type="button" class="cn-bar__button" onclick={() => choose(true)}>{accept}</button>
        <button type="button" class="cn-bar__button" onclick={() => choose(false)}>{decline}</button>
      </span>
    </div>
  </div>
{/if}
