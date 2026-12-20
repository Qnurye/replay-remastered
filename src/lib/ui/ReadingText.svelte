<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import { paragraphTail, readingUnits } from '../i18n/typography';

  let { text }: { text: string } = $props();
  const copy = $derived(i18n.isZh ? readingUnits(text) : text);
  const tail = $derived(i18n.isZh ? paragraphTail(copy) : '');
</script>

{copy.slice(0, copy.length - tail.length)}{#if tail}<span data-reading-tail>{tail}</span>{/if}

<style>
  span {
    white-space: nowrap;
  }
</style>
