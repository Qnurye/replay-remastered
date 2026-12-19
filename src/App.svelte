<script lang="ts">
  import { onDestroy, onMount, type Component } from 'svelte';
  import type {
    ReplayDataset,
    ReportState,
    TierBEnrichment,
  } from './lib/types';
  import type { PreviewPlayerController } from './lib/audio/preview-player';
  import type { MessageKey } from './lib/i18n';
  import { i18n } from './lib/i18n/store.svelte';
  import LandingView from './lib/components/LandingView.svelte';
  import { linkedSample, REPORT_YEAR } from './lib/season';
  import { count, startVisit } from './lib/count';
  import { reportCounter } from './lib/metrics';

  const SESSION_KEY = 'replay-rewritten:apple-music-session:v1';
  const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
  const ERROR_TITLE_KEYS: Record<ErrorCode, MessageKey> = {
    'auth-cancelled': 'edge.authCancelled',
    'auth-unavailable': 'edge.authUnavailable',
    network: 'edge.networkError',
    'no-developer-token': 'edge.noToken',
  };

  type ErrorCode = Extract<ReportState, { kind: 'error' }>['code'];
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
  let activeDataset = $state<ReplayDataset | null>(null);
  let forcedErrorState = $state<Extract<ReportState, { kind: 'error' }> | null>(null);
  let tierB = $state<TierBEnrichment | null>(null);
  let isLoading = $state(false);
  let appleConnected = $state(hasStoredAppleSession());

  let tierBOpen = $state(false);
  let isParsingTierB = $state(false);
  let tierBFailure = $state<'tierB.parseError' | 'tierB.noPlays' | null>(null);
  let importVersion = 0;
  const enrichLiveReport = $derived(view === 'report' && activeDataset?.source === 'apple-music' && activeDataset.songs.length > 0);
  const importYear = $derived(enrichLiveReport && activeDataset ? activeDataset.year : REPORT_YEAR);
  const onReportAction = $derived(activeDataset ? reportCounter(activeDataset, count) : undefined);

  let StoryShellComponent = $state.raw<Component<any> | null>(null);
  let EdgeStateViewComponent = $state.raw<Component<any> | null>(null);
  let TierBModalComponent = $state.raw<Component<any> | null>(null);
  let buildReportStateFn = $state.raw<BuildReportStateFn | null>(null);
  let player = $state.raw<PreviewPlayerController | null>(null);

  let musicKitModPromise: Promise<typeof import('./lib/api/musickit')> | null = null;
  let reportDepsPromise: Promise<void> | null = null;

  function loadMusicKit() {
    musicKitModPromise ??= import('./lib/api/musickit');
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
    });
    return reportDepsPromise;
  }

  function warmReport() {
    void ensureReportDeps();
  }

  async function ensureEdgeStateView() {
    if (!EdgeStateViewComponent) {
      EdgeStateViewComponent = (await import('./lib/components/EdgeStateView.svelte')).default;
    }
  }

  async function openTierBModal() {
    if (isLoading) return;
    if (!TierBModalComponent) {
      TierBModalComponent = (await import('./lib/components/TierBModal.svelte')).default;
    }
    tierBFailure = null;
    tierBOpen = true;
  }

  function closeTierBModal() {
    importVersion++;
    isParsingTierB = false;
    tierBOpen = false;
  }

  const tierBError = $derived(tierBFailure ? i18n.t(tierBFailure, { year: importYear }) : null);

  $effect(() => {
    document.documentElement.lang = i18n.meta.htmlLang;
  });

  onMount(() => {
    startVisit();
    const sample = linkedSample(location.search);
    if (sample) void openSample(sample);
    else prepareAppleMusic();
  });

  function prepareAppleMusic() {
    if (!availability.configured) return;
    void loadMusicKit().then(async (mk) => {
      void mk.prepareMusicKit(availability.tokenEndpoint).catch(() => {});
      const session = await mk.tryRestoreAppleSession(availability.tokenEndpoint);
      if (session) appleConnected = true;
    }).catch(() => {
      musicKitModPromise = null;
    });
  }

  async function openSample(id: NonNullable<ReturnType<typeof linkedSample>>) {
    isLoading = true;
    try {
      const [{ loadDemoScenario }] = await Promise.all([import('./lib/demo/datasets'), ensureReportDeps()]);
      const scenario = loadDemoScenario(id);
      if (scenario.kind !== 'dataset') return;
      tierB = null;
      activeDataset = scenario.dataset;
      view = 'report';
      count({ event: 'demo_start' });
    } catch {
      reportDepsPromise = null;
      clearSampleLink();
      prepareAppleMusic();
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
      return forcedErrorState;
    }
    if (!activeDataset || !buildReportStateFn) {
      return null;
    }
    return buildReportStateFn(activeDataset, tierB ?? undefined);
  });

  $effect(() => {
    if (reportState && reportState.kind !== 'ready' && reportState.kind !== 'sparse') {
      void ensureEdgeStateView();
    }
  });

  function errorState(code: ErrorCode): Extract<ReportState, { kind: 'error' }> {
    return {
      kind: 'error',
      code,
      message: i18n.t(ERROR_TITLE_KEYS[code]),
      detail: code === 'auth-unavailable' ? i18n.t('edge.popupHint') : '',
    };
  }

  async function loadLiveDataset(forceReauth: boolean): Promise<ReplayDataset> {
    const mk = await loadMusicKit();
    const [session, api] = await Promise.all([
      mk.authorizeAppleMusic(availability.tokenEndpoint, { forceReauth }),
      import('./lib/api/apple-music'),
    ]);
    appleConnected = true;
    try {
      return await api.fetchMusicSummaries(session, REPORT_YEAR);
    } catch (error) {
      if (forceReauth || !api.isAppleMusicAuthError(error)) throw error;
      mk.invalidateSavedAppleSession();
      appleConnected = false;
      return loadLiveDataset(true);
    }
  }

  async function connectAppleMusic(forceReauth = false) {
    if (isLoading) return;
    count({ event: 'connect_click' });
    clearSampleLink();
    closeTierBModal();
    player?.stop();
    tierB = null;
    activeDataset = null;
    view = 'landing';

    if (!availability.configured) {
      await ensureEdgeStateView();
      forcedErrorState = errorState('no-developer-token');
      view = 'report';
      return;
    }

    isLoading = true;
    forcedErrorState = null;
    try {
      const [dataset] = await Promise.all([loadLiveDataset(forceReauth), ensureReportDeps()]);
      activeDataset = dataset;
      if (!dataset.songs.length) await ensureEdgeStateView();
      view = 'report';
    } catch (error) {
      const [mk, api] = await Promise.all([loadMusicKit(), import('./lib/api/apple-music'), ensureEdgeStateView()]);
      mk.clearInMemoryMusicTokens();
      if (api.isAppleMusicAuthError(error)) {
        mk.invalidateSavedAppleSession();
        appleConnected = false;
      }
      activeDataset = null;
      const rawMessage = mk.describeMusicKitError(error);
      const isNoToken = /no-developer-token/i.test(rawMessage);
      const isCancelled = /auth-cancelled|cancel|abort|denied|closed|拒绝|取消/i.test(rawMessage);
      const isUnavailable = /auth-unavailable|musickit|popup|configure|unavailable|授权失败|不可用/i.test(
        rawMessage,
      );
      forcedErrorState = errorState(
        isNoToken ? 'no-developer-token' : isCancelled ? 'auth-cancelled' : isUnavailable ? 'auth-unavailable' : 'network',
      );
      view = 'report';
    } finally {
      isLoading = false;
    }
  }

  async function handleDisconnectAppleMusic() {
    const mk = await loadMusicKit();
    await mk.disconnectAppleMusic();
    appleConnected = false;
    if (view === 'report' && activeDataset?.source === 'apple-music') {
      player?.stop();
      tierB = null;
      activeDataset = null;
      forcedErrorState = null;
      view = 'landing';
    }
  }

  function backToLanding() {
    player?.stop();
    clearSampleLink();
    if (activeDataset?.source === 'demo') prepareAppleMusic();
    if (activeDataset?.source === 'apple-music') tierB = null;
    activeDataset = null;
    forcedErrorState = null;
    view = 'landing';
  }

  function retryEdgeState() {
    void connectAppleMusic();
  }

  async function handleSelectTierBFile(file: File) {
    if (isParsingTierB || isLoading) return;
    const version = ++importVersion;
    const year = importYear;
    const enrich = enrichLiveReport;
    isParsingTierB = true;
    tierBFailure = null;
    count({ event: 'import_start' });
    try {
      const [history] = await Promise.all([import('./lib/tier-b'), ensureReportDeps()]);
      if (enrich) {
        const stats = await history.parseTierBFile(file, year);
        if (version === importVersion) tierB = stats;
      } else {
        const imported = await history.parsePlayHistoryImport(file, year);
        if (version !== importVersion) return;
        player?.stop();
        clearSampleLink();
        tierB = imported.tierB;
        activeDataset = imported.dataset;
        forcedErrorState = null;
        view = 'report';
        tierBOpen = false;
      }
    } catch (error) {
      if (version !== importVersion) return;
      count({ event: 'import_error' });
      tierBFailure = error instanceof Error && error.message === 'no-plays-in-year' ? 'tierB.noPlays' : 'tierB.parseError';
    } finally {
      if (version === importVersion) isParsingTierB = false;
    }
  }

  function handleClearTierB() {
    tierB = null;
    tierBFailure = null;
    if (activeDataset?.source === 'local') {
      player?.stop();
      activeDataset = null;
      view = 'landing';
    }
  }

  onDestroy(() => {
    player?.destroy();
    void musicKitModPromise?.then((mk) => mk.clearInMemoryMusicTokens());
  });
