<script lang="ts">
  import { onMount } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import { interactions } from '../interactions';
  import { trackPress } from '../ui/track-press';
  import CopyHomeLink from './CopyHomeLink.svelte';

  interface Props {
    wechat: boolean;
    onClose: () => void;
    onContinue: () => void;
  }

  let { wechat, onClose, onContinue }: Props = $props();
  let dialog: HTMLDialogElement;

  onMount(() => {
    const node = dialog;
    if (node.showModal) node.showModal();
    else node.open = true;
    const stop = interactions()?.overlay('browser-guide');
    return () => {
      node.close?.();
      stop?.();
    };
  });
</script>

<dialog bind:this={dialog} aria-labelledby="browser-title" aria-describedby="browser-instructions"
  data-screen="browser-guide" data-surface="dark" oncancel={onClose} {@attach trackPress}>
  <header>
    <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="m16.6 7.4-2.9 6.3-6.3 2.9 2.9-6.3z" stroke-linejoin="round" />
    </svg>
    <button data-action="sheet-close" type="button" aria-label={i18n.t('common.close')} onclick={onClose}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  </header>
  <h2 id="browser-title">{i18n.t('landing.browserHint')}</h2>
  <p id="browser-instructions">{i18n.t(wechat ? 'landing.wechatGuide' : 'landing.browserGuide')}</p>
  <CopyHomeLink primary />
  <button type="button" data-action="connect-here" class="continue" onclick={onContinue}>
    {i18n.t('landing.connectHere')}
  </button>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    z-index: 100;
    margin: auto;
    width: min(356px, calc(100% - 32px));
    max-height: calc(100dvh - 32px);
    overflow: auto;
    pointer-events: auto;
    padding: 16px 22px 12px;
    border: 0;
    border-radius: 32px;
    background: #202022;
    color: #fbfaf8;
    font-family: var(--font-ui);
    text-align: left;
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 60%);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 12px 0 10px;
    font-size: 23px;
    line-height: 1.25;
    text-wrap: balance;
  }

  p {
    margin: 0 0 24px;
    color: #d2d1d5;
    font-size: 16px;
    line-height: 1.55;
    text-wrap: pretty;
  }

  button {
    display: grid;
    place-items: center;
    min-width: 44px;
    min-height: 44px;
    border: 0;
    border-radius: 999px;
    background: rgb(255 255 255 / 7%);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .continue {
    margin-top: 6px;
    width: 100%;
    background: transparent;
    font-size: 15px;
  }
</style>
