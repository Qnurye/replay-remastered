<script lang="ts">
  import type { PreviewPlayerSnapshot, RankedAlbum, RankedArtist, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { i18n } from '../../i18n/store.svelte';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, player, onTintOverride }: Props = $props();

  const PX_PER_RECORD = 44;
  const DRAG_SLOP = 10;
  const VISIBLE_RADIUS = 5;

  let expanded = $state<'artists' | 'albums' | null>(null);
  let selection = $state<{ kind: 'album'; id: string } | { kind: 'artist'; id: string } | null>(null);
  let fanHover = $state(false);
  let crateMode = $state(false);
  let cratePos = $state(0);
  let crateDragging = $state(false);
  let stageWidth = $state(360);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  let drag: { pointerId: number; startX: number; startY: number; startPos: number; claimed: boolean } | null = null;
  let shelfNode = $state<HTMLElement>();

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const albums = $derived(report.artistsAndAlbums.albums);
  const artists = $derived(report.artistsAndAlbums.artists);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const matchIndex = (song: RankedSong, pool: RankedAlbum[]) =>
    pool.findIndex((album) =>
      song.albumId
        ? album.id === song.albumId
        : canonical(album.name) === canonical(song.albumName) && canonical(album.artistName) === canonical(song.artistName),
    );

  const overlap = $derived.by(() => {
    const { overlap: computed } = report.portrait;
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
    if (computed.eligible.length) {
      const counts = computed.byAlbum.map((entry) => ({ albumRank: entry.albumRank, songs: resolve(entry.songRanks) }));
      return { counts, misses: resolve(computed.misses), hits: resolve(computed.hits) };
    }
    const pool = albums.slice(0, 10);
    const eligible = tracks.slice(0, 50);
    const counts = pool.map((album) => ({ albumRank: album.rank, songs: [] as RankedSong[] }));
    const misses: RankedSong[] = [];
    const hits: RankedSong[] = [];
    for (const song of eligible) {
      const index = matchIndex(song, pool);
      if (index < 0) misses.push(song);
      else {
        counts[index].songs.push(song);
        hits.push(song);
      }
    }
    return { counts, misses, hits };
  });

  const eligiblePool = $derived(tracks.slice(0, report.portrait.overlap.eligible.length || 50));

  const selectedAlbum = $derived<RankedAlbum | undefined>(
    selection?.kind === 'album' ? albums.find((a) => a.id === selection?.id) ?? albums[0] : albums[0],
  );
  const selectedArtist = $derived<RankedArtist | undefined>(
    selection?.kind === 'artist' ? artists.find((a) => a.id === selection?.id) : undefined,
  );
  const isArtistFocus = $derived(Boolean(selectedArtist));

  const spines = $derived.by<RankedSong[]>(() => {
    if (selectedArtist) {
      const artistKey = canonical(selectedArtist.name);
      return eligiblePool.filter((song) => canonical(song.artistName) === artistKey);
    }
    if (!selectedAlbum) return [];
    const fromOverlap = overlap.counts.find((entry) => entry.albumRank === selectedAlbum.rank)?.songs;
    if (fromOverlap && fromOverlap.length > 0) return fromOverlap;
    const albumKey = canonical(selectedAlbum.name);
    const artistKey = canonical(selectedAlbum.artistName);
    return eligiblePool.filter(
      (song) =>
        (song.albumId && song.albumId === selectedAlbum.id) ||
        (canonical(song.albumName) === albumKey && canonical(song.artistName) === artistKey),
    );
  });

  const outlier = $derived(!selection && overlap.misses.length === 1 && overlap.hits.length > 1 ? overlap.misses[0] : null);
  const eligibleCount = $derived(report.portrait.overlap.eligible.length || Math.min(50, tracks.length));
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const crateLast = $derived(Math.max(0, spines.length - 1));
  const crateCenter = $derived(Math.min(crateLast, Math.max(0, Math.round(cratePos))));
  const focusedTrack = $derived<RankedSong | undefined>(spines[crateCenter] ?? spines[0]);

  const heroArtwork = $derived(
    crateMode && focusedTrack
      ? focusedTrack.artwork
      : selectedArtist
        ? spines[0]?.artwork ?? selectedArtist.artwork
        : selectedAlbum?.artwork ?? tracks[0]?.artwork,
  );

  const heroTitle = $derived(
    selectedArtist ? selectedArtist.name : selectedAlbum ? i18n.quote(selectedAlbum.name) : '',
  );
  const heroMetaArtist = $derived(selectedArtist ? '' : selectedAlbum?.artistName ?? '');
  const heroRecordLabel = $derived(selectedArtist ? '' : selectedAlbum?.recordLabel ?? '');
  const kicker = $derived(
    selectedArtist
      ? i18n.t('slide04.artistKicker', { base: eligibleCount })
      : i18n.t('slide04.kicker', { base: eligibleCount }),
  );
  const countUnit = $derived(i18n.t('slide04.countUnit'));
  const appleMusic = $derived(i18n.t('common.appleMusic'));

  const canPreviewTrack = (song: RankedSong | undefined) =>
    Boolean(player && song && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)));

  const isTrackPlaying = (song: RankedSong | undefined) =>
    Boolean(song && snapshot.activeSongId === song.id && snapshot.isPlaying);

  const trackProgress = (song: RankedSong | undefined) =>
    song && snapshot.activeSongId === song.id && snapshot.duration > 0
      ? Math.min(1, snapshot.currentTime / snapshot.duration)
      : 0;

  const sleeveSize = $derived(Math.min(196, Math.round(stageWidth * 0.54)));
  const visibleIndices = $derived.by(() => {
    const indices: number[] = [];
    for (let i = Math.max(0, crateCenter - VISIBLE_RADIUS); i <= Math.min(crateLast, crateCenter + VISIBLE_RADIUS); i += 1) {
      indices.push(i);
    }
    return indices;
  });

  $effect(() => {
    if (heroArtwork) onTintOverride?.(buildSlidePalette(heroArtwork));
  });

  $effect(() => () => onTintOverride?.(null));

  function selectAlbum(album: RankedAlbum) {
    selection = { kind: 'album', id: album.id };
    cratePos = 0;
    fanHover = false;
  }

  function selectArtist(artist: RankedArtist) {
    selection = { kind: 'artist', id: artist.id };
    cratePos = 0;
    fanHover = false;
  }

  function toggle(panel: 'artists' | 'albums') {
    expanded = expanded === panel ? null : panel;
  }

  function clampCrate(value: number) {
    return Math.min(crateLast, Math.max(0, value));
  }

  function placement(index: number) {
    const offset = index - cratePos;
    const abs = Math.abs(offset);
    const side = Math.sign(offset);
    const near = Math.min(1, abs);
    const far = Math.max(0, abs - 1);
    const translateX = side * (near * 134 + far * 40 + Math.sin(near * Math.PI) * 14);
    const translateZ = abs < 1 ? (1 - abs) * 28 - abs * 56 : -56 - far * 16;
    const rotateY = -side * near * 48;
    const scale = abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04);
    const zIndex = 100 - Math.round(abs * 12);
    const shade = Math.min(0.65, near * 0.34 + far * 0.06);
    const fade = Math.max(0, Math.min(1, VISIBLE_RADIUS + 0.5 - abs));
    const lit = Math.max(0, 1 - abs * 1.15);
    return `transform: translate3d(${translateX.toFixed(2)}px, 0, ${translateZ.toFixed(2)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)}); z-index: ${zIndex}; opacity: ${fade.toFixed(3)}; --shade: ${shade.toFixed(3)}; --lit: ${lit.toFixed(3)}`;
  }

  function stageDown(event: PointerEvent) {
    if (spines.length <= 1) return;
    if ((event.target as Element | null)?.closest('button.play-glyph')) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPos: crateMode ? cratePos : 0,
      claimed: false,
    };
  }

  function stageMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.claimed) {
      if (Math.abs(dx) < DRAG_SLOP) return;
      if (Math.abs(dx) < Math.abs(dy)) {
        drag = null;
        return;
      }
      drag.claimed = true;
      drag.startX = event.clientX;
      crateMode = true;
      crateDragging = true;
      shelfNode?.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    cratePos = clampCrate(drag.startPos - (event.clientX - drag.startX) / PX_PER_RECORD);
  }

  function stageUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const claimed = drag.claimed;
    drag = null;
    if (shelfNode?.hasPointerCapture(event.pointerId)) shelfNode.releasePointerCapture(event.pointerId);
    crateDragging = false;
    if (claimed) {
      cratePos = clampCrate(Math.round(cratePos));
    }
  }

  function stageCancel(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    crateDragging = false;
    if (shelfNode?.hasPointerCapture(event.pointerId)) shelfNode.releasePointerCapture(event.pointerId);
    cratePos = clampCrate(Math.round(cratePos));
  }

  function handleFanTap(index: number) {
    cratePos = clampCrate(index);
    crateMode = true;
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

{#snippet arrow()}
  <svg class="arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide" data-locale={i18n.locale}>
  <section class="copy">
    <p class="kicker">{kicker}</p>
    <h1 class="stat tabular" aria-label={`${spines.length}${countUnit ? ` ${countUnit}` : ''}, ${kicker}`}>
      <span class="stat-big">{spines.length}</span>
      {#if countUnit}
        <span class="stat-unit">{countUnit}</span>
      {/if}
    </h1>
    {#if outlier}
      <p class="exception">{i18n.t('slide04.onlyOneException')}</p>
    {/if}
  </section>

  {#if heroArtwork}
    <figure class="stage" bind:clientWidth={stageWidth}>
      {#if crateMode && spines.length > 0}
        <div
          bind:this={shelfNode}
          class="crate"
          class:is-dragging={crateDragging}
          role="group"
          aria-label={heroTitle}
          style={`--sleeve: ${sleeveSize}px`}
          data-interactive
          onpointerdown={stageDown}
          onpointermove={stageMove}
          onpointerup={stageUp}
          onpointercancel={stageCancel}
        >
          <div class="crate-row">
            {#each visibleIndices as index (spines[index].id)}
              {@const song = spines[index]}
              {@const isCenter = index === crateCenter}
              <div class="crate-record" style={placement(index)}>
                <span class="crate-shadow" aria-hidden="true"></span>
                <span class="crate-sleeve" style={`background: ${normalizeHex(song.artwork.bgColor)}`}>
                  <img src={song.artwork.url} alt="" width={sleeveSize} height={sleeveSize} decoding="async" draggable="false" />
                  <span class="crate-shade"></span>
                  {#if isCenter && canPreviewTrack(song)}
                    <CoverPlayButton
                      interactive
                      playing={isTrackPlaying(song)}
                      ariaLabel={`${i18n.t(isTrackPlaying(song) ? 'slide02.pause' : 'slide02.play')} ${song.name}`}
                      onToggle={() => player?.toggle(song)}
                    />
                    <span class="hairline" style={`transform: scaleX(${trackProgress(song)})`} aria-hidden="true"></span>
                  {/if}
                </span>
              </div>
            {/each}
          </div>
        </div>

        {#if focusedTrack}
          <div class="crate-readout">
            <p class="crate-track">
              <span class="crate-rank tabular">#{pad(focusedTrack.rank)}</span>
              <span class="crate-name">{focusedTrack.name}</span>
            </p>
            <div class="crate-sub">
              <span>{focusedTrack.artistName}</span>
              <button
                type="button"
                class="collapse-btn"
                data-interactive
                use:liquidGlass={{ variant: 'pill' }}
                onclick={() => (crateMode = false)}
              >
                <span>{i18n.t('slide04.collapseCrate')}</span>
              </button>
            </div>
          </div>
        {/if}
      {:else}
        <div
          bind:this={shelfNode}
          class="shelf"
          class:has-fan={spines.length > 0}
          class:is-fanned={fanHover}
          class:has-loose={!!outlier}
          role="group"
          aria-label={heroTitle}
          data-interactive={spines.length > 1 ? '' : undefined}
          onpointerenter={() => (fanHover = true)}
          onpointerleave={() => (fanHover = false)}
          onpointerdown={stageDown}
          onpointermove={stageMove}
          onpointerup={stageUp}
          onpointercancel={stageCancel}
        >
          {#if spines.length > 0}
            <div class="fan" aria-label={heroTitle}>
              {#each spines.slice(0, 18) as song, index (song.id)}
                <button
                  type="button"
                  class="spine"
                  aria-label={`#${song.rank} ${song.name}`}
                  style={`--at: ${(index * (spines.slice(0, 18).length > 1 ? 1 / (spines.slice(0, 18).length - 1) : 0)).toFixed(4)}; --layer: ${spines.length - index}; --tone: ${normalizeHex(song.artwork.bgColor)}`}
                  onclick={() => handleFanTap(index)}
                ></button>
              {/each}
              <button
                type="button"
                class="count-chip tabular"
                onclick={() => (crateMode = true)}
              >
                {spines.length}
              </button>
            </div>
          {/if}
          <span class="jacket">
            <img
              class="sleeve"
              src={heroArtwork.url}
              alt={heroTitle}
              width="268"
              height="268"
              decoding="async"
              draggable="false"
              use:heroCover={{
                key: heroArtwork.url,
                artworkUrl: heroArtwork.url,
                rank: spines[0]?.rank ?? 1,
                total: ribbonTotal,
                hex: heroArtwork.bgColor,
              }}
            />
            {#if canPreviewTrack(focusedTrack)}
              <CoverPlayButton
                interactive
                playing={isTrackPlaying(focusedTrack)}
                ariaLabel={`${i18n.t(isTrackPlaying(focusedTrack) ? 'slide02.pause' : 'slide02.play')} ${focusedTrack?.name ?? ''}`}
                onToggle={() => focusedTrack && player?.toggle(focusedTrack)}
              />
              <span class="hairline" style={`transform: scaleX(${trackProgress(focusedTrack)})`} aria-hidden="true"></span>
            {/if}
          </span>
          {#if outlier}
            <span class="loose" aria-hidden="true">
              <span class="spine is-loose" style={`--tone: ${normalizeHex(outlier.artwork.bgColor)}`}></span>
              <span class="loose-rank tabular">#{outlier.rank}</span>
            </span>
          {/if}
        </div>

        {#if spines.length > 1 && fanHover && focusedTrack}
          <div class="fan-preview">
            <span class="crate-rank tabular">#{pad(focusedTrack.rank)}</span>
            <span class="fan-preview-name">{focusedTrack.name}</span>
          </div>
        {/if}

        <figcaption class="caption">
          <span class="caption-title">{heroTitle}</span>
          <span class="caption-meta">
            {#if heroMetaArtist}
              <span class="caption-artist">{heroMetaArtist}</span>
            {/if}
            {#if heroRecordLabel}
              <span class="label-pill">{heroRecordLabel}</span>
            {/if}
          </span>
          {#if spines.length > 1}
            <span class="drag-hint">{i18n.t('slide04.dragHint')}</span>
          {/if}
        </figcaption>
      {/if}
    </figure>
  {/if}

  <div class="leaders">
    {#if artists.length}
      <div class="leader">
        <button type="button" class="leader-row" aria-expanded={expanded === 'artists'} onclick={() => toggle('artists')}>
          <span class="leader-label">{i18n.t('slide04.topArtist')}</span>
          <span class="leader-name">{selectedArtist?.name ?? artists[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'artists'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'artists'}
          <ol class="list">
            {#each artists.slice(0, 5) as artist (artist.id)}
              {@const isSelected = isArtistFocus && selectedArtist?.id === artist.id}
              <li class:is-selected={isSelected}>
                <button type="button" class="item-btn" aria-current={isSelected ? 'true' : undefined} onclick={() => selectArtist(artist)}>
                  <span class="rank tabular">{pad(artist.rank)}</span>
                  <span class="item-text">
                    <span class="item-name">{artist.name}</span>
                  </span>
                </button>
                <a class="external" href={artist.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${artist.name}, ${appleMusic}`}>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
    {#if albums.length}
      <div class="leader">
        <button type="button" class="leader-row" aria-expanded={expanded === 'albums'} onclick={() => toggle('albums')}>
          <span class="leader-label">{i18n.t('slide04.topAlbum')}</span>
          <span class="leader-name">{!isArtistFocus ? (selectedAlbum?.name ?? albums[0].name) : albums[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'albums'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'albums'}
          <ol class="list">
            {#each albums.slice(0, 5) as album (album.id)}
              {@const isSelected = !isArtistFocus && selectedAlbum?.id === album.id}
              <li class:is-selected={isSelected}>
                <button type="button" class="item-btn" aria-current={isSelected ? 'true' : undefined} onclick={() => selectAlbum(album)}>
                  <span class="rank tabular">{pad(album.rank)}</span>
                  <span class="item-text">
                    <span class="item-name">{album.name}</span>
                    <span class="item-meta">{album.artistName}</span>
                  </span>
                </button>
                <a class="external" href={album.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${album.name}, ${appleMusic}`}>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .stat {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    font-weight: 400;
  }

  .stat-big {
    font-family: var(--font-display);
    font-size: clamp(68px, 21vw, 96px);
    line-height: 0.9;
    letter-spacing: -0.03em;
    color: var(--text-primary);
  }

  .stat-unit {
    font-family: var(--font-display);
    font-size: clamp(24px, 7vw, 30px);
    color: var(--text-secondary);
  }

  .exception {
    align-self: flex-start;
    margin: 2px 0 0;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    line-height: 18px;
    color: var(--text-secondary);
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin: 0;
    width: 100%;
  }

  .shelf {
    --peek: 0px;
    --loose: 0px;
    --cover: min(264px, 68vw, calc(100vw - 56px - var(--peek) - var(--loose)));
    position: relative;
    display: flex;
    align-items: center;
    width: calc(var(--cover) + var(--peek) + var(--loose));
    height: var(--cover);
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
  }

  .shelf.has-fan {
    --peek: min(56px, 14vw);
  }

  .shelf.has-fan.is-fanned {
    --peek: min(92px, 23vw);
  }

  .shelf.has-loose {
    --loose: 20px;
  }

  .jacket {
    position: relative;
    z-index: 2;
    flex: none;
    width: var(--cover);
    height: var(--cover);
    border-radius: 3px;
    overflow: hidden;
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.4),
      2px 0 0 rgba(255, 255, 255, 0.05),
      10px 0 18px -8px rgba(0, 0, 0, 0.65),
      0 32px 54px -24px rgba(0, 0, 0, 0.72),
      0 14px 22px -12px rgba(0, 0, 0, 0.45);
  }

  .jacket::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background:
      linear-gradient(135deg, rgba(255, 255, 255, 0.18), transparent 32%),
      linear-gradient(90deg, rgba(0, 0, 0, 0.22), transparent 4%, transparent 96%, rgba(0, 0, 0, 0.18));
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.28),
      inset 1px 0 0 rgba(255, 255, 255, 0.16),
      inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    pointer-events: none;
  }

  .sleeve {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
    pointer-events: none;
  }

  .fan {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--cover) - 14px);
    width: calc(var(--peek) + 14px);
    z-index: 1;
    transition: width 280ms var(--ease-editorial);
  }

  .spine {
    position: absolute;
    top: 3%;
    bottom: 3%;
    left: calc(var(--at) * (var(--peek) - 8px));
    z-index: var(--layer);
    width: 24px;
    padding: 0;
    border: 0;
    border-radius: 0 2px 2px 0;
    background:
      repeating-linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 4px),
      linear-gradient(90deg, rgba(0, 0, 0, 0.35), transparent 30%, rgba(255, 255, 255, 0.22) 78%, rgba(0, 0, 0, 0.3)),
      var(--tone);
    box-shadow:
      1px 0 0 rgba(0, 0, 0, 0.45),
      inset -1px 0 0 rgba(255, 255, 255, 0.28),
      3px 0 6px -2px rgba(0, 0, 0, 0.4);
    transform: rotate(calc(var(--at) * 2.5deg));
    transform-origin: 0 100%;
    cursor: pointer;
    transition: left 280ms var(--ease-editorial), transform 280ms var(--ease-editorial);
  }

  .shelf.is-fanned .spine {
    transform: rotate(calc(var(--at) * 6.5deg)) translateY(calc(var(--at) * -4px));
  }

  .count-chip {
    position: absolute;
    top: 10px;
    right: -6px;
    z-index: 200;
    min-width: 28px;
    padding: 3px 8px;
    border: 0;
    border-radius: 999px;
    background: var(--text-primary);
    box-shadow: 0 4px 10px -4px rgba(0, 0, 0, 0.6);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    text-align: center;
    color: var(--bg);
    cursor: pointer;
  }

  .loose {
    position: absolute;
    top: 3%;
    bottom: 3%;
    right: 0;
    width: 8px;
  }

  .spine.is-loose {
    top: 0;
    bottom: 0;
    left: 0;
    width: 8px;
    transform: rotate(-3deg);
    cursor: default;
  }

  .loose-rank {
    position: absolute;
    top: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    color: var(--text-muted);
  }

  .fan-preview {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    padding: 4px 10px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-primary);
  }

  .fan-preview-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .crate {
    position: relative;
    width: calc(100% + 48px);
    height: calc(var(--sleeve) + 56px);
    margin: 0 -24px;
    overflow-x: clip;
    overflow-y: visible;
    perspective: 780px;
    perspective-origin: 50% 42%;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  .crate.is-dragging {
    cursor: grabbing;
  }

  .crate-row {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  .crate-record {
    position: absolute;
    top: 14px;
    left: calc(50% - var(--sleeve) / 2);
    width: var(--sleeve);
    height: var(--sleeve);
    transform-style: preserve-3d;
    will-change: transform;
  }

  .crate-shadow {
    position: absolute;
    inset: 2px;
    border-radius: 3px;
    opacity: var(--lit, 0);
    box-shadow: 0 24px 32px -12px rgba(0, 0, 0, 0.7), 0 8px 14px -6px rgba(0, 0, 0, 0.4);
    pointer-events: none;
  }

  .crate-sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 3px;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
  }

  .crate-sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .crate-shade {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: var(--shade);
    pointer-events: none;
  }

  .crate-readout {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    text-align: center;
  }

  .crate-track {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
    margin: 0;
  }

  .crate-rank {
    flex: none;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--accent);
  }

  .crate-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-display);
    font-size: 18px;
    color: var(--text-primary);
  }

  .crate-sub {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .collapse-btn {
    min-height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-primary);
    cursor: pointer;
  }

  .caption {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    text-align: center;
  }

  .caption-title {
    max-width: 100%;
    font-family: var(--font-display);
    font-size: clamp(18px, 5.2vw, 22px);
    line-height: 1.2;
    text-wrap: balance;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .caption-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
  }

  .caption-artist {
    font-size: 14px;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
  }

  .label-pill {
    max-width: 100%;
    padding: 2px 10px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    line-height: 18px;
    overflow-wrap: anywhere;
    color: var(--text-muted);
  }

  .drag-hint {
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-muted);
  }

  .leaders {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .leader {
    overflow: hidden;
    border: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .leader-row {
    display: grid;
    grid-template-columns: 88px minmax(0, 1fr) 12px;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 13px 16px;
    border: 0;
    border-radius: inherit;
    background: none;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .leader-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .leader-label {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .leader-name {
    font-size: 15px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .chevron {
    width: 7px;
    height: 7px;
    border-right: 1px solid var(--text-muted);
    border-bottom: 1px solid var(--text-muted);
    transform: translateY(-3px) rotate(45deg);
    transition: transform 200ms var(--ease-editorial);
  }

  .chevron.is-open {
    transform: translateY(1px) rotate(225deg);
  }

  .list {
    list-style: none;
    margin: 0 10px 8px;
    padding: 6px 0 0;
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--text-primary) 10%, transparent);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .list li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px;
    align-items: center;
    gap: 4px;
    border-radius: 10px;
    transition: background-color 140ms ease;
  }

  .list li.is-selected {
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .item-btn {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 7px 6px 7px 8px;
    border: 0;
    background: none;
    text-align: left;
    font-family: var(--font-ui);
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .item-btn:hover,
  .item-btn:focus-visible,
  .list li.is-selected .item-btn {
    color: var(--text-primary);
    outline: none;
  }

  .rank {
    font-size: 11px;
    color: var(--text-muted);
  }

  .list li.is-selected .rank {
    color: var(--accent);
  }

  .item-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .item-name {
    font-size: 13px;
    line-height: 1.38;
    overflow-wrap: anywhere;
  }

  .item-meta {
    font-size: 11px;
    line-height: 1.3;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .external {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    color: var(--text-muted);
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron,
    .fan,
    .spine {
      transition: none;
    }
  }
</style>
