<script lang="ts">
  import { onMount } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import { interactions } from '../interactions';
  import type { ReportAction } from '../metrics';
  import type { SlideId } from '../types';
  import { beginExport, canNativeShareFiles, sharePosterBlob } from './share';

  interface Props {
    screen: SlideId;
    blob: Blob;
    fileName: string;
    label: string;
    onReportAction: (action: ReportAction) => void;
    onClose: () => void;
  }

  let { screen, blob, fileName, label, onReportAction, onClose }: Props = $props();
  let dialog: HTMLDialogElement;
  let url = $state<string>();
  let sharing = $state(false);
  let failed = $state(false);
  const canShare = $derived(canNativeShareFiles(blob));

  onMount(() => {
    const image = URL.createObjectURL(blob);
    url = image;
    dialog.showModal();
    const stop = interactions()?.overlay('poster-preview');
    return () => {
      stop?.();
      URL.revokeObjectURL(image);
    };
  });

  function download() {
    const finish = beginExport('save', screen, 'preview', onReportAction);
    finish('download');
    onReportAction('poster_save');
  }

  async function share() {
    if (sharing) return;
    sharing = true;
    const finish = beginExport('share', screen, 'preview', onReportAction);
    const result = await sharePosterBlob(blob, fileName, i18n.t('app.title'), 'preview');
    finish(result.method);
    sharing = false;
    failed = result.method === 'failed' || result.method === 'preview';
    if (result.method === 'failed') {
      onReportAction({ event: 'poster_export_error', stage: result.stage, ...result.details });
    }
    if (result.method === 'web-share') {
      onReportAction('poster_share');
      dialog.close();
    }
  }
</script>

<dialog bind:this={dialog} aria-label={i18n.t('slide10.save')} onclose={onClose} data-interactive>
  <button type="button" class="close" data-action="poster-close" aria-label={i18n.t('common.close')} onclick={() => dialog.close()}>
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <path d="M6 6l12 12m0-12L6 18" />
    </svg>
  </button>
  <div class="picture">
    <img src={url} alt={label} width="1080" height="1920" />
  </div>
  <p>{i18n.t('slide10.holdToSave')}</p>
  <div class="actions">
    <a data-action="poster-save" href={url} download={fileName} onclick={download}>
      {i18n.t('slide10.download')}
    </a>
    {#if canShare}
      <button type="button" data-action="poster-share" disabled={sharing} onclick={share}>
        {i18n.t(failed ? 'common.retry' : 'slide10.share')}
      </button>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: 100%;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    border: 0;
    padding: calc(env(safe-area-inset-top) + 6px) max(12px, env(safe-area-inset-right))
      calc(env(safe-area-inset-bottom) + 12px) max(12px, env(safe-area-inset-left));
    background: #000;
    color: #fff;
    font: 500 15px/1.4 var(--font-ui);
  }

  dialog[open] {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    gap: 10px;
    text-align: center;
  }

  .picture {
    display: grid;
    place-items: center;
    container-type: size;
  }

  img {
    width: min(100cqw, 56.25cqh, 1080px);
    height: auto;
    -webkit-touch-callout: default;
  }

  p {
    margin: 0;
  }

  .actions {
    display: flex;
    gap: 12px;
    justify-content: center;
  }

  button, a {
    display: grid;
    place-items: center;
    min-height: 44px;
    border: 0;
    border-radius: 99px;
    padding: 0 20px;
    background: #242424;
  }

  .close {
    justify-self: end;
    width: 44px;
    padding: 0;
  }

  .actions button {
    color: #111;
    background: white;
  }

  @media (orientation: landscape) and (max-height: 500px) {
    dialog[open] {
      grid-template-columns: 36% 1fr;
      grid-template-rows: auto 1fr 1fr;
    }

    .picture { grid-area: 1 / 1 / -1 / 2; }
    p { align-self: end; }
    .actions { align-self: start; }
    .actions > * { padding-inline: 14px; }
  }
</style>
