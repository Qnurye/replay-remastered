<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    headline: string;
    note?: string;
    hideNote?: boolean;
    children: Snippet<[string]>;
  }

  let { headline, note, hideNote = false, children }: Props = $props();
  const headingId = $props.id();
</script>

<article class="slide">
  <header>
    <h1 id={headingId}>{headline}</h1>
    {#if note}
      <p aria-hidden={hideNote}>{note}</p>
    {/if}
  </header>
  {@render children(headingId)}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    min-height: 72svh;
    gap: var(--insight-gap, clamp(24px, 5dvh, 44px));
    -webkit-tap-highlight-color: transparent;
  }

  header {
    align-self: center;
    min-width: 0;
  }

  p {
    margin: 0.6em 0 0;
    text-align: center;
    text-wrap: balance;
    font: 400 clamp(13px, 1.7dvh, 15px) / 1.45 var(--font-ui);
    color: color-mix(in srgb, var(--text-primary) 78%, transparent);
    transition: opacity 160ms var(--ease-editorial);
  }

  p[aria-hidden='true'] {
    opacity: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    p {
      transition: none;
    }
  }

  h1 {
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
