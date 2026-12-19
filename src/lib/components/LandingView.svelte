<script lang="ts">
  import type { Component } from 'svelte';
  import type { DemoScenarioId, DemoScenarioMeta } from '../types';
  import type { Locale, MessageKey } from '../i18n';
  import { i18n } from '../i18n/store.svelte';
  import { observeReducedMotion, tiltCard } from '../motion/reduced-motion';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import { trackPress } from '../ui/track-press';
  import { liquidGlass } from '../ui/liquid-glass';
  import LiquidLensSegmented from '../ui/LiquidLensSegmented.svelte';

  interface Props {
    scenarios: DemoScenarioMeta[];
    selectedScenarioId: DemoScenarioId;
    liveAuthConfigured: boolean;
    isLoading: boolean;
    previewCoverUrl?: string;
    previewTitle?: string;
    previewRibbon?: string[];
    onSelectPreviewPersona?: (id: DemoScenarioId) => void;
    onStartDemo: (id: DemoScenarioId) => void;
    onConnectAppleMusic: () => void;
    onOpenTierB: () => void;
    onWarmReport?: () => void;
    tierBLoaded?: boolean;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  let {
    scenarios,
    selectedScenarioId,
    liveAuthConfigured,
    isLoading,
    previewCoverUrl,
    previewTitle,
    previewRibbon,
    onSelectPreviewPersona,
    onStartDemo,
    onConnectAppleMusic,
    onOpenTierB,
    onWarmReport,
    tierBLoaded = false,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const LANDING_THEME_COLOR = '#0f0e0d';
  const TITLE_LIMIT: Record<Locale, number> = { zh: 14, en: 22 };
  const RIBBON_BANDS = 40;
  const PERSONA_KEYS: Partial<Record<DemoScenarioId, MessageKey>> = {
    'curator-2026': 'landing.personaCurator',
    'classical-archivist': 'landing.personaClassical',
    'singles-chaser': 'landing.personaSingles',
  };
  const LOCALES: { value: Locale; key: MessageKey }[] = [
    { value: 'zh', key: 'common.langZh' },
    { value: 'en', key: 'common.langEn' },
  ];

  let pickedPersonaId = $state<DemoScenarioId | null>(null);
  let menuOpen = $state(false);
  let SheetComponent = $state.raw<Component<any> | null>(null);
  let reducedMotion = $state(false);

  async function openMenu() {
    if (!SheetComponent) {
      SheetComponent = (await import('./NativeSheet.svelte')).default;
    }
    menuOpen = true;
  }

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', LANDING_THEME_COLOR);
  });

  const personas = $derived(scenarios.filter((scenario) => scenario.category === 'persona'));
  const activePersonaId = $derived(
    pickedPersonaId ??
      (personas.some((persona) => persona.id === selectedScenarioId) ? selectedScenarioId : personas[0]?.id) ??
      selectedScenarioId,
  );
  const activePersona = $derived(personas.find((persona) => persona.id === activePersonaId));
  const personaOptions = $derived(
    personas.map((persona) => ({ value: persona.id, label: personaLabel(persona), dot: persona.accentHex })),
  );
  const accent = $derived(activePersona?.accentHex ?? '#d9a066');
  const meshPalette = $derived(stagePalette(accent));
  const previewMatches = $derived(activePersonaId === selectedScenarioId);
  const coverUrl = $derived(previewMatches ? previewCoverUrl : undefined);

  const question = $derived.by(() => {
    const title = previewMatches ? previewTitle?.trim() : undefined;
    const text =
      title && [...title].length <= TITLE_LIMIT[i18n.locale]
        ? i18n.t('landing.questionWithTitle', { title })
        : i18n.t('landing.questionFallback');
    return text.replace(/(\p{L})-(\p{L})/gu, '$1\u2011$2');
  });

  const ribbon = $derived.by(() => {
    if (previewMatches && previewRibbon && previewRibbon.length > 0) return previewRibbon;
    const neighbours = personas.map((persona) => persona.accentHex).filter((hex) => hex !== accent);
    const spectrum = [accent, ...neighbours, accent];
    return Array.from({ length: RIBBON_BANDS }, (_, index) => {
      const position = (index / (RIBBON_BANDS - 1)) * (spectrum.length - 1);
      const from = spectrum[Math.floor(position)];
      const to = spectrum[Math.min(spectrum.length - 1, Math.ceil(position))];
      const blend = Math.round((position % 1) * 100);
      const shade = Math.round(10 + 34 * Math.abs(Math.sin(index * 1.7)));
      return `color-mix(in oklch, color-mix(in oklch, ${to} ${blend}%, ${from}), #11100f ${shade}%)`;
    });
  });

  const ribbonGradient = $derived(
    `linear-gradient(to bottom, ${ribbon
      .map((color, index) => `${color} ${((index / ribbon.length) * 100).toFixed(2)}% ${(((index + 1) / ribbon.length) * 100).toFixed(2)}%`)
      .join(', ')})`,
  );

  const rememberedLogin = $derived(liveAuthConfigured && appleConnected);
  const primary = $derived(
    liveAuthConfigured
      ? { label: i18n.t(rememberedLogin ? 'landing.openMine' : 'landing.connect'), run: onConnectAppleMusic }
      : { label: i18n.t('landing.openDemo'), run: () => onStartDemo(activePersonaId) },
  );
  const secondary = $derived(
    liveAuthConfigured
      ? { label: i18n.t('landing.tryDemo'), run: () => onStartDemo(activePersonaId) }
      : { label: i18n.t('landing.connect'), run: onConnectAppleMusic },
  );

  function personaLabel(persona: DemoScenarioMeta) {
    const key = PERSONA_KEYS[persona.id];
    return key ? i18n.t(key) : persona.title;
  }

  function pickPersona(value: string) {
    const persona = personas.find((candidate) => candidate.id === value);
    if (!persona) return;
    pickedPersonaId = persona.id;
    onSelectPreviewPersona?.(persona.id);
  }

  function pickFromMenu(id: DemoScenarioId) {
    menuOpen = false;
    onStartDemo(id);
  }

  function openTierB() {
    menuOpen = false;
    onOpenTierB();
  }

  function disconnectApple() {
    menuOpen = false;
    onDisconnectAppleMusic?.();
  }
