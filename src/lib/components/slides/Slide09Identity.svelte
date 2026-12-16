<script lang="ts">
  import type { PortraitArchetypeKey, PortraitFocusPole, PortraitFormatPole, PortraitStance, RankedSong, ReplayReport } from '../../types';
  import { ARCHETYPE_TITLES } from '../../copy/zh';
  import { heroCover } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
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
  const VERBOSE_TAIL =
    /\s*[(\[（【][^()\[\]（）【】]*(?:recording|recorded|remaster|version|edition|live|mono|stereo|mix|take|录音|版|重制|现场)[^()\[\]（）【】]*[)\]）】]\s*$/i;
  const DASH_TAIL = /\s+[-–—]\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|live|mono|stereo|single version|radio edit)\b.*$/i;

  function compactTitle(title: string) {
    let next = title.trim();
    for (let pass = 0; pass < 3; pass += 1) {
      const stripped = next.replace(VERBOSE_TAIL, '').replace(DASH_TAIL, '').trim();
      if (!stripped || stripped === next) break;
      next = stripped;
    }
    return next || title;
  }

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

  const aside = $derived.by<string[]>(() => {
    if (verdict.aside.trim() && !VAGUE.test(verdict.aside)) return [verdict.aside];
    const format = formatRatio >= 0.45 ? '整张听专辑' : '常挑单曲';
    const era = stance === 'archival' ? '偏爱旧作' : stance === 'fresh' ? '偏爱新歌' : '新旧都听';
    return [format, era, `前五组艺人占 ${focusPct}%`];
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
  const shownYear = $derived(yearOf(shown));
  const span = $derived.by(() => {
    if (!sideB) return null;
    const yearA = yearOf(sideA);
    const yearB = yearOf(sideB);
    if (yearA <= 0 || yearB <= 0) return null;
    return { yearA, yearB, gap: Math.abs(yearA - yearB) };
  });
  const activeLabel = $derived(flipped && sideB ? `音乐年龄代表单曲 #${sideB.rank}` : `年度单曲 #${sideA.rank}`);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const holdPage = (event: PointerEvent) => event.stopPropagation();
</script>

<article class="slide">
  <header class="persona">
    <p class="kicker">你的 {report.year} 听歌画像</p>
    <h1 class="title">{title}</h1>
    {#if !chips.length}
      <p class="aside">
        {#each aside as part, index (index)}
          <span>{part}</span>
        {/each}
      </p>
    {/if}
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
          use:heroCover={{
            key: shown.artwork.url,
            artworkUrl: shown.artwork.url,
            rank: shown.rank,
            total: ribbonTotal,
            hex: shown.artwork.bgColor,
          }}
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
              <span class="mark tabular">音乐年龄代表 #{sideB.rank}</span>
            </span>
          </span>
        </button>
      {:else}
        <span
          class="sleeve is-solo"
          use:heroCover={{
            key: shown.artwork.url,
            artworkUrl: shown.artwork.url,
            rank: shown.rank,
            total: ribbonTotal,
            hex: shown.artwork.bgColor,
          }}
        >
          <span class="card">
            <span class="face face-a">
              <img src={sideA.artwork.url} alt={`${sideA.name} 封面`} width="220" height="220" decoding="async" />
              <span class="mark tabular">年度单曲 #{sideA.rank}</span>
            </span>
          </span>
        </span>
      {/if}
    </div>

    <div class="readout" aria-live="polite">
      <p class="readout-title">
        <span class="rank-pill tabular">#{shown.rank}</span>
        <span class="readout-name" title={shown.name}>{compactTitle(shown.name)}</span>
      </p>
      <p class="readout-meta tabular">
        <span class="readout-artist">{shown.artistName}</span>
        {#if shownYear > 0}
          <span class="readout-year">{shownYear}</span>
        {/if}
        {#if sideB}
          <button
            type="button"
            class="flip"
            aria-label="翻面"
            data-interactive
            onpointerdown={holdPage}
            onclick={() => (flipped = !flipped)}
            use:liquidGlass={{ variant: 'pill' }}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M3 6.5A5 5 0 0 1 12.2 4.3M13 9.5A5 5 0 0 1 3.8 11.7M12.6 1.8v2.9H9.7M3.4 14.2v-2.9h2.9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>翻面</span>
          </button>
        {/if}
      </p>
    </div>
    {#if span}
      <p
        class="span tabular"
        aria-label={span.gap ? `${span.yearA} 与 ${span.yearB}，相隔 ${span.gap} 年` : `两首同属 ${span.yearA} 年`}
        use:liquidGlass={{ variant: 'pill' }}
      >
        <span class="span-years">{span.yearA}<span class="span-arrow" aria-hidden="true"><svg viewBox="0 0 18 10" width="16" height="9"><path d="M1 5h16M4 2L1 5l3 3M14 2l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" /></svg></span>{span.yearB}</span>
        {#if span.gap}
          <span class="span-gap">相隔 {span.gap} 年</span>
        {/if}
      </p>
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
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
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
  }

  .edge::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.2);
    pointer-events: none;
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

  .readout {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    width: 100%;
    min-width: 0;
    margin-top: 4px;
  }

  .readout p {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    white-space: nowrap;
  }

  .rank-pill {
    flex: none;
    margin-top: 1px;
    padding: 1px 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .readout p.readout-title {
    align-items: flex-start;
    white-space: normal;
  }

  .readout-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    text-align: center;
    font-size: 15px;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .readout-meta {
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .readout-artist {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .readout-year {
    flex: none;
  }

  .flip {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font: inherit;
    font-weight: 500;
    letter-spacing: 0.06em;
    color: var(--text-primary);
    cursor: pointer;
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .flip:active {
    transform: scale(0.95);
  }

  .flip:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .span {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 6px 14px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 12px;
    white-space: nowrap;
    background: transparent;
  }

  .span-years {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--text-primary);
  }

  .span-arrow {
    color: var(--text-muted);
  }

  .span-gap {
    color: var(--text-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
