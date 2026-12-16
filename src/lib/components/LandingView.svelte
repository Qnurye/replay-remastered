<script lang="ts">
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { DemoScenarioId, DemoScenarioMeta } from '../types';
  import { dialogFocus, observeReducedMotion, tiltCard } from '../motion/transition';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import { liquidGlass } from '../ui/liquid-glass';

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
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const SHORT_TITLE_LIMIT = 14;
  const RIBBON_BANDS = 40;
  const SHORT_LABELS: Partial<Record<DemoScenarioId, string>> = {
    'curator-2026': '唱片漫游者',
    'classical-archivist': '古典收藏家',
    'singles-chaser': '追新单曲派',
  };

  let pickedPersonaId = $state<DemoScenarioId | null>(null);
  let menuOpen = $state(false);
  let reducedMotion = $state(false);

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  const personas = $derived(scenarios.filter((scenario) => scenario.category === 'persona'));
  const edges = $derived(scenarios.filter((scenario) => scenario.category === 'edge'));
  const activePersonaId = $derived(
    pickedPersonaId ??
      (personas.some((persona) => persona.id === selectedScenarioId) ? selectedScenarioId : personas[0]?.id) ??
      selectedScenarioId,
  );
  const activePersona = $derived(personas.find((persona) => persona.id === activePersonaId));
  const accent = $derived(activePersona?.accentHex ?? '#d9a066');
  const meshPalette = $derived(stagePalette(accent));
  const previewMatches = $derived(activePersonaId === selectedScenarioId);
  const coverUrl = $derived(previewMatches ? previewCoverUrl : undefined);

  const question = $derived.by(() => {
    const title = previewMatches ? previewTitle?.trim() : undefined;
    return title && [...title].length <= SHORT_TITLE_LIMIT ? `《${title}》的背面，放哪首？` : '第一名的背面，放哪首？';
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
      ? { label: rememberedLogin ? '打开我的年度报告' : '连接 Apple Music', run: onConnectAppleMusic }
      : { label: '翻开示例', run: () => onStartDemo(activePersonaId) },
  );
  const secondary = $derived(
    liveAuthConfigured
      ? { label: '先翻一张示例', run: () => onStartDemo(activePersonaId) }
      : { label: '连接 Apple Music', run: onConnectAppleMusic },
  );

  function personaLabel(persona: DemoScenarioMeta) {
    return SHORT_LABELS[persona.id] ?? persona.title;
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

  function handleKeydown(event: KeyboardEvent) {
    if (!menuOpen || event.key !== 'Escape') return;
    event.preventDefault();
    menuOpen = false;
  }

  function drawerUp(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 220,
      easing: expoOut,
      css: (_t, u) => `transform: translate3d(0, calc(${(u * 100).toFixed(2)}% + ${(u * 24).toFixed(2)}px), 0)`,
    };
  }

  function fade(_node: Element): TransitionConfig {
    return { duration: reducedMotion ? 0 : 220, css: (t) => `opacity: ${t}` };
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={meshPalette} {reducedMotion} />

<section class="landing" aria-busy={isLoading}>
  <header class="masthead">
    <p class="imprint">
      <span class="wordmark">Replay, Rewritten</span>
      <span class="tag">示例</span>
    </p>
    <button
      type="button"
      class="icon-button"
      aria-label="菜单"
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      use:liquidGlass={{ variant: 'pill' }}
      onclick={() => (menuOpen = true)}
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
        <img class="cover" src={coverUrl} alt={previewTitle ? `《${previewTitle}》封面` : '年度第一名封面'} />
      {:else}
        <div class="vinyl" aria-hidden="true">
          <span class="vinyl-label"></span>
        </div>
      {/if}
      <span class="gloss" aria-hidden="true"></span>
    </figure>
  </div>

  <h1 class="question">{question}</h1>

  <div class="controls">
    {#if personas.length > 0}
      <div class="pills" role="group" aria-label="示例听众">
        {#each personas as persona (persona.id)}
          <button
            type="button"
            class="pill"
            aria-pressed={persona.id === activePersonaId}
            use:liquidGlass={{ variant: 'pill' }}
            onclick={() => {
              pickedPersonaId = persona.id;
              onSelectPreviewPersona?.(persona.id);
            }}
          >
            <span class="pill-dot" style={`background: ${persona.accentHex}`} aria-hidden="true"></span>
            <span class="pill-label">{personaLabel(persona)}</span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="actions">
      <button type="button" class="primary" disabled={isLoading} onclick={primary.run}>
        {isLoading ? (rememberedLogin ? '正在读取' : '正在连接') : primary.label}
      </button>
      <button
        type="button"
        class="secondary"
        disabled={isLoading}
        use:liquidGlass={{ variant: 'control' }}
        onclick={secondary.run}
      >
        <span class="secondary-label">{secondary.label}</span>
      </button>
    </div>

    {#if rememberedLogin}
      <p class="session" role="status">
        <span class="session-dot" aria-hidden="true"></span>
        <span class="session-text">已记住 Apple Music 登录状态</span>
        {#if onDisconnectAppleMusic}
          <button type="button" class="session-exit" disabled={isLoading} onclick={disconnectApple}>退出登录</button>
        {/if}
      </p>
    {/if}
  </div>
</section>

{#snippet option(dot: string | undefined, title: string, subtitle: string, run: () => void)}
  <li>
    <button type="button" class="option" disabled={isLoading} onclick={run}>
      {#if dot}
        <span class="pill-dot" style={`background: ${dot}`} aria-hidden="true"></span>
      {/if}
      <span class="option-text">
        <span class="option-title">{title}</span>
        <span class="option-subtitle">{subtitle}</span>
      </span>
      <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </li>
{/snippet}

{#if menuOpen}
  <div class="drawer-layer">
    <button type="button" class="backdrop" tabindex="-1" aria-label="关闭菜单" onclick={() => (menuOpen = false)} transition:fade></button>
    <div
      class="drawer"
      role="dialog"
      aria-modal="true"
      aria-label="菜单"
      tabindex="-1"
      {@attach dialogFocus}
      transition:drawerUp
    >
      <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 30, tint: 68, blur: 14 }}></div>
      <span class="grabber" aria-hidden="true"></span>
      <div class="drawer-head">
        <h2 class="drawer-title">菜单</h2>
        <button type="button" class="sheet-close" aria-label="关闭" use:liquidGlass={{ variant: 'pill' }} onclick={() => (menuOpen = false)}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <div class="drawer-body">
        {#if personas.length > 0}
          <h3 class="group-title">示例听众</h3>
          <ul class="group">
            {#each personas as persona (persona.id)}
              {@render option(persona.accentHex, persona.title, persona.subtitle, () => pickFromMenu(persona.id))}
            {/each}
          </ul>
        {/if}

        {#if edges.length > 0}
          <h3 class="group-title">边界状态</h3>
          <ul class="group">
            {#each edges as edge (edge.id)}
              {@render option(edge.accentHex, edge.title, edge.subtitle, () => pickFromMenu(edge.id))}
            {/each}
          </ul>
        {/if}

        {#if appleConnected && onDisconnectAppleMusic}
          <h3 class="group-title">Apple Music</h3>
          <ul class="group">
            {@render option(undefined, '退出 Apple Music 登录', '清除本机记住的登录状态，下次连接时重新授权', disconnectApple)}
          </ul>
        {/if}

        <h3 class="group-title">本机记录</h3>
        <ul class="group">
          {@render option(undefined, '导入 ZIP / CSV', '隐私导出的播放历史，只在本机解析', openTierB)}
        </ul>
      </div>
    </div>
  </div>
{/if}

<style>
  .landing {
    --bg: #11100f;
    --bg-elevated: #1c1a18;
    --bg-subtle: rgba(241, 235, 226, 0.06);
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --border: rgba(241, 235, 226, 0.14);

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
    color: var(--text-primary);
  }

  .masthead {
    align-self: stretch;
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 48px;
  }

  .imprint {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .wordmark {
    font-family: var(--font-display);
    font-style: italic;
    font-size: 21px;
    letter-spacing: -0.01em;
  }

  .tag {
    padding: 1px 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .icon-button {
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
    transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .icon-button:active {
    transform: scale(0.94);
    transition-duration: 90ms;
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

  .pills {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 8px;
    border: 0;
    border-radius: 999px;
    background-color: transparent;
    font-family: var(--font-ui);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 180ms ease,
      background-color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .pill::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    background: rgba(255, 255, 255, 0.24);
    opacity: 0;
    pointer-events: none;
    transition: opacity 180ms ease;
  }

  .pill[aria-pressed='true'] {
    background-color: rgba(255, 255, 255, 0.24);
    color: #ffffff;
    font-weight: 600;
  }

  .pill[aria-pressed='true']::after {
    opacity: 1;
  }

  .pill:active {
    transform: scale(0.96);
    transition-duration: 90ms;
  }

  .pill:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .pill-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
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
    background: transparent;
    color: var(--text-primary);
  }

  .primary:active:not(:disabled),
  .secondary:active:not(:disabled) {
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

  .drawer-layer {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    justify-content: center;
    align-items: flex-end;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: rgba(0, 0, 0, 0.44);
    cursor: default;
  }

  .drawer {
    --bg: #11100f;
    --bg-subtle: rgba(241, 235, 226, 0.06);
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --border: rgba(241, 235, 226, 0.14);

    position: relative;
    display: flex;
    flex-direction: column;
    width: min(calc(100% - 20px), calc(var(--stage-max-width) - 20px));
    max-height: min(80dvh, 720px);
    margin: 0 10px calc(env(safe-area-inset-bottom) + 10px);
    overflow: hidden;
    border-radius: 30px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    outline: none;
  }

  .drawer {
    isolation: isolate;
  }

  .sheet-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .drawer > :not(.sheet-glass) {
    position: relative;
    z-index: 1;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4.5px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .drawer-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 14px 8px 20px;
  }

  .drawer-title {
    margin: 0;
    font-family: var(--font-ui);
    font-weight: 600;
    font-size: 20px;
    letter-spacing: -0.01em;
  }

  .sheet-close {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .sheet-close:hover {
    color: var(--text-primary);
  }

  .sheet-close:active {
    transform: scale(0.9);
    transition-duration: 90ms;
  }

  .sheet-close:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .drawer-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 2px 16px 18px;
  }

  .group-title {
    margin: 18px 16px 7px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .group-title:first-child {
    margin-top: 6px;
  }

  .group {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .group li {
    position: relative;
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
    min-height: 56px;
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

  .option-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .option-title {
    font-size: 15px;
    color: var(--text-primary);
  }

  .option-subtitle {
    font-size: 12px;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .chevron {
    flex-shrink: 0;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
  }

  @media (prefers-reduced-motion: reduce) {
    .sleeve-ribbon {
      animation: none;
    }
  }
</style>
