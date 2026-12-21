<script lang="ts">
  import { glassLighting } from './liquid-glass';

  let { artwork, active = true }: { artwork?: string; active?: boolean } = $props();

  function light(node: HTMLElement) {
    if (active) return glassLighting(node, 'artwork');
  }
</script>

<span
  aria-hidden="true"
  class="cover-glass"
  class:is-clear={!artwork}
  style:--sleeve-image={active && artwork ? `url(${JSON.stringify(artwork)})` : undefined}
  {@attach light}
></span>

<style>
  .cover-glass {
    position: absolute;
    inset: 0;
    display: block;
    pointer-events: none;
    border-radius: inherit;
    overflow: hidden;
    background:
      var(--lg-spec),
      linear-gradient(124deg, rgba(255, 255, 255, 0.14), transparent 28%, transparent 68%, rgba(255, 255, 255, 0.035) 93%, transparent);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.48),
      inset 0 -1px 0 rgba(255, 255, 255, 0.24),
      inset 0 0 0 0.65px rgba(255, 255, 255, 0.22),
      inset 0 0 3px 1px rgba(0, 0, 0, 0.15);
  }

  .cover-glass::before,
  .cover-glass::after {
    position: absolute;
    inset: 0;
    content: '';
    padding: 1.25px;
    background: var(--lg-rim);
    border-radius: inherit;
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
  }

  .cover-glass::before {
    inset: 1px;
    border-radius: inherit;
    background: var(--sleeve-image, none) center / 104% 104% no-repeat;
    filter: saturate(1.32) brightness(1.12);
    opacity: 0.72;
    padding: clamp(2px, 1.4%, 4px);
  }

  .is-clear::before {
    -webkit-backdrop-filter: saturate(148%) blur(1px);
    backdrop-filter: saturate(148%) blur(1px);
    filter: none;
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
    .cover-glass {
      display: none;
    }
  }
</style>
