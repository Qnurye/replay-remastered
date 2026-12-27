<script lang="ts">
  import { mountCoverRibbon } from '../landing/ribbon-client';
  import type { RibbonCover } from '../landing/ribbon-artwork';

  interface Props {
    covers?: readonly RibbonCover[];
    anchor?: HTMLElement;
    surface?: HTMLElement;
    headline?: HTMLElement;
    christmas: boolean;
    reducedMotion?: boolean;
    covered: boolean;
  }

  let { covers, anchor, surface, headline, christmas, covered, reducedMotion = false }: Props = $props();

  let host = $state<HTMLDivElement>();
  let ribbon = $state.raw<ReturnType<typeof mountCoverRibbon>>();

  $effect(() => {
    if (!host || !surface || !headline) return;
    const mounted = mountCoverRibbon(host, { covers, anchor, surface, headline, animated: !reducedMotion });
    ribbon = mounted;
    return mounted.destroy;
  });

  $effect(() => ribbon?.setCovered(covered));
  $effect(() => ribbon?.setLights(christmas));
</script>

<div bind:this={host} class="cover-ribbon" aria-hidden="true"></div>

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
