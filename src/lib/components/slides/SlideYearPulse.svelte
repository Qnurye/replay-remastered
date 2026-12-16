<script lang="ts">
  import type { MonthlyHighlight, RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { liquidGlass, type LiquidGlassActionOptions } from '../../ui/liquid-glass';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const RETURNING_ARTIST_LIMIT = 4;
  const ROTATION_LIMIT = 4;
  const LABEL_LIMIT = 3;
  const LABEL_STACK = 3;
  const ORIGIN_LIMIT = 4;

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  const pulse = $derived(report.portrait.pulse);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const totalTracks = $derived(tracks.length || report.summaryCounts.songs);
  const ribbonTotal = $derived(report.colorRibbon.length || tracks.length);

  const months = $derived([...pulse.monthly].sort((a, b) => a.month - b.month));
  const showMonths = $derived(months.length >= 2);
  const signals = $derived(pulse.signals);
  const showSignals = $derived(signals.ratingsAvailable || signals.libraryAvailable);
  const previous = $derived(pulse.previousYear);
  const rotation = $derived(pulse.recentRotation.slice(0, ROTATION_LIMIT));
  const craft = $derived(report.portrait.craft);
  const labels = $derived(craft.labels.slice(0, LABEL_LIMIT));
  const origins = $derived(craft.origins.slice(0, ORIGIN_LIMIT));
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const qualities = $derived.by(() => {
    const { trackedCount, hiResCount, losslessCount, atmosCount } = craft.audioQuality;
    if (trackedCount <= 0) return [];
    return [
      { key: 'hires', label: '高解析无损', count: hiResCount },
      { key: 'lossless', label: '无损', count: losslessCount },
      { key: 'atmos', label: '空间音频', count: atmosCount },
    ]
      .filter((entry) => entry.count > 0)
      .map((entry) => ({ ...entry, share: percent(entry.count / trackedCount) }));
  });
  const chronicle = $derived(
    craft.multiYear.length >= 2
      ? [...craft.multiYear]
          .sort((a, b) => a.year - b.year)
          .map((entry) => ({ year: entry.year, name: entry.topArtistName ?? entry.topSongName ?? null }))
      : [],
  );
  const showCraft = $derived(labels.length > 0 || origins.length > 0 || qualities.length > 0 || chronicle.length > 0);
  const isEmpty = $derived(!showMonths && !showSignals && !previous && rotation.length === 0 && !showCraft);

  const defaultMonth = $derived(
    [...months].reverse().find((entry) => entry.topSong)?.month ?? months[months.length - 1]?.month ?? null,
  );
  let pickedMonth = $state<number | null>(null);
  let touched = $state(false);
  let scrubbing = false;

  const activeMonth = $derived<MonthlyHighlight | undefined>(
    months.find((entry) => entry.month === (pickedMonth ?? defaultMonth)),
  );

  function annualMatch(song: MonthlyHighlight['topSong']): RankedSong | null {
    if (!song) return null;
    return (
      tracks.find((track) => track.id === song.id) ??
      tracks.find(
        (track) =>
          canonical(track.name) === canonical(song.name) && canonical(track.artistName) === canonical(song.artistName),
      ) ??
      null
    );
  }

  const activeMatch = $derived(annualMatch(activeMonth?.topSong));
  const distinctLeaders = $derived(
    new Set(months.filter((entry) => entry.topSong).map((entry) => canonical(`${entry.topSong!.name}|${entry.topSong!.artistName}`))).size,
  );

  const unloved = $derived(signals.ratingsAvailable ? trackAt(report, signals.highestUnlovedRank) : null);
  const returningArtists = $derived(previous ? previous.returningArtists.slice(0, RETURNING_ARTIST_LIMIT) : []);

  const fallbackLine = $derived.by(() => {
    if (showMonths) {
      const filled = months.filter((entry) => entry.topSong).length;
      if (filled > 1 && distinctLeaders === 1) return `${filled} 个月的单曲第一，都是同一首歌。`;
      if (filled > 0) return `${filled} 个月里，有 ${distinctLeaders} 首歌轮流当过当月单曲第一。`;
    }
    if (previous) return `和 ${previous.year} 年相比，有 ${previous.returningArtists.length} 位艺人连续两年上榜。`;
    if (signals.ratingsAvailable) return `年度前 ${totalTracks} 首里，你点了喜欢的有 ${signals.lovedRanks.length} 首。`;
    if (signals.libraryAvailable) return `年度前 ${totalTracks} 首里，有 ${signals.inLibraryRanks.length} 首收进了资料库。`;
    if (rotation.length) {
      const ranked = rotation.filter((item) => item.inAnnualRank !== null).length;
      return `最近常听的 ${rotation.length} 首里，有 ${ranked} 首也在年度榜上。`;
    }
    return 'Apple Music 这次没有返回月度、喜欢或最近播放的记录。';
  });

  const cue = $derived(cueFor(report, 'year-pulse'));
  const line = $derived(cue?.line ?? fallbackLine);
  const proof = $derived(cue?.proof ?? null);

  function pickMonth(month: number) {
    touched = true;
    pickedMonth = month;
  }

  function monthAt(x: number, y: number): number | null {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-month]');
    const value = target ? Number(target.dataset.month) : NaN;
    return Number.isFinite(value) ? value : null;
  }

  function handlePointerDown(event: PointerEvent) {
    event.stopPropagation();
    scrubbing = true;
  }

  function handlePointerMove(event: PointerEvent) {
    if (!scrubbing) return;
    const month = monthAt(event.clientX, event.clientY);
    if (month !== null && month !== activeMonth?.month) pickMonth(month);
  }

  function endScrub() {
    scrubbing = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!activeMonth || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    event.stopPropagation();
    const index = months.findIndex((entry) => entry.month === activeMonth.month);
    const next = months[Math.max(0, Math.min(months.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))];
    if (!next) return;
    pickMonth(next.month);
    const node = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-month="${next.month}"]`);
    node?.focus();
  }

  const stop = (event: Event) => event.stopPropagation();

  function nestedGlass(node: HTMLElement, options: LiquidGlassActionOptions) {
    let mounted: ReturnType<typeof liquidGlass> | null = null;
    const frame = requestAnimationFrame(() => (mounted = liquidGlass(node, options)));
    return {
      destroy() {
        cancelAnimationFrame(frame);
        mounted?.destroy();
      },
    };
  }
</script>

{#snippet arrow()}
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
  </svg>
{/snippet}

<article class="slide">
  <section class="copy">
    <p class="kicker">{report.year} 年的延伸轨迹</p>
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  {#if showMonths}
    <section class="block" aria-labelledby="pulse-months">
      <h2 class="label" id="pulse-months">逐月第一</h2>
      <div
        class="months"
        role="radiogroup"
        aria-label="选择月份"
        tabindex="-1"
        data-interactive
        onpointerdown={handlePointerDown}
        onpointermove={handlePointerMove}
        onpointerup={endScrub}
        onpointercancel={endScrub}
        onpointerleave={endScrub}
        onkeydown={handleKeydown}
      >
        {#each months as entry (entry.month)}
          {@const isActive = entry.month === activeMonth?.month}
          <button
            type="button"
            class="month"
            class:is-active={isActive}
            class:is-empty={!entry.topSong}
            role="radio"
            aria-checked={isActive}
            aria-label={entry.topSong ? `${entry.month} 月单曲第一，${entry.topSong.name}` : `${entry.month} 月暂无单曲记录`}
            tabindex={isActive ? 0 : -1}
            data-month={entry.month}
            data-interactive
            onclick={() => pickMonth(entry.month)}
          >
            {#if entry.topSong}
              <img
                class="month-cover"
                src={entry.topSong.artwork.url}
                alt=""
                width="48"
                height="48"
                loading="lazy"
                decoding="async"
                draggable="false"
                style={`background: ${normalizeHex(entry.topSong.artwork.bgColor)}`}
              />
            {:else}
              <span class="month-cover month-swatch" aria-hidden="true"></span>
            {/if}
            <span class="month-label tabular">{entry.month}月</span>
          </button>
        {/each}
      </div>

      {#if activeMonth}
        {#key activeMonth.month}
          <div class="readout" aria-live="polite" use:liquidGlass={{ variant: 'card', radius: 16, tint: 20, blur: 6 }}>
            {#if activeMonth.topSong}
              {@const song = activeMonth.topSong}
              <img
                class="readout-cover"
                src={song.artwork.url}
                alt={`${song.albumName} 封面`}
                width="56"
                height="56"
                decoding="async"
                style={`background: ${normalizeHex(song.artwork.bgColor)}`}
                use:dropFromRibbon={{
                  rank: activeMatch?.rank ?? 1,
                  total: ribbonTotal,
                  hex: song.artwork.bgColor,
                  disabled: touched || !activeMatch,
                }}
              />
              <div class="readout-text">
                <span class="type">{activeMonth.month} 月单曲第一</span>
                <span class="value">《{song.name}》</span>
                <span class="meta">
                  <span class="meta-artist">{song.artistName}</span>
                  {#if activeMatch}
                    <span class="badge tabular">年度 #{activeMatch.rank}</span>
                  {/if}
                </span>
              </div>
              <a
                class="readout-link"
                href={song.appleMusicUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`在 Apple Music 打开《${song.name}》`}
                data-interactive
                onpointerdown={stop}
                use:nestedGlass={{ variant: 'pill' }}
              >
                {@render arrow()}
                <span>Apple Music</span>
              </a>
            {:else if activeMonth.topArtist}
              <span class="readout-cover month-swatch" aria-hidden="true"></span>
              <div class="readout-text">
                <span class="type">{activeMonth.month} 月艺人第一</span>
                <span class="value">{activeMonth.topArtist.name}</span>
              </div>
            {:else}
              <span class="readout-cover month-swatch" aria-hidden="true"></span>
              <div class="readout-text">
                <span class="type">{activeMonth.month} 月</span>
                <span class="value">这个月没有单曲记录</span>
              </div>
            {/if}
          </div>
        {/key}
      {/if}
    </section>
  {/if}

  {#if showSignals}
    <section class="block" aria-labelledby="pulse-signals">
      <h2 class="label" id="pulse-signals">喜欢与资料库</h2>
      <div class="card">
        <dl class="stats">
          {#if signals.ratingsAvailable}
            <div class="stat">
              <dt class="type">点了喜欢</dt>
              <dd class="stat-value tabular">{signals.lovedRanks.length} / {totalTracks} 首</dd>
            </div>
          {/if}
          {#if signals.libraryAvailable}
            <div class="stat">
              <dt class="type">已收进资料库</dt>
              <dd class="stat-value tabular">{signals.inLibraryRanks.length} / {totalTracks} 首</dd>
            </div>
          {/if}
        </dl>
        {#if unloved}
          <a
            class="row highlight"
            href={unloved.appleMusicUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-interactive
            onpointerdown={stop}
          >
            <img
              class="thumb"
              src={unloved.artwork.url}
              alt=""
              width="40"
              height="40"
              loading="lazy"
              decoding="async"
              style={`background: ${normalizeHex(unloved.artwork.bgColor)}`}
            />
            <span class="row-text">
              <span class="row-head">
                <span class="type">还没点喜欢的最高名次</span>
                <span class="badge tabular">年度 #{unloved.rank}</span>
              </span>
              <span class="row-title">《{unloved.name}》</span>
              <span class="row-meta">{unloved.artistName}</span>
            </span>
          </a>
        {/if}
      </div>
    </section>
  {/if}

  {#if previous}
    <section class="block" aria-labelledby="pulse-previous">
      <h2 class="label" id="pulse-previous">对比 {previous.year} 年</h2>
      <div class="card">
        <dl class="stats">
          <div class="stat">
            <dt class="type">连庄单曲</dt>
            <dd class="stat-value tabular">{previous.returningSongRanks.length} 首</dd>
          </div>
          <div class="stat">
            <dt class="type">连庄艺人</dt>
            <dd class="stat-value tabular">{previous.returningArtists.length} 位</dd>
          </div>
        </dl>
        {#if returningArtists.length}
          <div class="familiar">
            <span class="type">老熟人：</span>
            <ul class="pills">
              {#each returningArtists as name (name)}
                <li class="pill">{name}</li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if previous.highestNewArtist}
          <p class="newcomer">
            <span class="type">今年新上榜最高艺人</span>
            <span class="newcomer-name">{previous.highestNewArtist}</span>
          </p>
        {/if}
      </div>
    </section>
  {/if}

  {#if rotation.length}
    <section class="block" aria-labelledby="pulse-rotation">
      <h2 class="label" id="pulse-rotation">最近正在循环</h2>
      <ul class="rotation">
        {#each rotation as item (item.id)}
          <li>
            <a
              class="row"
              href={item.appleMusicUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-interactive
              onpointerdown={stop}
            >
              <img
                class="thumb"
                src={item.artwork.url}
                alt=""
                width="40"
                height="40"
                loading="lazy"
                decoding="async"
                style={`background: ${normalizeHex(item.artwork.bgColor)}`}
              />
              <span class="row-text">
                <span class="row-title">{item.name}</span>
                <span class="row-meta">{item.artistName}</span>
              </span>
              <span class="badge tabular" class:is-outside={item.inAnnualRank === null}>
                {item.inAnnualRank !== null ? `年度 #${item.inAnnualRank}` : `未进今年前 ${totalTracks}`}
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if labels.length}
    <section class="block" aria-labelledby="pulse-labels">
      <h2 class="label" id="pulse-labels">唱片厂牌</h2>
      <ol class="labels">
        {#each labels as label, index (label.name)}
          {@const stack = label.artworks.slice(0, LABEL_STACK)}
          <li class="label-row">
            <span class="label-rank tabular">{String(index + 1).padStart(2, '0')}</span>
            <span class="stack" aria-hidden="true">
              {#each stack as url, layer}
                <img class="stack-cover" src={url} alt="" width="36" height="36" loading="lazy" decoding="async" style={`--layer: ${layer}`} />
              {:else}
                <span class="stack-cover month-swatch"></span>
              {/each}
            </span>
            <span class="label-name">{label.name}</span>
            <span class="label-count tabular">{label.count} 项</span>
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if origins.length}
    <section class="block" aria-labelledby="pulse-origins">
      <h2 class="label label-icon" id="pulse-origins">
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.1" />
          <path d="M2 8h12M8 2c1.8 1.7 2.7 3.7 2.7 6S9.8 12.3 8 14M8 2C6.2 3.7 5.3 5.7 5.3 8s.9 4.3 2.7 6" fill="none" stroke="currentColor" stroke-width="1.1" />
        </svg>
        录音产地
      </h2>
      <div class="origin-bar" aria-hidden="true">
        {#each origins as origin, index (origin.code)}
          <span class="origin-segment" style={`flex-grow: ${Math.max(origin.share, 0.02)}; --tone: ${index}`}></span>
        {/each}
      </div>
      <ul class="origins">
        {#each origins as origin, index (origin.code)}
          <li class="origin" style={`--tone: ${index}`}>
            <span class="origin-key" aria-hidden="true"></span>
            <span class="origin-name">{origin.name}</span>
            <span class="origin-share tabular">{percent(origin.share)}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if qualities.length}
    <section class="block" aria-labelledby="pulse-quality">
      <h2 class="label" id="pulse-quality">音质规格</h2>
      <ul class="qualities" style={`--quality-count: ${qualities.length}`}>
        {#each qualities as quality (quality.key)}
          <li class="quality">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              {#if quality.key === 'atmos'}
                <circle cx="10" cy="10" r="2" fill="currentColor" />
                <path d="M6 6.5a5 5 0 0 0 0 7M14 6.5a5 5 0 0 1 0 7M3.5 4a8.5 8.5 0 0 0 0 12M16.5 4a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
              {:else if quality.key === 'hires'}
                <path d="M2.5 10h2l1.5-5 2.5 10 2.5-12 2.5 12 1.5-5h2.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
              {:else}
                <path d="M2.5 10c1.6-4 3.4-4 5 0s3.4 4 5 0 3.4-4 5 0" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
              {/if}
            </svg>
            <span class="quality-share tabular">{quality.share}</span>
            <span class="type">{quality.label}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if chronicle.length}
    <section class="block" aria-labelledby="pulse-chronicle">
      <h2 class="label" id="pulse-chronicle">历年编年史</h2>
      <ol class="chronicle">
        {#each chronicle as entry (entry.year)}
          <li class="era" class:is-current={entry.year === report.year}>
            <span class="era-year tabular">{entry.year}</span>
            <span class="era-track" aria-hidden="true">
              <span class="era-node"></span>
              <span class="era-line"></span>
            </span>
            <span class="era-name">{entry.name ?? '暂无记录'}</span>
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if isEmpty}
    <p class="empty">月度榜、喜欢标记和最近播放都需要连接 Apple Music 后才有数据。</p>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 24px;
    min-width: 0;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 28px;
    line-height: 1.2;
    text-wrap: balance;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .block {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .label {
    margin: 0;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .type {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .months {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    outline: none;
  }

  .month {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: 44px;
    padding: 4px 2px 5px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: none;
    cursor: pointer;
    transition:
      border-color var(--dur-micro) ease,
      background-color var(--dur-micro) ease;
  }

  .month:hover,
  .month:focus-visible {
    background: var(--bg-subtle);
    outline: none;
  }

  .month.is-active {
    border-color: var(--text-primary);
    background: var(--bg-subtle);
  }

  .month-cover {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    border-radius: 2px;
    object-fit: cover;
    pointer-events: none;
  }

  .month-swatch {
    background: var(--bg-elevated);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .month.is-empty .month-label {
    color: var(--text-muted);
  }

  .month-label {
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 1;
    color: var(--text-secondary);
  }

  .month.is-active .month-label {
    color: var(--text-primary);
  }

  .readout {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    padding: 10px 12px 10px 10px;
    border: 0;
    border-radius: 16px;
    background: transparent;
    animation: reveal 260ms var(--ease-editorial);
  }

  @keyframes reveal {
    from {
      opacity: 0;
      transform: translate3d(0, 4px, 0);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  .readout-cover {
    display: block;
    width: 56px;
    height: 56px;
    border-radius: 3px;
    object-fit: cover;
    box-shadow: 0 10px 22px -12px rgba(0, 0, 0, 0.6);
  }

  .readout-text,
  .row-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .value {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 16px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    min-width: 0;
  }

  .meta-artist {
    min-width: 0;
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
  }

  .readout-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 34px;
    padding: 0 12px 0 10px;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    white-space: nowrap;
    color: var(--text-primary);
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .readout-link:active {
    transform: scale(0.95);
  }

  .readout-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .badge {
    flex-shrink: 0;
    padding: 1px 7px;
    border: 1px solid color-mix(in srgb, var(--text-primary) 36%, transparent);
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.04em;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .badge.is-outside {
    border-color: var(--border);
    color: var(--text-muted);
  }

  .card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    overflow: hidden;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    margin: 0;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
  }

  .stat + .stat {
    border-left: 1px solid var(--border);
  }

  .stat-value {
    margin: 0;
    font-family: var(--font-display);
    font-size: 22px;
    line-height: 1.1;
    color: var(--text-primary);
  }

  .row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 8px 0;
    color: var(--text-primary);
  }

  .row:hover,
  .row:focus-visible {
    background: var(--bg-subtle);
    outline: none;
  }

  .highlight {
    grid-template-columns: 40px minmax(0, 1fr);
    padding: 10px 14px;
    border-top: 1px solid var(--border);
  }

  .thumb {
    display: block;
    width: 40px;
    height: 40px;
    border-radius: 2px;
    object-fit: cover;
  }

  .row-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }

  .row-title,
  .row-meta {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
  }

  .row-title {
    font-size: 14px;
    line-height: 1.35;
    color: var(--text-primary);
  }

  .row-meta {
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-secondary);
  }

  .familiar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 10px 14px;
    border-top: 1px solid var(--border);
  }

  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .pill {
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 3px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 12px;
    color: var(--text-primary);
  }

  .newcomer {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    margin: 0;
    padding: 10px 14px;
    border-top: 1px solid var(--border);
    overflow-wrap: anywhere;
  }

  .newcomer-name {
    font-size: 13px;
    color: var(--text-primary);
  }

  .rotation {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rotation li + li {
    border-top: 1px solid var(--border);
  }

  .label-icon {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .labels {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .label-row {
    display: grid;
    grid-template-columns: 18px auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 6px 0;
  }

  .label-row + .label-row {
    border-top: 1px solid var(--border);
  }

  .label-rank {
    font-family: var(--font-ui);
    font-size: 10px;
    color: var(--text-muted);
  }

  .stack {
    position: relative;
    width: 60px;
    height: 36px;
  }

  .stack-cover {
    position: absolute;
    top: 0;
    left: calc(var(--layer, 0) * 12px);
    z-index: calc(10 - var(--layer, 0));
    display: block;
    width: 36px;
    height: 36px;
    border-radius: 2px;
    object-fit: cover;
    box-shadow:
      0 0 0 1px var(--bg),
      4px 0 10px -4px rgba(0, 0, 0, 0.6);
  }

  .label-name {
    min-width: 0;
    font-size: 14px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .label-count {
    font-family: var(--font-ui);
    font-size: 11px;
    white-space: nowrap;
    color: var(--text-secondary);
  }

  .origin-bar {
    display: flex;
    gap: 2px;
    height: 8px;
    overflow: hidden;
    border-radius: 999px;
  }

  .origin-segment,
  .origin-key {
    background: color-mix(in srgb, var(--text-primary) calc(88% - var(--tone) * 20%), transparent);
  }

  .origin-segment {
    flex-basis: 0;
    min-width: 4px;
  }

  .origins {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .origin {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .origin-key {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .origin-name {
    color: var(--text-primary);
  }

  .origin-share {
    font-family: var(--font-ui);
    font-size: 11px;
  }

  .qualities {
    display: grid;
    grid-template-columns: repeat(var(--quality-count), minmax(0, 1fr));
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .quality {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-secondary);
  }

  .quality-share {
    font-family: var(--font-display);
    font-size: 22px;
    line-height: 1.1;
    color: var(--text-primary);
  }

  .chronicle {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .era {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding-right: 8px;
  }

  .era-year {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }

  .era-track {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-right: -8px;
  }

  .era-node {
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border: 1px solid var(--text-secondary);
    border-radius: 50%;
    background: var(--bg);
  }

  .era-line {
    flex: 1;
    height: 1px;
    margin-right: 4px;
    background: var(--border);
  }

  .era:last-child .era-line {
    visibility: hidden;
  }

  .era.is-current .era-year {
    color: var(--text-primary);
  }

  .era.is-current .era-node {
    border-color: var(--text-primary);
    background: var(--text-primary);
  }

  .era-name {
    font-size: 13px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .empty {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .readout {
      animation: none;
    }

    .month {
      transition: none;
    }
  }
</style>
