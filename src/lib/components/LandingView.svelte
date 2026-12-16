<script lang="ts">
  import type { DemoScenarioId, DemoScenarioMeta } from '../types';

  interface Props {
    scenarios: DemoScenarioMeta[];
    selectedScenarioId: DemoScenarioId;
    liveAuthConfigured: boolean;
    isLoading: boolean;
    onStartDemo: (id: DemoScenarioId) => void;
    onConnectAppleMusic: () => void;
    onOpenTierB: () => void;
  }

  let {
    scenarios,
    selectedScenarioId,
    liveAuthConfigured,
    isLoading,
    onStartDemo,
    onConnectAppleMusic,
    onOpenTierB,
  }: Props = $props();

  const REPORT_YEAR = 2026;
  const FALLBACK_SPECTRUM = ['#3b2f4a', '#7a4b3a', '#c98a4b', '#d9c38c', '#5f7f78', '#2c4a5e'];

  let pickedPersonaId = $state<DemoScenarioId | null>(null);

  const personas = $derived(scenarios.filter((scenario) => scenario.category === 'persona'));
  const edges = $derived(scenarios.filter((scenario) => scenario.category === 'edge'));
  const activePersonaId = $derived(
    pickedPersonaId ??
      (personas.some((persona) => persona.id === selectedScenarioId) ? selectedScenarioId : personas[0]?.id) ??
      selectedScenarioId,
  );
  const activePersona = $derived(personas.find((persona) => persona.id === activePersonaId));
  const spectrum = $derived.by(() => {
    const lead = activePersona?.accentHex;
    const pool = [...new Set([...personas.map((persona) => persona.accentHex), ...FALLBACK_SPECTRUM])];
    return lead ? [lead, ...pool.filter((hex) => hex !== lead)] : pool;
  });
  const ribbon = $derived(
    Array.from({ length: 48 }, (_, index) => {
      const position = (index / 47) * (spectrum.length - 1);
      const from = spectrum[Math.floor(position)];
      const to = spectrum[Math.min(spectrum.length - 1, Math.ceil(position))];
      const blend = Math.round((position % 1) * 100);
      const shade = Math.round(12 + 14 * Math.abs(Math.sin(index * 0.9)));
      return {
        color: `color-mix(in oklab, color-mix(in oklab, ${to} ${blend}%, ${from}), #11100f ${shade}%)`,
        weight: 0.6 + 0.4 * Math.abs(Math.sin((index + 1) * 1.3)),
      };
    }),
  );
</script>

