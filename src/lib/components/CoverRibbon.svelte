<script lang="ts">
  import { landingCovers } from '../landing/covers';
  import { mountCoverRibbon } from '../landing/cover-ribbon';

  interface Props {
    anchor?: HTMLElement;
    surface?: HTMLElement;
    headline?: HTMLElement;
    reducedMotion?: boolean;
  }

  let { anchor, surface, headline, reducedMotion = false }: Props = $props();

  let canvas = $state<HTMLCanvasElement>();

  function pageRect(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    return new DOMRect(rect.x + window.scrollX, rect.y + window.scrollY, rect.width, rect.height);
  }

  $effect(() => {
    if (!canvas || !surface || !headline) return;
    return mountCoverRibbon(canvas, {
      covers: landingCovers,
      anchor: () => anchor && pageRect(anchor),
      surface,
      headline,
      animated: !reducedMotion,
    });
  });
</script>

<canvas bind:this={canvas} class="cover-ribbon" aria-hidden="true"></canvas>

<style>
  .cover-ribbon {
    position: fixed;
    top: 0;
    left: 0;
    z-index: -1;
    width: 100%;
    height: 100lvh;
    pointer-events: none;
  }
</style>
