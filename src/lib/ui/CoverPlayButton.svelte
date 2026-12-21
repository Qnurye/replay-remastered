<script lang="ts">
  import { liquidGlass } from './liquid-glass';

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
    use:liquidGlass={{ variant: 'pill', backdrop: 'artwork', radius: 999, blur: 6, tint: 18, strength: 14 }}
  ></button>
{:else}
  <span
    class="play-glyph"
    class:is-playing={playing}
    class:is-sm={size === 'sm'}
    aria-hidden="true"
    use:liquidGlass={{ variant: 'pill', backdrop: 'artwork', radius: 999, blur: 6, tint: 18, strength: 14 }}
  ></span>
{/if}

<style>
  .play-glyph {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 3;
    color: var(--lg-ink);
    --glass-filter: blur(18px) saturate(135%);
    --glass-shadow:
      inset 0 0.5px 0 rgba(255, 255, 255, 0.42),
      0 4px 14px rgba(0, 0, 0, 0.34);
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--glass-fill);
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

  .play-glyph.is-button:hover,
  .play-glyph.is-button:focus-visible {
    transform: scale(1.06);
  }

  .play-glyph.is-button:active {
    transform: scale(0.94);
  }

  .play-glyph.is-button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .play-glyph::before {
    content: '';
    position: absolute;
    z-index: 1;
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

  .play-glyph.is-playing::before {
    top: 14px;
    left: 15px;
    width: 3px;
    height: 12px;
    border: 0;
    background: currentColor;
    box-shadow: 7px 0 0 currentColor;
  }

  .play-glyph.is-sm.is-playing::before {
    top: 11px;
    left: 11.5px;
    width: 2.5px;
    height: 10px;
    box-shadow: 6px 0 0 currentColor;
  }
</style>
