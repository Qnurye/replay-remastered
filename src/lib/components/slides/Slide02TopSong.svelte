<script lang="ts">
  import type { PreviewPlayerSnapshot, ReplayReport } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';

  interface Props {
    report: ReplayReport;
    player: PreviewPlayerController;
  }

  let { report, player }: Props = $props();

  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  $effect(() => player.subscribe((next) => (snapshot = { ...next })));

  const song = $derived(report.topSong);
  const isActive = $derived(snapshot.activeSongId === song.id);
  const isPlaying = $derived(isActive && snapshot.isPlaying);
  const duration = $derived(snapshot.duration > 0 ? snapshot.duration : 30);
  const currentTime = $derived(isActive ? Math.min(snapshot.currentTime, duration) : 0);
  const progress = $derived((currentTime / duration) * 100);
  const sourceLabel = $derived.by(() => {
    if (isActive && snapshot.mode === 'synth') return '本地合成预览';
    if (isActive && snapshot.mode === 'audio') return 'Apple Music 试听片段';
    return song.previewUrl ? 'Apple Music 试听片段' : '本地合成预览';
  });

  const clock = (seconds: number) => {
    const whole = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  };

  function seek(event: Event) {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    player.seek(value);
  }
</script>

<article class="slide">
  <p class="kicker">年度第一首歌</p>

  <figure class="hero">
    <img
      src={song.artwork.url}
      alt={`${song.albumName} 封面`}
      width="600"
      height="600"
      decoding="async"
    />
  </figure>

  <header class="title-block">
    <h1 class="title">{song.name}</h1>
    <p class="artist">{song.artistName}</p>
  </header>

  <dl class="facts">
    <div>
      <dt>专辑</dt>
      <dd>{song.albumName}</dd>
    </div>
    <div>
      <dt>发行</dt>
      <dd class="tabular">{song.releaseYear}</dd>
    </div>
    {#if song.genreNames.length > 0}
      <div>
        <dt>流派</dt>
        <dd>{song.genreNames.slice(0, 2).join(' / ')}</dd>
      </div>
    {/if}
  </dl>

  <p class="judgment">{song.judgment}</p>

  <section class="player" aria-label="30 秒试听">
    <button
      type="button"
      class="play"
      aria-pressed={isPlaying}
      aria-label={isPlaying ? '暂停试听' : '播放 30 秒试听'}
      onclick={() => player.toggle(song)}
    >
      {#if isPlaying}
        <span class="glyph-pause" aria-hidden="true"><span></span><span></span></span>
      {:else}
        <span class="glyph-play" aria-hidden="true"></span>
      {/if}
    </button>

    <div class="track">
      <input
        class="scrubber"
        type="range"
        min="0"
        max={duration}
        step="0.1"
        value={currentTime}
        disabled={!isActive}
        style={`--progress: ${progress}%`}
        aria-label="试听进度"
        oninput={seek}
      />
      <div class="readout">
        <span class="tabular">{clock(currentTime)} / {clock(duration)}</span>
        <span class="source">{sourceLabel}</span>
      </div>
    </div>
  </section>

  <a class="external" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
    在 Apple Music 中打开
  </a>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .hero {
    margin: 0;
    aspect-ratio: 1;
    border: 1px solid var(--border);
    box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.55);
    background: var(--bg-elevated);
  }

  .hero img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(32px, 9vw, 42px);
    line-height: 1.08;
    letter-spacing: -0.01em;
  }

  .artist {
    margin: 6px 0 0;
    font-size: 16px;
    color: var(--text-secondary);
  }

  .facts {
    display: grid;
    grid-template-columns: 1fr auto auto;
    gap: 16px;
    margin: 0;
    padding: 10px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .facts dt {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .facts dd {
    margin: 3px 0 0;
    font-size: 13px;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .facts div:first-child {
    min-width: 0;
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .player {
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 14px;
    align-items: center;
  }

  .play {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid var(--text-secondary);
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    transition:
      background-color 200ms ease,
      border-color 200ms ease;
  }

  .play:hover,
  .play:focus-visible {
    border-color: var(--text-primary);
    background: var(--bg-subtle);
    outline: none;
  }

  .glyph-play {
    width: 0;
    height: 0;
    margin-left: 3px;
    border-top: 7px solid transparent;
    border-bottom: 7px solid transparent;
    border-left: 11px solid var(--text-primary);
  }

  .glyph-pause {
    display: flex;
    gap: 4px;
  }

  .glyph-pause span {
    width: 3px;
    height: 13px;
    background: var(--text-primary);
  }

  .track {
    min-width: 0;
  }

  .scrubber {
    -webkit-appearance: none;
    appearance: none;
    display: block;
    width: 100%;
    height: 14px;
    margin: 0;
    background: linear-gradient(
        to right,
        var(--accent) 0,
        var(--accent) var(--progress),
        var(--border) var(--progress),
        var(--border) 100%
      )
      center / 100% 1px no-repeat;
    cursor: pointer;
  }

  .scrubber:disabled {
    cursor: default;
  }

  .scrubber::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 0;
    background: var(--text-primary);
  }

  .scrubber::-moz-range-thumb {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 0;
    background: var(--text-primary);
  }

  .scrubber:disabled::-webkit-slider-thumb {
    background: var(--text-muted);
  }

  .scrubber:disabled::-moz-range-thumb {
    background: var(--text-muted);
  }

  .readout {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 6px;
    font-size: 11px;
    color: var(--text-muted);
  }

  .source {
    font-family: var(--font-ui);
    letter-spacing: 0.04em;
  }

  .external {
    align-self: flex-start;
    padding-bottom: 2px;
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
    transition:
      color 200ms ease,
      border-color 200ms ease;
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }
</style>
