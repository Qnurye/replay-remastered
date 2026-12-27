<script lang="ts" module>
  import type { SlideId } from '../types';
  import type { CapturedPage } from './compose-page';

  export interface DownloadRequest {
    page: CapturedPage;
    screen: SlideId;
    label: string;
    fileName: string;
    render: (signal: AbortSignal, retry: boolean) => Promise<Blob>;
    showPhoto: (blob: Blob) => void;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import NativeSheet from '../components/NativeSheet.svelte';
  import { diagnostics } from '../diagnostics';
  import { i18n } from '../i18n/store.svelte';
  import type { ReportAction } from '../metrics';
  import { withModuleTimeout } from '../preload';
  import GlassLens from '../ui/GlassLens.svelte';
  import { movieConfig, supportsMovie } from './movie/config';
  import type { MovieScene } from './movie/scene';
  import { beginExport, exportPoster } from './share';

  interface Props {
    request?: DownloadRequest;
    reducedMotion: boolean;
    onReportAction: (event: ReportAction) => void;
    onClose: () => void;
  }

  let { request, reducedMotion, onReportAction, onClose }: Props = $props();
  let session: AbortController;
  let photo: Blob | undefined;
  let video: Blob | undefined;
  let photoUrl = $state<string>();
  let imagePending = $state(false);
  let imageFailed = $state(false);
  let scene = $state.raw<MovieScene>();
  let moviePending = $state(false);
  let movieFailed = $state(false);
  let shareReady = $state(false);
  let progress = $state<number>();
  let paused = $state(false);
  let hidden = $state(false);
  let peeking = $state(false);
  let held: ReturnType<typeof setTimeout>;
  let holdOnly = false;
  let job = $state.raw<AbortController>();
  let tone = $state<'light' | 'dark'>('dark');
  const two = $derived(moviePending || !!scene);
  const showPhoto = $derived(!scene || peeking);
  const busy = $derived(!!job);
  const videoLabel = $derived(progress !== undefined ? 'slide10.saving'
    : movieFailed ? 'common.retry' : shareReady ? 'export.shareVideo' : 'export.saveVideo');

  async function preparePhoto(item: DownloadRequest, retry: boolean) {
    const { signal } = session;
    imagePending = true;
    imageFailed = false;
    try {
      const blob = await item.render(signal, retry);
      if (signal.aborted) return;
      photo = blob;
      photoUrl = URL.createObjectURL(blob);
      return blob;
    } catch (error) {
      if (signal.aborted) return;
      imageFailed = true;
      if (retry) onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
    } finally {
      if (!signal.aborted) imagePending = false;
    }
  }

  async function prepareMovie(item: DownloadRequest, signal: AbortSignal) {
    try {
      if (!item.page.movie || !await supportsMovie(signal)) return;
      const { createScene } = await withModuleTimeout(import('./movie/scene'), 8000, undefined, { signal });
      const result = await createScene(item.page, signal);
      if (signal.aborted) result.dispose();
      else scene = result;
    } catch {
      if (!signal.aborted) scene = undefined;
    } finally {
      if (!signal.aborted) moviePending = false;
    }
  }

  function visibility() {
    hidden = document.hidden;
    if (hidden) job?.abort();
  }

  function start(item: DownloadRequest) {
    session = new AbortController();
    const { signal } = session;
    tone = item.page.palette.isDark ? 'light' : 'dark';
    paused = reducedMotion;
    movieFailed = false;
    shareReady = false;
    holdOnly = false;
    progress = undefined;
    photoUrl = undefined;
    scene = undefined;
    moviePending = !!item.page.movie;
    visibility();
    document.addEventListener('visibilitychange', visibility, { signal });
    window.addEventListener('pagehide', () => job?.abort(), { signal });
    void preparePhoto(item, false);
    void prepareMovie(item, signal);
    return () => {
      session.abort();
      job?.abort();
      job = undefined;
      endPeek();
      scene?.dispose();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photo = video = undefined;
    };
  }

  $effect.pre(() => {
    const item = request;
    if (item) return untrack(() => start(item));
  });

  $effect(() => {
    if (reducedMotion) paused = true;
  });

  function preview(canvas: HTMLCanvasElement) {
    if (!scene) return;
    const movie = scene;
    let paint: (time: number) => void;
    try {
      paint = movie.painter(canvas);
      paint(0);
    } catch {
      movie.dispose();
      scene = undefined;
      return;
    }
    let time = 0;
    $effect(() => {
      if (!request || paused || hidden || peeking || busy) return;
      const start = performance.now() - time * 1000;
      let frame: number;
      let last = -1;
      function advance(now: number) {
        time = ((now - start) / 1000 + movie.duration) % movie.duration;
        const index = Math.floor(time * movieConfig.framerate);
        if (index !== last) {
          try {
            paint(index / movieConfig.framerate);
          } catch {
            movie.dispose();
            scene = undefined;
            return;
          }
          last = index;
        }
        frame = requestAnimationFrame(advance);
      }
      frame = requestAnimationFrame(advance);
      return () => cancelAnimationFrame(frame);
    });
    return () => { canvas.width = canvas.height = 0; };
  }

  function peek(event: PointerEvent) {
    holdOnly = false;
    if (event.pointerType === 'mouse') return;
    if (!request || !photo || !scene) return;
    clearTimeout(held);
    held = setTimeout(() => {
      holdOnly = true;
      peeking = true;
    }, 280);
  }

  function endPeek() {
    clearTimeout(held);
    peeking = false;
  }

  async function savePhoto(event: MouseEvent) {
    const item = request;
    if (!item || imagePending || (holdOnly && event.detail > 0)) return;
    const { signal } = session;
    job?.abort();
    endPeek();
    const finish = beginExport('save', item.screen, 'chapter', onReportAction);
    const blob = photo ?? await preparePhoto(item, true);
    if (signal.aborted) return finish('cancelled');
    if (!blob) return finish('failed');
    imagePending = true;
    try {
      const method = await exportPoster('save', blob, item.fileName, i18n.t('app.title'), onReportAction, finish);
      if (signal.aborted) return;
      if (method === 'preview') {
        onClose();
        item.showPhoto(blob);
      } else imageFailed = method === 'failed';
    } finally {
      if (!signal.aborted) imagePending = false;
    }
  }

  async function saveVideo() {
    const item = request;
    const movie = scene;
    if (!item || !movie || busy) return;
    const intent = shareReady ? 'share' : 'save';
    const finish = beginExport(intent, item.screen, shareReady ? 'preview' : 'chapter', onReportAction);
    const task = new AbortController();
    const { signal } = task;
    job = task;
    movieFailed = false;
    const timeout = setTimeout(() => task.abort(new DOMException('Movie timed out', 'TimeoutError')), 30000);
    try {
      if (!video) {
        progress = 0;
        const { encodeMovie } = await withModuleTimeout(import('./movie/encode'), 10000, undefined, { signal });
        const result = await encodeMovie(movie, signal, fraction => {
          if (!signal.aborted) progress = fraction;
        });
        signal.throwIfAborted();
        video = result;
        progress = undefined;
      }
      clearTimeout(timeout);
      const fileName = item.fileName.replace(/\.png$/, '.mp4');
      const method = await exportPoster(intent, video, fileName, i18n.t('app.title'), onReportAction, finish);
      if (request === item) {
        shareReady = method === 'preview';
        movieFailed = method === 'failed';
      }
    } catch (error) {
      if (request !== item || (signal.aborted && signal.reason?.name !== 'TimeoutError')) return finish('cancelled');
      finish('failed');
      onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
      movieFailed = true;
      movie.dispose();
      scene = undefined;
    } finally {
      clearTimeout(timeout);
      if (job === task) {
        progress = undefined;
        job = undefined;
      }
    }
  }
</script>

<NativeSheet analysisScreen="poster-preview" open={!!request} title="" ariaLabel={i18n.t('export.download')} {onClose}>
  <div class="viewport" class:single={!two} data-kind={showPhoto ? 'image' : 'video'}>
    {#if scene}
      <button
        type="button"
        class="preview"
        class:invisible={showPhoto}
        data-action="movie-preview"
        aria-hidden={showPhoto}
        tabindex={showPhoto ? -1 : 0}
        aria-label={i18n.t(paused ? 'export.play' : 'export.pause')}
        onclick={() => (paused = !paused)}
      >
        <canvas width="576" height="720" {@attach preview}></canvas>
        {#if paused}
          <span class="resume">
            <GlassLens tone="dark" />
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 5.4c0-2 1.5-2.8 3.1-1.8l11.1 6.6q3 1.8 0 3.6L9.1 20.4C7.5 21.4 6 20.6 6 18.6Z"/>
            </svg>
          </span>
        {/if}
      </button>
    {/if}
    {#if photoUrl}
      <img class="photo" class:invisible={!showPhoto} alt={request?.label ?? ''} aria-hidden={!showPhoto} src={photoUrl} />
    {:else if !scene}
      <span class="pending" aria-busy={imagePending}></span>
    {/if}
    {#if movieFailed && !scene}<span class="error" role="status">{i18n.t('export.videoFailed')}</span>{/if}
  </div>

  {#snippet footer()}
    <div class="sheet-actions" class:two>
      <button
        type="button"
        class={two ? 'sheet-secondary' : 'sheet-primary'}
        disabled={imagePending}
        aria-label={i18n.t(imageFailed ? 'common.retry' : 'slide10.save')}
        aria-busy={imagePending}
        data-action="save-photo"
        onclick={savePhoto}
        onpointerdown={peek}
        onpointerup={endPeek}
        onpointercancel={endPeek}
        onpointerleave={endPeek}
        onblur={endPeek}
      >
        <GlassLens prominent={!two} tone={two ? 'auto' : tone} veil={two ? undefined : 12} />
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          {#if imageFailed}
            <path d="M4 10a8 8 0 1 1 1 6M4 4v6h6" />
          {:else}
            <rect x="2.5" y="4" width="19" height="16" rx="3.5" />
            <circle cx="8.2" cy="9.25" r="1.55" fill="currentColor" stroke="none"/>
            <path d="m3.4 17.8 5.25-5a1.5 1.5 0 0 1 2.15 0l2.45 2.4m-2.2-2.2 3.5-3.4a1.6 1.6 0 0 1 2.3 0L21 14"/>
          {/if}
        </svg>
      </button>
      {#if two}
        <button
          type="button"
          class="sheet-primary"
          disabled={!scene || busy}
          aria-busy={moviePending || busy}
          data-action="save-video"
          onclick={saveVideo}
        >
          <GlassLens prominent {tone} veil={12} />
          {#if progress !== undefined}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" opacity=".24" />
              <circle cx="12" cy="12" r="9" pathLength="1" stroke-dasharray={`${progress} 1`} transform="rotate(-90 12 12)" stroke-linecap="round" />
            </svg>
          {:else if shareReady}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
              <path d="M8 9H6q-2 0-2 2v9q0 2 2 2h12q2 0 2-2v-9q0-2-2-2h-2M12 15V2m-4 4 4-4 4 4"/>
            </svg>
          {:else}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="1.5" y="5" width="14.5" height="14" rx="3.5"/>
              <path d="M17.5 10 21 7.4q1.6-1.1 1.6 1v7.2q0 2.1-1.6 1L17.5 14Z"/>
            </svg>
          {/if}
          {i18n.t(videoLabel)}
        </button>
      {/if}
    </div>
  {/snippet}
</NativeSheet>

<style>
  .viewport {
    position: relative;
    display: grid;
    place-items: center;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    width: 100%;
    min-height: 0;
    height: min(calc((100vw - var(--sheet-gutter) * 2 - 2px) * 1.25), var(--preview-height), 530px);
  }

  .viewport.single {
    height: min(calc((100vw - var(--sheet-gutter) * 2 - 2px) * 1.77778), var(--preview-height), 608px);
  }

  .preview, .photo, .pending {
    grid-area: 1 / 1;
    position: relative;
    height: 100%;
    width: auto;
    max-width: 100%;
    aspect-ratio: 9 / 16;
    border-radius: 14px;
    overflow: hidden;
    display: block;
    min-height: 0;
    min-width: 0;
    object-fit: contain;
    box-shadow: 0 1px 2px #0001, 0 8px 22px -8px #12040635;
    transition: opacity .2s var(--ease-glass-settle), transform .3s var(--ease-glass-settle);
  }

  .preview {
    padding: 0;
    border: 0;
    border-radius: 18px;
    background: none;
    aspect-ratio: 4 / 5;
    cursor: pointer;
    isolation: isolate;
  }

  .preview:focus-visible { outline: 2px solid var(--lg-ink); outline-offset: 2px; }
  .invisible { opacity: 0; transform: scale(.97); pointer-events: none; }
  .pending { box-shadow: none; background: var(--glass-panel-fill); }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .resume {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin: auto;
    isolation: isolate;
    border-radius: 50%;
    color: white;
  }

  .error {
    position: absolute;
    bottom: 12px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    font-size: 13px;
    color: var(--text-primary);
    background: var(--bg);
  }

  .sheet-actions {
    --action-size: 54px;
    gap: 12px;
    justify-content: center;
    grid-template-columns: var(--action-size);
  }

  .sheet-actions.two { grid-template-columns: var(--action-size) minmax(0, 1fr); }

  .sheet-actions button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: var(--action-size);
    font-size: 16px;
    line-height: 1.25;
    letter-spacing: -.012em;
    -webkit-touch-callout: none;
    -webkit-user-select: none;
    user-select: none;
    text-wrap: balance;
    padding: 0 8px;
    box-shadow: var(--lg-shadow);
  }

  .sheet-actions .sheet-primary {
    background-color: var(--lg-base);
  }

  .sheet-actions [data-action="save-photo"] {
    align-self: center;
    height: var(--action-size);
    padding: 0;
    border-radius: 50%;
  }

  .sheet-actions button:disabled { cursor: progress; }
  .sheet-actions button svg { flex: none; }
  .sheet-actions button:active { transform: scale(.97); }

  @media (max-width: 374px) {
    .sheet-actions { --action-size: 50px; gap: 10px; }
    .sheet-actions button { gap: 6px; font-size: 15px; }
    .sheet-actions button svg { width: 21px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .invisible, .sheet-actions button:active { transform: none; }
    .preview, .photo { transition: none; }
  }
</style>