</script>

<AmbientMesh palette={meshPalette} {reducedMotion} />

<section class="landing" data-surface="dark" aria-busy={isLoading} {@attach trackPress}>
  <header class="masthead">
    <p class="wordmark">{i18n.t('app.title')}</p>
    <button
      type="button"
      class="icon-button"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      use:liquidGlass={{ variant: 'pill' }}
      onclick={() => void openMenu()}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
      </svg>
    </button>
  </header>

  <div class="sleeve-wrap">
    <div class="sleeve-ribbon" class:is-still={reducedMotion} style={`background: ${ribbonGradient}`} aria-hidden="true"></div>
    <figure class="sleeve" style={`--sleeve-accent: ${accent}`} use:tiltCard={{ maxDeg: 4, disabled: reducedMotion }}>
      {#if coverUrl}
        <img class="cover" src={coverUrl} alt={previewTitle ?? ''} />
      {:else}
        <div class="vinyl" aria-hidden="true">
          <span class="vinyl-label"></span>
        </div>
      {/if}
      <span class="gloss" aria-hidden="true"></span>
    </figure>
  </div>

  <h1 class="question" lang={i18n.locale === 'zh' ? 'zh-CN' : 'en'}>{question}</h1>

  <div class="controls">
    {#if personas.length > 0}
      <LiquidLensSegmented
        options={personaOptions}
        value={activePersonaId}
        ariaLabel={i18n.t('landing.selectPersona')}
        onChange={pickPersona}
        compact
      />
    {/if}

    <div class="actions">
      <button
        type="button"
        class="primary"
        disabled={isLoading}
        onpointerenter={() => onWarmReport?.()}
        onfocus={() => onWarmReport?.()}
        onclick={primary.run}
      >
        {isLoading ? i18n.t(rememberedLogin ? 'landing.loading' : 'landing.connecting') : primary.label}
      </button>
      <button
        type="button"
        class="secondary"
        disabled={isLoading}
        use:liquidGlass={{ variant: 'control' }}
        onpointerenter={() => onWarmReport?.()}
        onfocus={() => onWarmReport?.()}
        onclick={secondary.run}
      >
        <span class="secondary-label">{secondary.label}</span>
      </button>
    </div>

    {#if rememberedLogin}
      <p class="session" role="status">
        <span class="session-dot" aria-hidden="true"></span>
        <span class="session-text">{i18n.t('common.sessionSaved')}</span>
        {#if onDisconnectAppleMusic}
          <button type="button" class="session-exit" disabled={isLoading} onclick={disconnectApple}>
            {i18n.t('common.signOutShort')}
          </button>
        {/if}
      </p>
    {/if}
  </div>
</section>

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

{#if SheetComponent}
<div class="sheet-palette">
  <SheetComponent open={menuOpen} title={i18n.t('common.menu')} tint={68} blur={14} onClose={() => (menuOpen = false)}>
    <ul class="group">
      <li class="row">
        <span class="row-title">{i18n.t('common.language')}</span>
        <div class="locale-switch" role="radiogroup" aria-label={i18n.t('common.language')} style={`--locale-index: ${i18n.locale === 'zh' ? 0 : 1}`}>
          <span class="locale-thumb" aria-hidden="true"></span>
          {#each LOCALES as option (option.value)}
            <button
              type="button"
              role="radio"
              class="locale-option"
              lang={option.value === 'zh' ? 'zh-CN' : 'en'}
              aria-checked={i18n.locale === option.value}
              onclick={() => i18n.setLocale(option.value)}
            >
              {i18n.t(option.key)}
            </button>
          {/each}
        </div>
      </li>
    </ul>

    {#if personas.length > 0}
      <h3 class="group-title">{i18n.t('common.demoPersonas')}</h3>
      <ul class="group">
        {#each personas as persona (persona.id)}
          <li>
            <button type="button" class="option" disabled={isLoading} onclick={() => pickFromMenu(persona.id)}>
              <span class="pill-dot" style={`background: ${persona.accentHex}`} aria-hidden="true"></span>
              <span class="option-title">{personaLabel(persona)}</span>
              {@render chevron()}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <ul class="group group-spaced">
      <li>
        <button type="button" class="option" disabled={isLoading} onclick={openTierB}>
          <span class="option-title">{i18n.t('common.localHistory')}</span>
          <span class="option-value">{i18n.t(tierBLoaded ? 'common.loaded' : 'common.import')}</span>
          {@render chevron()}
        </button>
      </li>
    </ul>

    {#if appleConnected && onDisconnectAppleMusic}
      <ul class="group group-spaced">
        <li>
          <button type="button" class="option option-destructive" disabled={isLoading} onclick={disconnectApple}>
            <span class="option-title">{i18n.t('common.signOut')}</span>
          </button>
        </li>
      </ul>
    {/if}
  </SheetComponent>
</div>
{/if}

<style>
  .landing,
  .sheet-palette {
    --bg: #11100f;
    --bg-elevated: #1c1a18;
    --bg-subtle: rgba(241, 235, 226, 0.06);
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --border: rgba(241, 235, 226, 0.14);
  }

  .sheet-palette {
    display: contents;
  }

  .landing {
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 4px) clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom) + clamp(14px, 3dvh, 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(14px, 3dvh, 24px);
    overflow-x: clip;
    color: var(--text-primary);
  }

  .masthead {
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 48px;
  }

  .wordmark {
    margin: 0;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 21px;
    letter-spacing: -0.01em;
  }

  .icon-button {
    --glass-press-scale: 1.12;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .icon-button:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .sleeve-wrap {
    --sleeve-size: min(280px, 68vw, 36dvh);

    position: relative;
    flex-shrink: 0;
    width: calc(var(--sleeve-size) + 16px);
    height: var(--sleeve-size);
    margin-top: clamp(0px, 2dvh, 24px);
  }

  .sleeve-ribbon {
    position: absolute;
    top: 6px;
    bottom: 6px;
    right: 0;
    width: 32px;
    border-radius: 0 3px 3px 0;
    animation: peek 7s var(--ease-tactile) infinite;
    transition: background 680ms var(--ease-color);
  }

  .sleeve-ribbon.is-still {
    animation: none;
  }

  @keyframes peek {
    0%,
    78%,
    100% {
      transform: translate3d(0, 0, 0);
    }
    86% {
      transform: translate3d(3px, 0, 0);
    }
  }

  .sleeve {
    --tilt-gx: 50%;
    --tilt-gy: 50%;

    position: absolute;
    top: 0;
    left: 0;
    width: var(--sleeve-size);
    height: var(--sleeve-size);
    margin: 0;
    overflow: hidden;
    border-radius: 3px;
    background: #191715;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.06) inset,
      0 30px 70px -30px rgba(0, 0, 0, 0.8);
    transition: transform 320ms var(--ease-tactile);
  }

  .cover {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .vinyl {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background:
      radial-gradient(circle at 30% 25%, color-mix(in oklch, var(--sleeve-accent) 55%, transparent), transparent 60%),
      linear-gradient(135deg, color-mix(in oklch, var(--sleeve-accent) 70%, #11100f), #11100f 85%);
    transition: background 680ms var(--ease-color);
  }

  .vinyl::before {
    content: '';
    width: 82%;
    aspect-ratio: 1;
    border-radius: 50%;
    background:
      conic-gradient(from 210deg, rgba(255, 255, 255, 0.08), transparent 18%, rgba(255, 255, 255, 0.05) 42%, transparent 60%, rgba(255, 255, 255, 0.07) 84%, transparent),
      repeating-radial-gradient(circle, #121110 0 2px, #1a1917 2px 3px);
    box-shadow: 0 18px 40px -18px rgba(0, 0, 0, 0.9);
    grid-area: 1 / 1;
  }

  .vinyl-label {
    grid-area: 1 / 1;
    width: 30%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, #11100f 0 6%, var(--sleeve-accent) 7% 100%);
    transition: background 680ms var(--ease-color);
  }

  .gloss {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(circle at var(--tilt-gx) var(--tilt-gy), rgba(255, 255, 255, 0.1), transparent 55%);
  }

  .question {
    margin: 0;
    max-width: 100%;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(22px, min(6.4vw, 3.6dvh), 28px);
    line-height: 1.3;
    text-align: center;
    text-wrap: balance;
  }

  .controls {
    align-self: stretch;
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: clamp(10px, 2dvh, 16px);
  }

  .pill-dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .primary,
  .secondary {
    position: relative;
    min-height: 50px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .primary {
    background: var(--text-primary);
    color: #11100f;
  }

  .secondary {
    --glass-press-scale: 1.047, 1.073;
    background: transparent;
    color: var(--text-primary);
  }

  .primary:active:not(:disabled) {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .primary:focus-visible,
  .secondary:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .primary:disabled,
  .secondary:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .session {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: -4px 0 0;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .session-dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #7fc79a;
  }

  .session-text {
    min-width: 0;
  }

  .session-exit {
    min-height: 44px;
    padding: 0 6px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-primary);
    text-decoration: underline;
    text-decoration-color: var(--border);
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .session-exit:hover,
  .session-exit:focus-visible {
    text-decoration-color: currentColor;
    outline: none;
  }

  .session-exit:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .group-title {
    margin: 18px 16px 7px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .group {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .group-spaced {
    margin-top: 22px;
  }

  .group li {
    position: relative;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding: 8px 8px 8px 16px;
    font-family: var(--font-ui);
  }

  .row-title {
    min-width: 0;
    font-size: 15px;
    color: var(--text-primary);
  }

  .locale-switch {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    flex-shrink: 0;
    width: 168px;
    height: 34px;
    padding: 2px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .locale-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc(50% - 2px);
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 22%, #2a2724);
    box-shadow:
      0 0 0 0.5px rgba(255, 255, 255, 0.1) inset,
      0 3px 8px rgba(0, 0, 0, 0.28);
    transform: translate3d(calc(var(--locale-index) * 100%), 0, 0);
    transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  .locale-option {
    position: relative;
    z-index: 1;
    min-width: 0;
    padding: 0 8px;
    border: 0;
    border-radius: 999px;
    background: none;
    font-family: var(--font-ui);
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 200ms ease;
  }

  .locale-option[aria-checked='true'] {
    color: var(--text-primary);
  }

  .locale-option:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: -2px;
  }

  .group li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 16px;
    right: 0;
    z-index: 1;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
    pointer-events: none;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 50px;
    padding: 10px 16px;
    border: 0;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms ease;
  }

  .option:hover,
  .option:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    outline: none;
  }

  .option:active:not(:disabled) {
    background-color: color-mix(in srgb, var(--text-primary) 12%, transparent);
    transition-duration: 0ms;
  }

  .option:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .option-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 15px;
    color: var(--text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .option-value {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--text-muted);
  }

  .option-destructive .option-title {
    text-align: center;
    color: #ff8a7a;
  }

  .chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
  }

  @media (prefers-reduced-motion: reduce) {
    .locale-thumb {
      transition: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sleeve-ribbon {
      animation: none;
    }
  }
</style>
