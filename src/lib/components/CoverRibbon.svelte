<script lang="ts">
  import { landingCovers } from '../landing/covers';
  import { mountCoverRibbon } from '../landing/cover-ribbon';

  interface Props {
    anchor?: HTMLElement;
    reducedMotion?: boolean;
  }

  let { anchor, reducedMotion = false }: Props = $props();

  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    if (!canvas) return;
    return mountCoverRibbon(canvas, {
      covers: landingCovers,
      anchor: () => anchor?.getBoundingClientRect(),
      animated: !reducedMotion,
    });
  });
</script>

<canvas bind:this={canvas} class="cover-ribbon" aria-hidden="true"></canvas>

<style>
  .cover-ribbon {
    position: fixed;
    inset: 0;
    z-index: -1;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
