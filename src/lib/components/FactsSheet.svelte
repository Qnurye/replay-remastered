<script lang="ts">
  import type { FactsSheetSection, TierBEnrichment } from '../types';

  interface Props {
    open: boolean;
    sections: FactsSheetSection[];
    tierB?: TierBEnrichment;
    onClose: () => void;
    onOpenTierB?: () => void;
  }

  let { open, sections, onClose }: Props = $props();
</script>

{#if open}
  <div class="facts-stub" role="dialog" aria-modal="true" aria-label="怎么算的">
    <button type="button" onclick={onClose}>关闭</button>
    {#each sections as section (section.title)}
      <section>
        <h3>{section.title}</h3>
      </section>
    {/each}
  </div>
{/if}
