<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    headline: string;
    children: Snippet<[string]>;
  }

  let { headline, children }: Props = $props();
  const headingId = $props.id();
</script>

<article class="slide">
  <h1 id={headingId}>{headline}</h1>
  {@render children(headingId)}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    min-height: 72svh;
    gap: clamp(24px, 5dvh, 44px);
    -webkit-tap-highlight-color: transparent;
  }

  h1 {
    align-self: center;
    min-width: 0;
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--display-weight, 400);
    font-size: clamp(26px, 8vw, 37px);
    line-height: 1.2;
    letter-spacing: var(--display-tracking, -0.015em);
    color: var(--text-primary);
    text-wrap: balance;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  @media (max-width: 719px) {
    h1 {
      text-align: center;
    }
  }

  @media (min-width: 720px) {
    .slide {
      min-height: 0;
    }
  }
</style>
