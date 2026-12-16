<script lang="ts">
  interface Props {
    leftColor: string;
    rightColor: string;
    dragging?: boolean;
    velocity?: number;
    seamPercent?: number;
  }

  let { leftColor, rightColor, dragging = false, velocity = 0, seamPercent = 50 }: Props = $props();
</script>

<span
  class="lens-handle lg-surface lg-pill"
  class:is-dragging={dragging}
  style={`--lens-left: ${leftColor}; --lens-right: ${rightColor}; --lens-v: ${velocity.toFixed(3)}; --lens-seam: ${seamPercent.toFixed(2)}%`}
  aria-hidden="true"
>
  <svg viewBox="0 0 24 24" width="18" height="18">
    <path
      d="M9.5 7.5L5 12l4.5 4.5M14.5 7.5L19 12l-4.5 4.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</span>

<style>
  .lens-handle {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 34px;
    height: 48px;
    border-radius: 999px;
    color: #fff;
    transform: translate3d(-50%, -50%, 0);
    transition: transform 180ms var(--ease-tactile);
    pointer-events: none;
  }

  .lens-handle.is-dragging {
    transform: translate3d(-50%, -50%, 0) scale(1.1);
  }
</style>