<section class="landing">
  <header class="masthead">
    <span class="imprint">Replay, Rewritten</span>
    <span class="tabular edition">{REPORT_YEAR}</span>
  </header>

  <div class="title-block">
    <h1 class="title">
      <span>Replay,</span>
      <span class="title-italic">Rewritten</span>
    </h1>
    <p class="lede">用同一份官方数据，以封面和颜色重新讲一遍你的一年。</p>
  </div>

  <div class="spectrum" aria-hidden="true">
    {#each ribbon as band, index (index)}
      <span style={`background: ${band.color}; flex-grow: ${band.weight}`}></span>
    {/each}
  </div>

  {#if personas.length > 0}
    <fieldset class="personas">
      <legend>示例听众</legend>
      <div class="segmented">
        {#each personas as persona (persona.id)}
          <label class="segment" class:is-active={persona.id === activePersonaId}>
            <input
              type="radio"
              name="persona"
              value={persona.id}
              checked={persona.id === activePersonaId}
              onchange={() => (pickedPersonaId = persona.id)}
            />
            <span class="segment-dot" style={`background: ${persona.accentHex}`}></span>
            <span class="segment-title">{persona.title}</span>
          </label>
        {/each}
      </div>
      {#if activePersona}
        <p class="persona-subtitle">{activePersona.subtitle}</p>
      {/if}
    </fieldset>
  {/if}

  <div class="actions">
    <button
      type="button"
      class="primary"
      disabled={isLoading}
      onclick={() => onStartDemo(activePersonaId)}
    >
      {isLoading ? '正在载入' : `体验 ${REPORT_YEAR} 示例报告`}
    </button>

    <button type="button" class="secondary" disabled={isLoading} onclick={onConnectAppleMusic}>
      连接 Apple Music
      {#if !liveAuthConfigured}
        <span class="mode-tag">本地演示模式</span>
      {/if}
    </button>
    {#if !liveAuthConfigured}
      <p class="mode-note">当前未配置 MusicKit developer token，连接后会显示授权说明页，可随时返回体验示例报告。</p>
    {/if}

    <button type="button" class="link" onclick={onOpenTierB}>
      导入隐私导出 ZIP / CSV（深度模式，仅本地解析）
    </button>
  </div>

  {#if edges.length > 0}
    <nav class="edges" aria-label="边界状态示例">
      <h2 class="edges-title">边界状态</h2>
      <ul>
        {#each edges as edge (edge.id)}
          <li>
            <button type="button" class="edge" disabled={isLoading} onclick={() => onStartDemo(edge.id)}>
              <span class="edge-title">{edge.title}</span>
              <span class="edge-subtitle">{edge.subtitle}</span>
            </button>
          </li>
        {/each}
      </ul>
    </nav>
  {/if}

  <footer class="colophon">
    <p>数据只在你的浏览器里计算，服务器仅签发临时 developer token · 独立开源项目，与 Apple 无关 · MIT</p>
  </footer>
</section>

<style>
  .landing {
    --bg: #11100f;
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #857c72;
    --border: rgba(241, 235, 226, 0.14);
    --accent: #d9a066;

    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 20px) 24px calc(env(safe-area-inset-bottom) + 24px);
    display: flex;
    flex-direction: column;
    gap: 28px;
    background: var(--bg);
    color: var(--text-primary);
  }

  .masthead {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .edition {
    letter-spacing: 0.24em;
  }

  .title {
    margin: 0;
    display: flex;
    flex-direction: column;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(56px, 17vw, 76px);
    line-height: 0.94;
    letter-spacing: -0.02em;
  }

  .title-italic {
    font-style: italic;
    color: var(--text-secondary);
  }

  .lede {
    margin: 18px 0 0;
    max-width: 22em;
    font-size: 16px;
    line-height: 1.7;
    color: var(--text-secondary);
  }

  .spectrum {
    display: flex;
    height: 56px;
  }

  .spectrum span {
    flex-basis: 0;
    transition:
      background-color var(--duration-color) var(--ease-editorial),
      flex-grow var(--duration-color) var(--ease-editorial);
  }

  .personas {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }

  legend {
    padding: 0;
    margin-bottom: 10px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .segmented {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 3px;
  }

  .segment {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    padding: 8px 6px;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-muted);
    cursor: pointer;
    transition:
      background-color 240ms var(--ease-editorial),
      color 240ms var(--ease-editorial);
  }

  .segment input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .segment:has(input:focus-visible) {
    outline: 1px solid var(--accent);
    outline-offset: 1px;
  }

  .segment.is-active {
    background: rgba(241, 235, 226, 0.09);
    color: var(--text-primary);
  }

  .segment-dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  .segment-title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .persona-subtitle {
    margin: 10px 0 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .primary,
  .secondary {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    padding: 14px 18px;
    border-radius: 2px;
    font-family: var(--font-ui);
    font-size: 14px;
    letter-spacing: 0.04em;
    cursor: pointer;
    transition:
      background-color 200ms ease,
      border-color 200ms ease,
      opacity 200ms ease;
  }

  .primary {
    border: 1px solid var(--text-primary);
    background: var(--text-primary);
    color: var(--bg);
  }

  .primary:hover:not(:disabled),
  .primary:focus-visible {
    background: #ffffff;
    outline: none;
  }

  .secondary {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text-primary);
  }

  .secondary:hover:not(:disabled),
  .secondary:focus-visible {
    border-color: var(--text-secondary);
    outline: none;
  }

  .primary:disabled,
  .secondary:disabled {
    opacity: 0.5;
    cursor: progress;
  }

  .mode-tag {
    padding: 2px 6px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .mode-note {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--text-muted);
  }

  .link {
    align-self: flex-start;
    margin-top: 4px;
    padding: 0 0 2px;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
    text-align: left;
  }

  .link:hover,
  .link:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  .edges-title {
    margin: 0 0 6px;
    font-family: var(--font-ui);
    font-weight: 400;
    font-size: 10px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .edges ul {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .edges li {
    border-bottom: 1px solid var(--border);
  }

  .edge {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 10px 0;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .edge-title {
    flex-shrink: 0;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .edge-subtitle {
    font-size: 11px;
    color: var(--text-muted);
    text-align: right;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .edge:hover:not(:disabled) .edge-title,
  .edge:focus-visible .edge-title {
    color: var(--text-primary);
  }

  .edge:focus-visible {
    outline: none;
  }

  .colophon {
    margin-top: auto;
    padding-top: 14px;
    border-top: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 1.7;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .colophon p {
    margin: 0;
  }
</style>
