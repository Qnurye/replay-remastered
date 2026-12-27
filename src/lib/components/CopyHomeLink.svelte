<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import { COPY_PATH } from '../season';
  import GlassLens from '../ui/GlassLens.svelte';

  let { primary = false }: { primary?: boolean } = $props();
  let copied = $state(false);
  let manual = $state(false);
  const link = location.origin + COPY_PATH;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      manual = true;
    }
  }
</script>

{#if manual}
  <label>
    {i18n.t('edge.copyManually')}
    <input readonly value={link} onfocus={event => event.currentTarget.select()} onclick={event => event.currentTarget.select()} />
  </label>
{:else}
  <button data-action="copy-link" type="button" class:primary onclick={copy}>
    {#if primary}
      <GlassLens tone="light" prominent />
    {:else}
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={copied ? 'M4 12l5 5L20 6' : 'M10 14a4 4 0 0 0 5.7 0l3.6-3.6a4 4 0 0 0-5.7-5.7L12.4 6M14 10a4 4 0 0 0-5.7 0l-3.6 3.6a4 4 0 0 0 5.7 5.7l1.2-1.3'} />
      </svg>
    {/if}
    <span aria-live="polite">{i18n.t(copied ? 'edge.copied' : 'edge.copyHome')}</span>
  </button>
{/if}

<style>
  button {
    position: relative;
    isolation: isolate;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 15px;
    color: inherit;
    cursor: pointer;
  }

  button:not(.primary) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--text-secondary);
    font-size: 14px;
  }

  .primary {
    width: 100%;
    min-height: 50px;
    padding: 8px 16px;
    border-radius: 999px;
    color: var(--lg-ink);
    font-size: 16px;
    font-weight: 500;
  }

  label {
    display: grid;
    gap: 6px;
    margin-top: 12px;
    font-size: 14px;
  }

  input {
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--border, #ffffff30);
    border-radius: 10px;
    background: #0002;
    font-size: 16px;
    color: inherit;
    user-select: text;
    -webkit-user-select: text;
  }
</style>
