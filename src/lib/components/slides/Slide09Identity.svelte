<script lang="ts">
  import type { PortraitArchetypeKey, PortraitFocusPole, PortraitFormatPole, PortraitStance, RankedSong, ReplayReport } from '../../types';
  import { ARCHETYPE_TITLES } from '../../copy/zh';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onOpenFacts?: () => void;
  }

  let { report }: Props = $props();

  const VAGUE = /碰个面|最暗的那格|最亮的那格|接通了/;
  const FORMAT_LABELS: Record<PortraitFormatPole, string> = { album: '偏整张专辑', single: '偏单曲' };
  const STANCE_LABELS: Record<PortraitStance, string> = { archival: '偏旧作', balanced: '新旧并置', fresh: '偏新歌' };
  const FOCUS_LABELS: Record<PortraitFocusPole, string> = { loyal: '较集中', open: '较分散' };

  let flipped = $state(false);

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const shown = $derived(flipped && sideB ? sideB : sideA);
  const hidden = $derived(flipped ? sideA : sideB);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const verdict = $derived(report.portrait.verdict);

  const formatRatio = $derived(verdict.format.base ? verdict.format.ratio : report.artistsAndAlbums.overlapRatio);
  const stance = $derived<PortraitStance>(report.portrait.split.stance ?? report.newVsOld.stance);
  const focusRatio = $derived.by(() => {
    if (verdict.focus.base) return verdict.focus.ratio;
    const counts = new Map<string, number>();
    for (const song of tracks) {
      const key = song.artistName.trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const top = [...counts.values()].sort((a, b) => b - a).slice(0, 5);
    return tracks.length ? top.reduce((sum, count) => sum + count, 0) / tracks.length : 0;
  });
  const focusPct = $derived(Math.round(focusRatio * 100));

  const archetypeKey = $derived.by<PortraitArchetypeKey | null>(() => {
    if (verdict.archetypeKey) return verdict.archetypeKey;
    if (report.summaryCounts.songs < 10) return null;
    const format: PortraitFormatPole = formatRatio >= 0.45 ? 'album' : 'single';
    const focus: PortraitFocusPole = focusRatio >= 0.35 ? 'loyal' : 'open';
    return `${format}-${stance}-${focus}`;
  });

  const title = $derived.by(() => {
    if (verdict.title.trim()) return verdict.title;
    if (archetypeKey) return ARCHETYPE_TITLES[archetypeKey];
    return `《${sideA.name}》的选曲人`;
  });

  const aside = $derived.by(() => {
    if (verdict.aside.trim() && !VAGUE.test(verdict.aside)) return verdict.aside;
    const format = formatRatio >= 0.45 ? '你习惯整张听专辑' : '你更常挑单曲来听';
    const era = stance === 'archival' ? '偏爱经典旧作' : stance === 'fresh' ? '偏爱今年的新歌' : '新歌旧作都在听';
    return `${format}，${era}，前五组艺人占了榜单的 ${focusPct}%。`;
  });

  const chips = $derived.by(() => {
    if (!archetypeKey) return [];
    const [format, era, focus] = archetypeKey.split('-') as [PortraitFormatPole, PortraitStance, PortraitFocusPole];
    return [
      { type: '听歌方式', value: FORMAT_LABELS[format] },
      { type: '新旧偏好', value: STANCE_LABELS[era] },
      { type: '艺人集中度', value: FOCUS_LABELS[focus] },
    ];
  });

  const yearOf = (song: RankedSong) => report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const nameWithYear = (song: RankedSong) => {
    const year = yearOf(song);
    return year > 0 ? `《${song.name}》（${year}）` : `《${song.name}》`;
  };
  const pairing = $derived.by(() => {
    if (!sideB) return null;
    const yearA = yearOf(sideA);
    const yearB = yearOf(sideB);
    const head = `${nameWithYear(sideA)}与${nameWithYear(sideB)}`;
    if (yearA <= 0 || yearB <= 0) return `${head}。`;
    return yearA !== yearB ? `${head}，两首作品相隔 ${Math.abs(yearA - yearB)} 年。` : `${head}，两首同属 ${yearA} 年。`;
  });
  const activeLabel = $derived(flipped && sideB ? `音乐年龄代表 · 单曲 #${sideB.rank}` : `年度单曲 #${sideA.rank}`);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const holdPage = (event: PointerEvent) => event.stopPropagation();
</script>

<article class="slide">
  <header class="persona">
    <p class="kicker">你的 {report.year} 听歌画像</p>
    <h1 class="title">{title}</h1>
    <p class="aside">{aside}</p>
    {#if chips.length}
      <ul class="chips" aria-label="画像依据">
        {#each chips as chip (chip.type)}
          <li class="chip">
            <span class="chip-type">{chip.type}</span>
            <span class="chip-value">{chip.value}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </header>

  <section class="record" aria-label="年度代表双面">
    <p class="section-label">年度代表双面</p>
    <div class="sleeve-row">
      {#if sideB}
        <button
          type="button"
          class="sleeve"
          class:is-flipped={flipped}
          aria-pressed={flipped}
          aria-label={`正在看${activeLabel}：${shown.name}，点按翻面`}
          data-interactive
          onpointerdown={holdPage}
          onclick={() => (flipped = !flipped)}
          use:dropFromRibbon={{ rank: sideA.rank, total: ribbonTotal, hex: sideA.artwork.bgColor }}
        >
          {#if hidden}
            <span class="edge" aria-hidden="true">
              <img src={hidden.artwork.url} alt="" decoding="async" />
            </span>
          {/if}
          <span class="card" aria-hidden="true">
            <span class="face face-a">
              <img src={sideA.artwork.url} alt="" width="220" height="220" decoding="async" />
              <span class="mark tabular">年度单曲 #{sideA.rank}</span>
            </span>
            <span class="face face-b">
              <img src={sideB.artwork.url} alt="" width="220" height="220" decoding="async" />
              <span class="mark tabular">音乐年龄代表 · #{sideB.rank}</span>
            </span>
          </span>
        </button>
      {:else}
        <span class="sleeve is-solo" use:dropFromRibbon={{ rank: sideA.rank, total: ribbonTotal, hex: sideA.artwork.bgColor }}>
          <span class="card">
            <span class="face face-a">
              <img src={sideA.artwork.url} alt={`${sideA.name} 封面`} width="220" height="220" decoding="async" />
              <span class="mark tabular">年度单曲 #{sideA.rank}</span>
            </span>
          </span>
        </span>
      {/if}
    </div>

    <p class="caption" aria-live="polite">
      正在看：<span class="tabular">{activeLabel}</span> · 《{shown.name}》 · {shown.artistName}
    </p>
    {#if pairing}
      <p class="pairing">{pairing}</p>
    {/if}
    {#if sideB}
      <p class="hint">点封面翻面</p>
    {/if}
  </section>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 26px;
  }

  .persona {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .kicker,
  .section-label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.1em;
    color: var(--text-secondary);
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(34px, 10vw, 46px);
    line-height: 1.1;
    letter-spacing: -0.01em;
  }

  .aside {
    margin: 0;
    font-size: 15px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .chips {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 4px 0 0;
    padding: 0;
  }

  .chip {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 5px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 12px;
    background: color-mix(in srgb, var(--bg-elevated) 60%, transparent);
  }

  .chip-type {
    color: var(--text-muted);
  }

  .chip-value {
    color: var(--text-primary);
  }

  .record {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding-top: 18px;
    border-top: 1px solid var(--border);
    text-align: center;
  }

  .section-label {
    align-self: flex-start;
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
    padding: 4px 8px 0 0;
  }

  .sleeve {
    position: relative;
    display: block;
    width: 220px;
    height: 220px;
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
    left: 8px;
    top: 8px;
    padding: 3px 8px;
    border-radius: 2px;
    background: rgba(17, 16, 15, 0.7);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    line-height: 1.3;
    color: #fff;
  }

  .caption {
    max-width: 100%;
    margin: 4px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-primary);
  }

  .pairing {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .hint {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
