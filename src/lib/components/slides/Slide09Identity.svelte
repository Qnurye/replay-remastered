<script lang="ts">
  import type { PortraitArchetypeKey, ReplayReport } from '../../types';
  import { ARCHETYPE_TITLES } from '../../copy/zh';
  import { resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onOpenFacts?: () => void;
  }

  let { report, onOpenFacts }: Props = $props();

  let flipped = $state(false);

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const shown = $derived(flipped && sideB ? sideB : sideA);
  const hidden = $derived(flipped ? sideA : sideB);

  const title = $derived.by(() => {
    const { verdict } = report.portrait;
    if (verdict.title.trim()) return verdict.title;
    if (report.summaryCounts.songs < 10) return `《${sideA.name}》的选曲人`;
    const format = report.artistsAndAlbums.overlapRatio >= 0.45 ? 'album' : 'single';
    const focusAxis = report.identity.axes.find((axis) => axis.id === 'focus');
    const focus = focusAxis && focusAxis.score >= 0.35 ? 'loyal' : 'open';
    const key: PortraitArchetypeKey = `${format}-${report.newVsOld.stance}-${focus}`;
    return ARCHETYPE_TITLES[key];
  });

  const aside = $derived.by(() => {
    const { verdict } = report.portrait;
    if (verdict.aside.trim()) return verdict.aside;
    if (!sideB) return `只有 A 面，《${sideA.name}》。`;
    const gap = Math.abs(sideA.releaseYear - sideB.releaseYear);
    return gap ? `两面相隔 ${gap} 年。` : `两面同年，相隔 ${Math.abs(sideB.rank - sideA.rank)} 名。`;
  });
</script>

<article class="slide">
  <div class="sleeve-row">
    {#if sideB}
      <button
        type="button"
        class="sleeve"
        class:is-flipped={flipped}
        aria-pressed={flipped}
        aria-label={`${flipped ? 'B' : 'A'} 面：${shown.name}，点按翻面`}
        data-interactive
        onclick={() => (flipped = !flipped)}
      >
        {#if hidden}
          <span class="edge" aria-hidden="true">
            <img src={hidden.artwork.url} alt="" decoding="async" />
          </span>
        {/if}
        <span class="card" aria-hidden="true">
          <span class="face face-a">
            <img src={sideA.artwork.url} alt="" width="240" height="240" decoding="async" />
            <span class="mark">A</span>
          </span>
          <span class="face face-b">
            <img src={sideB.artwork.url} alt="" width="240" height="240" decoding="async" />
            <span class="mark">B</span>
          </span>
        </span>
      </button>
    {:else}
      <span class="sleeve is-solo">
        <span class="card">
          <span class="face face-a">
            <img src={sideA.artwork.url} alt={`${sideA.name} 封面`} width="240" height="240" decoding="async" />
            <span class="mark">A</span>
          </span>
        </span>
      </span>
    {/if}
  </div>

  <p class="caption tabular" aria-live="polite">#{shown.rank} {shown.name} · {shown.artistName}</p>

  <h1 class="title">{title}</h1>
  <p class="aside">{aside}</p>

  <button type="button" class="facts" onclick={() => onOpenFacts?.()}>怎么算的</button>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    text-align: center;
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
    padding: 8px 8px 0 0;
  }

  .sleeve {
    position: relative;
    display: block;
    width: 240px;
    height: 240px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    perspective: 1100px;
  }

  .sleeve.is-solo {
    cursor: default;
  }

  .sleeve:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 6px;
  }

  .edge {
    position: absolute;
    inset: 0;
    transform: translateX(8px);
    overflow: hidden;
    filter: brightness(0.8);
  }

  .edge img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .card {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
    transition: transform 720ms var(--ease-editorial);
  }

  .sleeve.is-flipped .card {
    transform: rotateY(180deg);
  }

  .face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    box-shadow: 0 26px 52px -26px rgba(0, 0, 0, 0.6);
  }

  .face img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .face-b {
    transform: rotateY(180deg);
  }

  .mark {
    position: absolute;
    left: 10px;
    top: 10px;
    padding: 2px 8px;
    border-radius: 2px;
    background: rgba(17, 16, 15, 0.56);
    font-family: var(--font-display);
    font-size: 16px;
    line-height: 1.2;
    color: #fff;
  }

  .caption {
    max-width: 100%;
    margin: 0;
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .title {
    margin: 8px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(38px, 11vw, 50px);
    line-height: 1.08;
    letter-spacing: -0.01em;
  }

  .aside {
    margin: 0;
    font-size: 15px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .facts {
    margin-top: 10px;
    padding: 2px 0;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--text-secondary);
    text-decoration: underline;
    text-underline-offset: 4px;
    cursor: pointer;
  }

  .facts:hover,
  .facts:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
