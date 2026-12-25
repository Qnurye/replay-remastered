<script lang="ts">
  import { fitReading } from './lib/ui/reading-layout';
  import { onDestroy, onMount, tick, type Component } from 'svelte';
  import type {
    ReplayDataset,
    ReportState,
    TierBEnrichment,
  } from './lib/types';
  import type { historySources } from './lib/history-merge';
  import type { CatalogLookup } from './lib/tier-b';
  import type { PreviewPlayerController } from './lib/audio/preview-player';
  import type { MessageKey } from './lib/i18n';
  import { i18n } from './lib/i18n/store.svelte';
  import LandingView from './lib/components/LandingView.svelte';
  import BrowserGuide from './lib/components/BrowserGuide.svelte';
  import { embeddedBrowser } from './lib/embedded-browser';
  import Wordmark from './lib/ui/Wordmark.svelte';
  import ReportLaunchStage, { type BlastOrigin } from './lib/components/ReportLaunchStage.svelte';
  import type { LaunchStage } from './lib/motion/launch-progress';
  import { linkedSample, REPORT_YEAR, sampleVariants, type DemoVariant, type SampleId } from './lib/season';
  import { count, countPage, startVisit } from './lib/count';
  import { startWebSignals } from './lib/web-signals';
  import { interactions, startInteractions } from './lib/interactions';
  import { diagnostics, type ComponentName } from './lib/diagnostics';
  import { withTimeout } from './lib/timeout';
  import { connectionCopy, type ConnectionCopy } from './lib/connection-copy';
  import { loadEdgeStateView, loadTierBModal, loadTierBParser, prepareLiveReport, ReportModuleError, scheduleWarm, warmLandingOverlays } from './lib/preload';
  import { consumeAppleResume, recoverReportAssets } from './lib/asset-recovery';
  import { consumeInterruptedMount, watchReportMount } from './lib/report-recovery';
  import { beginConnection, importContext, importReason, reportCounter, reportResult, type ConnectionTrigger } from './lib/metrics';

  const SESSION_KEY = 'replay-rewritten:apple-music-session:v1';
  const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
  type BuildReportStateFn = (dataset: ReplayDataset, tierB?: TierBEnrichment) => ReportState;

  const availability = {
    configured: import.meta.env.VITE_ENABLE_LIVE_MUSICKIT === 'true',
    tokenEndpoint: import.meta.env.VITE_TOKEN_ENDPOINT?.trim() || '/token',
  };

  function hasStoredAppleSession(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw) as { musicUserToken?: unknown; storefront?: unknown; savedAt?: unknown } | null;
      return (
        typeof saved?.musicUserToken === 'string' &&
        saved.musicUserToken.trim().length > 0 &&
        typeof saved.storefront === 'string' &&
        saved.storefront.trim().length > 0 &&
        typeof saved.savedAt === 'number' &&
        saved.savedAt <= Date.now() &&
        saved.savedAt + SESSION_LIFETIME_MS > Date.now()
      );
    } catch {
      return false;
    }
  }

  let view = $state<'landing' | 'report'>('landing');
  let reloadNotice: HTMLDialogElement;
  let stopReload: (() => void) | undefined;
  let activeDataset = $state.raw<ReplayDataset | null>(null);
  let forcedErrorState = $state<ConnectionCopy | null>(null);
  let sources = $state.raw<ReturnType<typeof historySources> | null>(null);
  const tierB = $derived(sources?.tierB ?? null);
  const initialSample = typeof location === 'undefined' ? undefined : linkedSample(location.search);
  let isLoading = $state(Boolean(initialSample));
  let launchActive = $state(false);
  let launchCovered = $state(false);
  let launchOrigin = $state<BlastOrigin | null>(null);
  let launchMode = $state<'reveal' | 'abort'>('reveal');
  let launchStage = $state<LaunchStage>('opening');
  let launchHasPreviews = $state(false);
  let authorization: AbortController | undefined;
  let waitingForApple = $state(false);
  let openAppleLogin = $state.raw<() => void>();
  let appleConnected = $state(hasStoredAppleSession());
  let resumingMount = $state(consumeInterruptedMount() && !initialSample && availability.configured && hasStoredAppleSession());
  let mountWatch: ReturnType<typeof watchReportMount>;
  const embedded = embeddedBrowser(navigator.userAgent);
  let browserGuide = $state.raw<{ origin?: BlastOrigin }>();
  let currentSample = $state<DemoVariant>();
  const launchLabel = $derived(i18n.t(appleConnected ? 'landing.loading' : 'landing.connecting'));

  let tierBOpen = $state(false);
  let isParsingTierB = $state(false);
  let loadingCatalog = $state(false);
  let catalogProgress = $state('');
  let catalogRequest: AbortController | undefined;
  let tierBFailure = $state<MessageKey | null>(null);
  let importVersion = 0;
  const liveReport = $derived(sources?.official ?? (activeDataset?.source === 'apple-music' && activeDataset.songs.length ? activeDataset : undefined));
  const importYear = $derived(liveReport?.year ?? REPORT_YEAR);
  const onReportAction = $derived(activeDataset ? reportCounter(activeDataset, count, currentSample) : undefined);

  type StoryShell = typeof import('./lib/components/StoryShell.svelte').default;
  let StoryShellComponent = $state.raw<StoryShell | null>(null);
  let storyShell = $state.raw<ReturnType<StoryShell>>();
  let EdgeStateViewComponent = $state.raw<Component<any> | null>(null);
  let TierBModalComponent = $state.raw<Component<any> | null>(null);
  let buildReportStateFn = $state.raw<BuildReportStateFn | null>(null);
  let player = $state.raw<PreviewPlayerController | null>(null);

  let musicKitModPromise: Promise<typeof import('./lib/api/musickit')> | null = null;
  let musicKitModule: typeof import('./lib/api/musickit') | undefined;
  let reportDepsPromise: Promise<void> | null = null;

  function loadMusicKit() {
    musicKitModPromise ??= import('./lib/api/musickit').then(module => {
      musicKitModule = module;
      return module;
    }).catch(error => {
      musicKitModPromise = null;
      throw error;
    });
    return musicKitModPromise;
  }

  function ensureReportDeps(): Promise<void> {
    if (StoryShellComponent && buildReportStateFn && player) return Promise.resolve();
    reportDepsPromise ??= Promise.all([
      import('./lib/components/StoryShell.svelte'),
      import('./lib/analytics'),
      import('./lib/audio/preview-player'),
    ]).then(([shellMod, analyticsMod, playerMod]) => {
      StoryShellComponent = shellMod.default;
      buildReportStateFn = analyticsMod.buildReportState;
      player ??= playerMod.createPreviewPlayer();
    }).catch((error) => {
      reportDepsPromise = null;
      throw error;
    });
    return reportDepsPromise;
  }

  function recordLoadError(error: unknown, component: ComponentName) {
    count({ event: 'client_error', issue: 'module-load', ...diagnostics(component, error) });
  }

  function showLoadError(error: unknown, component: ComponentName = 'app') {
    recordLoadError(error, component);
    showReloadNotice();
  }

  function showReloadNotice() {
    if (reloadNotice?.isConnected && !reloadNotice.open) {
      reloadNotice.showModal();
      stopReload = interactions()?.overlay('reload');
    }
  }

  function warmReport() {
    void ensureReportDeps().catch(error => recordLoadError(error, 'report'));
  }

  async function ensureEdgeStateView(onError: typeof recordLoadError = showLoadError) {
    if (EdgeStateViewComponent) return true;
    const module = await withTimeout(loadEdgeStateView(), 10_000).catch(error => onError(error, 'error-page'));
    if (!module) return false;
    EdgeStateViewComponent = module.default;
    return true;
  }

  async function openTierBModal() {
    if (isLoading) return;
    void loadTierBParser().catch(() => {});
    if (!TierBModalComponent) {
      const module = await loadTierBModal().catch(error => showLoadError(error, 'import'));
      if (!module) return;
      TierBModalComponent = module.default;
    }
    tierBFailure = null;
    tierBOpen = true;
  }

  function closeTierBModal() {
    importVersion++;
    catalogRequest?.abort();
    catalogProgress = '';
    loadingCatalog = false;
    isParsingTierB = false;
    tierBOpen = false;
  }

  const tierBError = $derived(tierBFailure ? i18n.t(tierBFailure, { year: importYear }) : null);

  $effect(() => {
    document.documentElement.lang = i18n.meta.htmlLang;
  });

  onMount(() => {
    startVisit();
    const stopSignals = startWebSignals();
    const stop = startInteractions();
    countPage(initialSample && sampleVariants[initialSample]);
    const resume = consumeAppleResume();
    if (initialSample) void openSample(initialSample);
    else if (resumingMount) {
      document.documentElement.dataset.reportRecovery = 'true';
      void connectAppleMusic(undefined, 'render-resume');
    } else {
      count({ event: 'landing_view' });
      prepareAppleMusic();
      if (resume && availability.configured && hasStoredAppleSession()) void connectAppleMusic(undefined, 'resume');
    }
    const cancelWarm = resumingMount ? undefined : scheduleWarm(() => {
      void warmLandingOverlays().then(module => {
        if (module) TierBModalComponent = module.default;
      });
      void ensureEdgeStateView(recordLoadError);
      warmReport();
    });
    return () => {
      cancelWarm?.();
      mountWatch?.clear();
      delete document.documentElement.dataset.reportRecovery;
      stop?.();
      stopSignals?.();
    };
  });

  function prepareAppleMusic() {
    if (!availability.configured) return;
    void loadMusicKit().then(async (mk) => {
      void mk.prepareMusicKit(availability.tokenEndpoint).catch(() => {});
      const session = await mk.tryRestoreAppleSession(availability.tokenEndpoint);
      if (session) appleConnected = true;
    }).catch(error => recordLoadError(error, 'musickit'));
  }

  async function openSample(id: SampleId) {
    delete document.documentElement.dataset.reportRecovery;
    isLoading = true;
    try {
      const [{ loadDemoScenario }] = await Promise.all([import('./lib/demo/datasets'), ensureReportDeps()]);
      const scenario = loadDemoScenario(id);
      if (scenario.kind !== 'dataset') return;
      sources = null;
      forcedErrorState = null;
      activeDataset = scenario.dataset;
      view = 'report';
      currentSample = sampleVariants[id];
      count({ event: 'demo_start', demo_variant: currentSample });
    } catch (error) {
      showLoadError(error, 'demo');
    } finally {
      isLoading = false;
    }
  }

  function clearSampleLink() {
    const url = new URL(location.href);
    if (!url.searchParams.has('demo')) return;
    url.searchParams.delete('demo');
    history.replaceState(history.state, '', url);
  }

  const reportState = $derived.by<ReportState | null>(() => {
    void i18n.locale;
    if (forcedErrorState) {
      const { code, title, line } = forcedErrorState;
      return { kind: 'error', code, message: i18n.t(title), detail: line ? i18n.t(line) : '' };
    }
    if (!activeDataset || !buildReportStateFn) {
      return null;
    }
    return buildReportStateFn(activeDataset, tierB ?? undefined);
  });

  $effect(() => {
    const timeline = interactions();
    if (!timeline) return;
    if (isLoading) timeline.screen({ screen: 'loading' });
    else if (view === 'landing' || !reportState) timeline.screen({ screen: 'landing' });
    else if (reportState.kind === 'empty' || reportState.kind === 'error') timeline.screen({ screen: reportState.kind });
  });

  async function loadLiveDataset(connection: ReturnType<typeof beginConnection>, restoreOnly: boolean) {
    const mk = musicKitModule ?? await withTimeout(loadMusicKit(), 10_000).catch(error => {
      throw new ReportModuleError('musickit', error);
    });
    launchStage = 'connecting';
    const controller = new AbortController();
    authorization = controller;
    const { session, api } = await prepareLiveReport(
      connection.measure('auth_ms', () => mk.authorizeAppleMusic(availability.tokenEndpoint, {
        restoreOnly, onAuthMethod: connection.onAuthMethod,
        signal: controller.signal,
        onTokenRetry: connection.onTokenRetry,
        onWaiting: (waiting, openLogin) => {
          waitingForApple = waiting;
          openAppleLogin = openLogin;
        },
      })),
      import('./lib/api/apple-music'),
      ensureReportDeps(),
    );
    appleConnected = true;
    launchStage = 'fetching';
    return api.withSessionRecovery(
      session,
      (current, signal) => connection.measure('fetch_ms', () =>
        api.fetchMusicSummaries(current, REPORT_YEAR, connection.onApiFailure, progress => {
          launchStage = progress.stage;
          launchHasPreviews = progress.stage === 'tracks' && progress.hasPreviews;
        }, signal),
      ),
      mk.rejectAppleSession,
      connection.onReplacement,
    );
  }

  function requestAppleMusic(origin?: BlastOrigin) {
    if (isLoading || browserGuide) return;
    if (embedded && availability.configured && !appleConnected) {
      browserGuide = { origin };
      return;
    }
    void connectAppleMusic(origin);
  }

  function connectHere() {
    const origin = browserGuide?.origin;
    browserGuide = undefined;
    void connectAppleMusic(origin);
  }

  async function connectAppleMusic(origin?: BlastOrigin, trigger: ConnectionTrigger = 'click') {
    if (isLoading) return;
    mountWatch?.clear();
    mountWatch = undefined;
    const connection = beginConnection(count, activeDataset?.source === 'demo' ? currentSample : undefined, trigger);
    const fromHome = view === 'landing' && !activeDataset && !tierBOpen;
    const { finish } = connection;
    tierBFailure = null;
    launchOrigin = origin ?? null;
    launchMode = 'reveal';
    launchStage = 'opening';
    launchHasPreviews = false;
    launchCovered = false;
    launchActive = true;
    isLoading = true;
    clearSampleLink();
    closeTierBModal();
    player?.stop();
    activeDataset = null;
    view = 'landing';

    forcedErrorState = null;
    try {
      if (!availability.configured) {
        launchMode = 'abort';
        if (!(await ensureEdgeStateView())) return finish('load-error');
        forcedErrorState = connectionCopy('no-developer-token');
        view = 'report';
        return finish('no-developer-token', { auth_stage: 'developer-token', auth_reason: 'disabled' });
      }
      const dataset = await loadLiveDataset(connection, trigger !== 'click');
      if (!dataset.songs.length && !(await ensureEdgeStateView())) {
        launchMode = 'abort';
        return finish('load-error');
      }
      if (!dataset.songs.length) launchMode = 'abort';
      if (sources && dataset.songs.length) {
        const history = await loadTierBParser();
        sources = history.historySources(sources.imported, dataset);
        if (!sources.official) {
          tierBFailure = 'tierB.yearMismatch';
          launchMode = 'abort';
          return finish(reportResult(dataset));
        }
      }
      if (fromHome && !sources && trigger === 'click' && dataset.songs.length && hasStoredAppleSession()) {
        mountWatch = watchReportMount();
      }
      await connection.measure('render_ms', () => {
        activeDataset = sources?.dataset ?? dataset;
        view = 'report';
        return tick();
      });
      mountWatch?.mounted();
      finish(reportResult(dataset));
    } catch (error) {
      mountWatch?.clear();
      launchMode = 'abort';
      const mk = musicKitModule;
      if (error instanceof ReportModuleError) {
        recordLoadError(error.cause, error.component);
        appleConnected = mk?.hasSavedAppleSession() ?? hasStoredAppleSession();
        finish('load-error');
        const recovered = await recoverReportAssets(error.cause, {
          canReload: () => fromHome && trigger !== 'render-resume' && !sources && !activeDataset && !tierBOpen && !isParsingTierB && !loadingCatalog,
          resumeApple: hasStoredAppleSession(),
        });
        if (!recovered) showReloadNotice();
        return;
      }
      if (!mk) {
        showLoadError(error);
        return finish('load-error');
      }
      const failure = error instanceof mk.AppleAuthError ? error.failure : undefined;
      if (failure?.auth_stage === 'apple-api') appleConnected = mk.hasSavedAppleSession();
      else mk.resetAfterConnectionFailure(error);
      const result = failure ? mk.musicKitFailure(error) : 'network';
      if (!(await ensureEdgeStateView())) return finish('load-error');
      activeDataset = null;
      forcedErrorState = connectionCopy(result, failure);
      view = 'report';
      finish(result, failure);
    } finally {
      authorization = undefined;
      waitingForApple = false;
      openAppleLogin = undefined;
      if (sources && launchMode === 'abort') {
        tierBFailure ??= forcedErrorState?.line ?? forcedErrorState?.title ?? 'edge.emptyTitle';
        activeDataset = sources.dataset;
        forcedErrorState = null;
        view = 'report';
        tierBOpen = true;
      }
      isLoading = false;
      launchActive = false;
      if (resumingMount && !activeDataset?.songs.length) delete document.documentElement.dataset.reportRecovery;
      resumingMount = false;
    }
  }

  async function handleDisconnectAppleMusic() {
    const mk = await loadMusicKit().catch(error => showLoadError(error, 'musickit'));
    if (!mk) return;
    await mk.disconnectAppleMusic();
    appleConnected = false;
    if (sources?.official) {
      const history = await loadTierBParser();
      sources = history.historySources(sources.imported);
      player?.stop();
      activeDataset = sources.dataset;
    } else if (activeDataset?.source === 'apple-music') {
      activeDataset = null;
      await backToLanding();
    }
  }

  async function backToLanding() {
    delete document.documentElement.dataset.reportRecovery;
    player?.stop();
    clearSampleLink();
    if (activeDataset?.source === 'demo') prepareAppleMusic();
    if (liveReport?.year !== REPORT_YEAR) {
      if (sources?.official) {
        const history = await loadTierBParser();
        sources = history.historySources(sources.imported);
      }
      activeDataset = null;
    }
    forcedErrorState = null;
    view = 'landing';
  }

  function retryEdgeState() {
    void connectAppleMusic();
  }

  function catalogProgressFor(version: number) {
    return (done: number, total: number) => {
      if (version === importVersion) catalogProgress = `${done} / ${total}`;
    };
  }

  async function handleSelectTierBFile(file: File, lookup: CatalogLookup) {
    if (isParsingTierB || isLoading) return;
    const version = ++importVersion;
    const year = importYear;
    let official = liveReport;
    isParsingTierB = true;
    tierBFailure = null;
    const context = importContext(file, !!official);
    count({ event: 'import_start', ...context });
    try {
      const [history] = await Promise.all([loadTierBParser(), ensureReportDeps()]).catch(cause => {
        throw new Error('history-load-failed', { cause });
      });
      if (version !== importVersion) return;
      const imported = await history.parsePlayHistoryImport(file, year);
      if (version !== importVersion) return;
      if (lookup !== 'offline' && availability.configured) {
        loadingCatalog = true;
        const controller = catalogRequest = new AbortController();
        const api = await import('./lib/api/history-catalog').catch(() => null);
        if (api) {
          const { tokenEndpoint } = availability;
          const { signal } = controller;
          const progress = catalogProgressFor(version);
          [imported.dataset, official] = await Promise.all([
            api.hydrateHistory(imported.dataset, tokenEndpoint, signal, progress),
            official ?? api.savedReplayForImport(year, tokenEndpoint, signal),
          ]);
          if (version === importVersion && !official && musicKitModule) appleConnected = musicKitModule.hasSavedAppleSession();
          if (lookup === 'title' && version === importVersion) {
            const missing = official && history.historySources(imported, official).missingArtwork;
            imported.dataset = await api.searchHistory(imported.dataset, tokenEndpoint, signal, progress, missing);
          }
        }
        if (version !== importVersion) return;
      }
      player?.stop();
      clearSampleLink();
      sources = history.historySources(imported, official);
      activeDataset = sources.dataset;
      forcedErrorState = null;
      view = 'report';
      tierBOpen = false;
      count({ event: 'import_success', ...context });
    } catch (error) {
      if (version !== importVersion) return;
      const reason = importReason(error);
      count({ event: 'import_error', ...context, reason });
      if (reason === 'module-load') return showLoadError(error instanceof Error ? error.cause ?? error : error, 'import');
      tierBFailure = reason === 'no-plays-in-year' ? 'tierB.noPlays'
        : reason === 'missing-csv' ? 'tierB.noHistory' : 'tierB.parseError';
    } finally {
      if (version === importVersion) {
        isParsingTierB = false;
        loadingCatalog = false;
        catalogProgress = '';
        catalogRequest = undefined;
      }
    }
  }

  async function fillCatalog(byName: boolean) {
    if (!sources || isParsingTierB || !availability.configured) return;
    const version = ++importVersion;
    const { imported, official, missingArtwork } = sources;
    const controller = catalogRequest = new AbortController();
    loadingCatalog = true;
    isParsingTierB = true;
    tierBFailure = null;
    try {
      const [api, history] = await Promise.all([import('./lib/api/history-catalog'), loadTierBParser()]);
      if (version !== importVersion) return;
      const dataset = byName
        ? await api.searchHistory(imported.dataset, availability.tokenEndpoint, controller.signal, catalogProgressFor(version), missingArtwork)
        : await api.hydrateHistory(imported.dataset, availability.tokenEndpoint, controller.signal, catalogProgressFor(version));
      if (version !== importVersion) return;
      const next = history.historySources({ ...imported, dataset }, official);
      if (next.tierB.chart.covers <= sources.tierB.chart.covers && next.tierB.chart.details <= sources.tierB.chart.details) {
        tierBFailure = 'tierB.noMatches';
        return;
      }
      player?.stop();
      sources = next;
      if (activeDataset) activeDataset = next.dataset;
    } catch (error) {
      if (version === importVersion) showLoadError(error, 'import');
    } finally {
      if (version === importVersion) {
        loadingCatalog = false;
        catalogProgress = '';
        isParsingTierB = false;
        catalogRequest = undefined;
      }
    }
  }

  function handleClearTierB() {
    if (!sources) return;
    closeTierBModal();
    player?.stop();
    activeDataset = sources.official ?? null;
    sources = null;
    tierBFailure = null;
    if (!activeDataset) view = 'landing';
  }

  onDestroy(() => {
    authorization?.abort();
    catalogRequest?.abort();
    player?.destroy();
    void musicKitModPromise?.then((mk) => mk.clearInMemoryMusicTokens()).catch(() => {});
  });
