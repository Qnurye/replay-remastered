<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import GlassLens from '../ui/GlassLens.svelte';

  let { primary = false }: { primary?: boolean } = $props();
  let copied = $state(false);
  let manual = $state(false);
  const link = location.origin + '/';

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
    {#if primary}<GlassLens tone="light" prominent />{/if}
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
    text-decoration: underline;
    text-underline-offset: 4px;
    cursor: pointer;
  }

  .primary {
    width: 100%;
    min-height: 50px;
    padding: 8px 16px;
    border-radius: 999px;
    color: var(--lg-ink);
    font-size: 16px;
    font-weight: 500;
    text-decoration: none;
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
