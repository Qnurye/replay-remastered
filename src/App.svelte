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

  const EXPECTED_YEAR = 2026;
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
  let tierBFailed = $state(false);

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
    if (!TierBModalComponent) {
      TierBModalComponent = (await import('./lib/components/TierBModal.svelte')).default;
    }
    tierBOpen = true;
  }

  const tierBError = $derived(tierBFailed ? i18n.t('tierB.parseError') : null);

  $effect(() => {
    document.documentElement.lang = i18n.meta.htmlLang;
  });

  onMount(() => {
    if (availability.configured) {
      void loadMusicKit().then((mk) => {
        void mk.prepareMusicKit(availability.tokenEndpoint).catch(() => {});
        void mk
          .tryRestoreAppleSession(availability.tokenEndpoint)
          .then((session) => {
            if (session) appleConnected = true;
          })
          .catch(() => {});
      });
    }
  });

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
    const [mk, api] = await Promise.all([loadMusicKit(), import('./lib/api/apple-music')]);
    const session = await mk.authorizeAppleMusic(availability.tokenEndpoint, { forceReauth });
    appleConnected = true;
    try {
      return await api.fetchMusicSummaries(session, EXPECTED_YEAR);
    } catch (error) {
      if (forceReauth || !api.isAppleMusicAuthError(error)) throw error;
      mk.invalidateSavedAppleSession();
      appleConnected = false;
      return loadLiveDataset(true);
    }
  }

  async function connectAppleMusic(forceReauth = false) {
    player?.stop();

    if (!availability.configured) {
      activeDataset = null;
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
      activeDataset = null;
      forcedErrorState = null;
      view = 'landing';
    }
  }

  function backToLanding() {
    player?.stop();
    view = 'landing';
  }

  function retryEdgeState() {
    void connectAppleMusic();
  }

  async function handleSelectTierBFile(file: File) {
    isParsingTierB = true;
    tierBFailed = false;
    try {
      const [{ parsePlayHistoryImport }] = await Promise.all([import('./lib/tier-b'), ensureReportDeps()]);
      const imported = await parsePlayHistoryImport(file);
      tierB = imported.tierB;
      if (!activeDataset || activeDataset.source === 'local' || view === 'landing' || forcedErrorState) {
        activeDataset = imported.dataset;
        if (!imported.dataset.songs.length) await ensureEdgeStateView();
        forcedErrorState = null;
        view = 'report';
        tierBOpen = false;
      }
    } catch {
      tierBFailed = true;
    } finally {
      isParsingTierB = false;
    }
  }

  function handleClearTierB() {
    tierB = null;
    tierBFailed = false;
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
  <StoryShellComponent
    report={reportState.report}
    warning={reportState.kind === 'ready' ? reportState.warning : undefined}
    sparseNotice={reportState.kind === 'sparse' ? reportState.message : undefined}
    {player}
    onBackToLanding={backToLanding}
    onOpenTierB={() => void openTierBModal()}
    {appleConnected}
    onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
  />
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
    isParsing={isParsingTierB}
    errorMessage={tierBError}
    onClose={() => (tierBOpen = false)}
    onSelectFile={(file: File) => void handleSelectTierBFile(file)}
    onClearTierB={handleClearTierB}
  />
{/if}