</script>

{#if view === 'landing' || !reportState}
  <LandingView
    {isLoading}
    onConnectAppleMusic={() => void connectAppleMusic()}
    onOpenTierB={() => void openTierBModal()}
    onWarmReport={warmReport}
    {tierB}
    {appleConnected}
    onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
  />
{:else if (reportState.kind === 'ready' || reportState.kind === 'sparse') && StoryShellComponent && player}
  {#key activeDataset}
    <StoryShellComponent
      report={reportState.report}
      warning={reportState.kind === 'ready' ? reportState.warning : undefined}
      sparseNotice={reportState.kind === 'sparse' ? reportState.message : undefined}
      {player}
      {onReportAction}
      onPrepareAppleMusic={prepareAppleMusic}
      onConnectAppleMusic={() => void connectAppleMusic()}
      onBackToLanding={backToLanding}
      onOpenTierB={() => void openTierBModal()}
      {appleConnected}
      onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
    />
  {/key}
{:else if EdgeStateViewComponent}
  <EdgeStateViewComponent
    state={reportState}
    onBackToLanding={backToLanding}
    onRetry={retryEdgeState}
    onOpenHistory={() => void openTierBModal()}
  />
{/if}

{#if TierBModalComponent}
  <TierBModalComponent
    open={tierBOpen}
    existing={tierB}
    year={importYear}
    isParsing={isParsingTierB}
    errorMessage={tierBError}
    onClose={closeTierBModal}
    onSelectFile={(file: File) => void handleSelectTierBFile(file)}
    onClearTierB={handleClearTierB}
  />
{/if}
