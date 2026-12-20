<script lang="ts">
  import { i18n } from '../i18n/store.svelte';

  const measuring = import.meta.env.VITE_ENABLE_COUNTERS === 'true';
</script>

<div class="disclosure">
  <p>{i18n.t('landing.data')}</p>
  {#if measuring}
    <p>{i18n.t('landing.counts')}</p>
  {/if}
  <p>{i18n.t('privacy.independent')}</p>
  <p lang="en">Apple and Apple Music are trademarks of Apple Inc., registered in the U.S. and other countries.</p>
</div>

<style>
  .disclosure {
    margin: 0 6px;
    font-size: 15px;
    line-height: 1.6;
    color: var(--text-secondary);
  }

  .disclosure p:last-child {
    color: var(--text-muted);
    font-size: 12px;
  }
</style>
