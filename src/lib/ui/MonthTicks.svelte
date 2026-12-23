<script lang="ts">
  import { i18n } from '../i18n/store.svelte';

  interface Props {
    at: (month: number) => number;
  }

  let { at }: Props = $props();
  const months = [0, 3, 6, 9];
</script>

<div class="ticks" aria-hidden="true">
  {#each months as month (month)}
    {@const x = at(month)}
    <span class="tick" class:start={x < 0.02} style:left={`${(x * 100).toFixed(3)}%`}>
      {i18n.month(month + 1)}
    </span>
  {/each}
</div>

<style>
  .ticks {
    position: relative;
    height: 16px;
    margin-top: 8px;
  }

  .tick {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 16px;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: var(--text-muted);
  }

  .start {
    transform: none;
  }
</style>