</script>

{#if !reportState && ((initialSample && isLoading && !launchActive) || resumingMount || (launchActive && launchCovered))}
  <div class="sample-loading" role="status" aria-label={i18n.t('landing.loading')}><Wordmark /></div>
{:else if view === 'landing' || !reportState}
  <LandingView
    importOpen={tierBOpen}
    {isLoading}
    onConnectAppleMusic={requestAppleMusic}
    onOpenTierB={() => void openTierBModal()}
    onWarmReport={warmReport}
    onLoadError={error => showLoadError(error, 'landing')}
    {appleConnected}
    onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
  />
{:else if (reportState.kind === 'ready' || reportState.kind === 'sparse') && StoryShellComponent && player && onReportAction}
  {#key activeDataset}
    <StoryShellComponent
      bind:this={storyShell}
      report={reportState.report}
      demoVariant={activeDataset?.source === 'demo' ? currentSample : undefined}
      warning={reportState.kind === 'ready' ? reportState.warning : undefined}
      {player}
      {onReportAction}
      onLoadError={(error: unknown) => showLoadError(error, 'chapter')}
      onPrepareAppleMusic={prepareAppleMusic}
      onConnectAppleMusic={() => requestAppleMusic()}
      onBackToLanding={backToLanding}
      onOpenTierB={() => void openTierBModal()}
      {appleConnected}
      canConnectHistory={availability.configured && activeDataset?.source === 'local' && !sources?.official}
      onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
    />
  {/key}
{:else if EdgeStateViewComponent}
  <EdgeStateViewComponent
    state={reportState}
    onBackToLanding={backToLanding}
    onRetry={retryEdgeState}
    onOpenSample={() => void openSample('curator-2026')}
    onOpenHistory={() => void openTierBModal()}
  />
{/if}

{#if TierBModalComponent}
  <div class="sheet-palette" {...(storyShell?.getSheetPalette() ?? { 'data-surface': 'dark' })}>
    <TierBModalComponent
      open={tierBOpen && !browserGuide}
      existing={tierB}
      catalogAvailable={availability.configured}
      {loadingCatalog}
      {catalogProgress}
      onFillCatalog={fillCatalog}
      onConnectAppleMusic={() => requestAppleMusic()}
      year={importYear}
      isParsing={isParsingTierB}
      errorMessage={tierBError}
      onClose={closeTierBModal}
      onSelectFile={handleSelectTierBFile}
      onClearTierB={handleClearTierB}
    />
  </div>
{/if}

{#if browserGuide}
  <BrowserGuide wechat={embedded?.channel === 'wechat'} onClose={() => browserGuide = undefined} onContinue={connectHere} />
{/if}

<ReportLaunchStage
  active={launchActive}
  onCovered={() => launchCovered = true}
  origin={launchOrigin}
  label={launchLabel}
  mode={launchMode}
  stage={launchStage}
  hasPreviews={launchHasPreviews}
  onOpenLogin={openAppleLogin}
  onStopWaiting={waitingForApple ? () => authorization?.abort() : undefined}
/>

<dialog class="reload" bind:this={reloadNotice} aria-labelledby="reload-message" onclose={() => stopReload?.()}>
  <p id="reload-message" {@attach node => fitReading(node, i18n.locale)}>{i18n.t(activeDataset ? 'common.reportLoadFailed' : 'common.loadFailed')}</p>
  <form method="dialog">
    <button data-action="reload-cancel" type="submit">{i18n.t('common.close')}</button>
    <button data-action="reload-confirm" type="button" onclick={() => location.reload()}>{i18n.t('common.reload')}</button>
  </form>
</dialog>

<style>
  .sheet-palette {
    display: contents;
  }

  .sample-loading {
    display: grid;
    min-height: 100dvh;
    place-items: center;
    color: #f1ebe2;
  }

  .reload {
    --dialog-inset: 16px;
    --button-radius: var(--radius-md);
    width: min(340px, calc(100% - 40px));
    padding: 25px var(--dialog-inset) var(--dialog-inset);
    background: #24211e;
    color: #f4efe8;
    border: 0;
    outline: 1px solid #ffffff24;
    outline-offset: -1px;
    border-radius: calc(var(--button-radius) + var(--dialog-inset));
    font-family: var(--font-ui);
  }

  .reload::backdrop {
    background: rgb(0 0 0 / 55%);
  }

  p {
    margin: 0 4px 20px;
    font-size: 16px;
    line-height: 1.5;
    text-wrap: pretty;
  }

  form {
    display: flex;
    gap: 10px;
  }

  button {
    flex: 1;
    min-height: 44px;
    border-radius: var(--button-radius);
    border: 1px solid #ffffff40;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font-size: 15px;
  }

  button[type="button"] {
    background: #f4efe8;
    color: #24211e;
  }
</style>
