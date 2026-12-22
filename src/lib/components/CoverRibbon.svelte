<script lang="ts">
  import { mountCoverRibbon } from '../landing/ribbon-client';

  interface Props {
    anchor?: HTMLElement;
    surface?: HTMLElement;
    headline?: HTMLElement;
    reducedMotion?: boolean;
    covered: boolean;
  }

  let { anchor, surface, headline, covered, reducedMotion = false }: Props = $props();

  let host = $state<HTMLDivElement>();
  let ribbon = $state.raw<ReturnType<typeof mountCoverRibbon>>();

  $effect(() => {
    if (!host || !surface || !headline) return;
    const mounted = mountCoverRibbon(host, { anchor, surface, headline, animated: !reducedMotion });
    ribbon = mounted;
    return mounted.destroy;
  });

  $effect(() => ribbon?.setCovered(covered));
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
