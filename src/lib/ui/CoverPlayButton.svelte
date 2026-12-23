<script lang="ts">
  import GlassLens from './GlassLens.svelte';

  interface Props {
    playing: boolean;
    ariaLabel?: string;
    size?: 'sm' | 'md';
    interactive?: boolean;
    onToggle?: (event: MouseEvent) => void;
  }

  let { playing, ariaLabel, size = 'md', interactive = false, onToggle }: Props = $props();

  function handleClick(event: MouseEvent) {
    event.stopPropagation();
    onToggle?.(event);
  }

  function stopPointer(event: PointerEvent) {
    event.stopPropagation();
  }
</script>

{#if interactive}
  <button
    data-action="preview-toggle"
    type="button"
    class="play-glyph is-button"
    class:is-playing={playing}
    class:is-sm={size === 'sm'}
    aria-pressed={playing}
    aria-label={ariaLabel}
    data-interactive
    data-page-swipe
    onpointerdown={stopPointer}
    onclick={handleClick}
  >
    <GlassLens backdrop="artwork" />
  </button>
{:else}
  <span
    class="play-glyph"
    class:is-playing={playing}
    class:is-sm={size === 'sm'}
    aria-hidden="true"
  >
    <GlassLens backdrop="artwork" />
  </span>
{/if}

<style>
  .play-glyph {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 3;
    color: var(--lg-ink);
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    transition: opacity 180ms var(--ease-glass-rise), transform 200ms var(--ease-tactile, ease), var(--glass-color-transition);
  }

  :global([data-cover-moving]) .play-glyph {
    opacity: 0;
    transition: none;
  }

  .play-glyph.is-sm {
    right: 8px;
    bottom: 8px;
    width: 32px;
    height: 32px;
  }

  .play-glyph.is-button {
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .play-glyph.is-button:hover,
    :global(button:hover) > .play-glyph {
      transform: scale(1.04);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .play-glyph.is-button:active,
    :global(button:active) > .play-glyph {
      transform: scale(1.1);
      transition: transform var(--dur-glass-rise) var(--ease-glass-rise);
    }
  }

  .play-glyph.is-button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .play-glyph::before,
  .play-glyph::after {
    content: '';
    position: absolute;
    z-index: 1;
    transition: opacity 120ms ease;
    pointer-events: none;
  }

  .play-glyph::before {
    top: 14px;
    left: 16px;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
    border-left: 10px solid currentColor;
  }

  .play-glyph.is-sm::before {
    top: 11px;
    left: 13px;
    border-top: 5px solid transparent;
    border-bottom: 5px solid transparent;
    border-left: 8px solid currentColor;
  }

  .play-glyph.is-playing::before,
  .play-glyph:not(.is-playing)::after {
    opacity: 0;
  }

  .play-glyph::after {
    top: 14px;
    left: 15px;
    width: 3px;
    height: 12px;
    background: currentColor;
    box-shadow: 7px 0 0 currentColor;
  }

  .play-glyph.is-sm::after {
    top: 11px;
    left: 11.5px;
    width: 2.5px;
    height: 10px;
    box-shadow: 6px 0 0 currentColor;
  }
</style>
