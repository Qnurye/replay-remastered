<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type {
    DemoScenarioId,
    ReplayDataset,
    ReportState,
    TierBEnrichment,
  } from './lib/types';
  import type { Locale, MessageKey } from './lib/i18n';
  import { i18n } from './lib/i18n/store.svelte';
  import { buildReportState } from './lib/analytics';
  import {
    authorizeAppleMusic,
    clearInMemoryMusicTokens,
    describeMusicKitError,
    disconnectAppleMusic,
    getMusicKitAvailability,
    hasSavedAppleSession,
    invalidateSavedAppleSession,
    prepareMusicKit,
    tryRestoreAppleSession,
  } from './lib/api/musickit';
  import { fetchMusicSummaries, isAppleMusicAuthError } from './lib/api/apple-music';
  import { createPreviewPlayer } from './lib/audio/preview-player';
  import {
    DEMO_SCENARIOS,
    generateSampleTierBCsv,
    loadDemoScenario,
  } from './lib/demo/datasets';
  import { parseTierBCsvText, parseTierBFile } from './lib/tier-b';
  import LandingView from './lib/components/LandingView.svelte';
  import StoryShell from './lib/components/StoryShell.svelte';
  import EdgeStateView from './lib/components/EdgeStateView.svelte';
  import TierBModal from './lib/components/TierBModal.svelte';

  const EXPECTED_YEAR = 2026;
  const DEFAULT_SCENARIO: DemoScenarioId = 'curator-2026';
  const ERROR_TITLE_KEYS: Record<ErrorCode, MessageKey> = {
    'auth-cancelled': 'edge.authCancelled',
    'auth-unavailable': 'edge.authUnavailable',
    network: 'edge.networkError',
    'no-developer-token': 'edge.noToken',
  };
  const TIER_B_FAILURE: Record<Locale, string> = {
    zh: '无法读取这个文件，请选择播放历史 ZIP 或 CSV。',
    en: 'This file couldn’t be read. Choose a play history ZIP or CSV.',
  };

  type ErrorCode = Extract<ReportState, { kind: 'error' }>['code'];

  const player = createPreviewPlayer();
  const availability = getMusicKitAvailability();

  let view = $state<'landing' | 'report'>('landing');
  let selectedScenarioId = $state<DemoScenarioId>(DEFAULT_SCENARIO);
  let activeScenarioId = $state<DemoScenarioId | null>(null);
  let activeDataset = $state<ReplayDataset | null>(null);
  let forcedErrorState = $state<Extract<ReportState, { kind: 'error' }> | null>(null);
  let tierB = $state<TierBEnrichment | null>(null);
  let isLoading = $state(false);
  let appleConnected = $state(hasSavedAppleSession());

  let tierBOpen = $state(false);
  let isParsingTierB = $state(false);
  let tierBFailed = $state(false);

  const tierBError = $derived(tierBFailed ? TIER_B_FAILURE[i18n.locale] : null);

  $effect(() => {
    document.documentElement.lang = i18n.locale === 'zh' ? 'zh-CN' : 'en';
  });

  onMount(() => {
    if (availability.configured) {
      void prepareMusicKit(availability.tokenEndpoint).catch(() => {});
      void tryRestoreAppleSession(availability.tokenEndpoint)
        .then((session) => {
          if (session) appleConnected = true;
        })
        .catch(() => {});
    }
  });

  const previewScenario = $derived.by(() => {
    const id =
      selectedScenarioId === 'curator-2026' ||
      selectedScenarioId === 'classical-archivist' ||
      selectedScenarioId === 'singles-chaser'
        ? selectedScenarioId
        : DEFAULT_SCENARIO;
    const loaded = loadDemoScenario(id);
    if (loaded.kind !== 'dataset' || loaded.dataset.songs.length === 0) {
      return { coverUrl: undefined, title: undefined, ribbon: undefined };
    }
    const sorted = [...loaded.dataset.songs].sort((a, b) => a.rank - b.rank);
    return {
      coverUrl: sorted[0].artwork.url,
      title: sorted[0].name,
      ribbon: sorted.slice(0, 100).map((song) => song.artwork.bgColor),
    };
  });

  const reportState = $derived.by<ReportState | null>(() => {
    void i18n.locale;
    if (forcedErrorState) {
      return forcedErrorState;
    }
    if (!activeDataset) {
      return null;
    }
    return buildReportState(activeDataset, tierB ?? undefined);
  });

  function startDemo(id: DemoScenarioId) {
    player.stop();
    selectedScenarioId = id;
    activeScenarioId = id;
    forcedErrorState = null;

    const loaded = loadDemoScenario(id);
    if (loaded.kind === 'error') {
      activeDataset = null;
      forcedErrorState = {
        kind: 'error',
        code: loaded.code,
        message: loaded.message,
        detail: loaded.detail,
      };
    } else {
      activeDataset = loaded.dataset;
    }

    view = 'report';
  }

  function errorState(code: ErrorCode): Extract<ReportState, { kind: 'error' }> {
    return {
      kind: 'error',
      code,
      message: i18n.t(ERROR_TITLE_KEYS[code]),
      detail: code === 'auth-unavailable' ? i18n.t('edge.popupHint') : '',
    };
  }

  async function loadLiveDataset(forceReauth: boolean): Promise<ReplayDataset> {
    const session = await authorizeAppleMusic(availability.tokenEndpoint, { forceReauth });
    appleConnected = true;
    try {
      return await fetchMusicSummaries(session, EXPECTED_YEAR);
    } catch (error) {
      if (forceReauth || !isAppleMusicAuthError(error)) throw error;
      invalidateSavedAppleSession();
      appleConnected = false;
      return loadLiveDataset(true);
    }
  }

  async function connectAppleMusic(forceReauth = false) {
    player.stop();
    activeScenarioId = null;

    if (!availability.configured) {
      activeDataset = null;
      forcedErrorState = errorState('no-developer-token');
      view = 'report';
      return;
    }

    isLoading = true;
    forcedErrorState = null;
    try {
      activeDataset = await loadLiveDataset(forceReauth);
      view = 'report';
    } catch (error) {
      clearInMemoryMusicTokens();
      if (isAppleMusicAuthError(error)) {
        invalidateSavedAppleSession();
        appleConnected = false;
      }
      activeDataset = null;
      const rawMessage = describeMusicKitError(error);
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
    await disconnectAppleMusic();
    appleConnected = false;
    if (view === 'report' && activeDataset?.source === 'apple-music') {
      player.stop();
      activeDataset = null;
      forcedErrorState = null;
      view = 'landing';
    }
  }

  function backToLanding() {
    player.stop();
    view = 'landing';
  }

  function retryEdgeState() {
    if (activeScenarioId) {
      startDemo(activeScenarioId);
      return;
    }
    void connectAppleMusic();
  }

  async function handleSelectTierBFile(file: File) {
    isParsingTierB = true;
    tierBFailed = false;
    try {
      tierB = await parseTierBFile(file);
    } catch {
      tierBFailed = true;
    } finally {
      isParsingTierB = false;
    }
  }

  function handleLoadSampleTierB() {
    isParsingTierB = true;
    tierBFailed = false;
    try {
      const scenarioId = activeScenarioId ?? selectedScenarioId;
      const csv = generateSampleTierBCsv(scenarioId);
      tierB = parseTierBCsvText(csv, `sample-${scenarioId}-play-history.csv`);
    } catch {
      tierBFailed = true;
    } finally {
      isParsingTierB = false;
    }
  }

  function handleClearTierB() {
    tierB = null;
    tierBFailed = false;
  }

  onDestroy(() => {
    player.destroy();
    clearInMemoryMusicTokens();
  });
</script>

{#if view === 'landing' || !reportState}
  <LandingView
    scenarios={DEMO_SCENARIOS}
    {selectedScenarioId}
    liveAuthConfigured={availability.configured}
    {isLoading}
    previewCoverUrl={previewScenario.coverUrl}
    previewTitle={previewScenario.title}
    previewRibbon={previewScenario.ribbon}
    onSelectPreviewPersona={(id) => (selectedScenarioId = id)}
    onStartDemo={startDemo}
    onConnectAppleMusic={() => void connectAppleMusic()}
    onOpenTierB={() => (tierBOpen = true)}
    tierBLoaded={tierB !== null}
    {appleConnected}
    onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
  />
{:else if reportState.kind === 'ready' || reportState.kind === 'sparse'}
  <StoryShell
    report={reportState.report}
    warning={reportState.kind === 'ready' ? reportState.warning : undefined}
    sparseNotice={reportState.kind === 'sparse' ? reportState.message : undefined}
    scenarios={DEMO_SCENARIOS}
    currentScenarioId={activeScenarioId}
    {player}
    onSelectScenario={startDemo}
    onBackToLanding={backToLanding}
    onOpenTierB={() => (tierBOpen = true)}
    {appleConnected}
    onDisconnectAppleMusic={() => void handleDisconnectAppleMusic()}
  />
{:else}
  <EdgeStateView
    state={reportState}
    onBackToLanding={backToLanding}
    onTryDemo={() => startDemo(DEFAULT_SCENARIO)}
    onRetry={retryEdgeState}
    onOpenHistory={() => (tierBOpen = true)}
  />
{/if}

<TierBModal
  open={tierBOpen}
  existing={tierB}
  isParsing={isParsingTierB}
  errorMessage={tierBError}
  onClose={() => (tierBOpen = false)}
  onSelectFile={(file) => void handleSelectTierBFile(file)}
  onLoadSampleCsv={handleLoadSampleTierB}
  onClearTierB={handleClearTierB}
/>
