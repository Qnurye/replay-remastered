<script lang="ts" generics="T">
  import ListExpansion from './ListExpansion.svelte';
  import GlassPanel from './GlassPanel.svelte';
  import { focusStep, revealScroll, type GlassListProps } from './glass-list';

  let {
    items,
    key,
    name,
    meta,
    lang,
    label,
    ordered = true,
    scroll,
    collapsed,
    disclosureProgress,
    expands = false,
    id,
    active,
    action,
    onselect,
    href,
    external,
    header,
    lead,
    trail,
    below,
  }: GlassListProps<T> = $props();

  const listId = $props.id();
  let list = $state<HTMLElement>();
  const pressable = $derived(Boolean(onselect || href));
  const current = $derived(active ? items.findIndex((item, index) => active(item, index)) : -1);

  $effect(() => {
    const host = list;
    const index = current;
    if (!scroll || !host || collapsed || index < 0) return;
    const frame = requestAnimationFrame(() => {
      const row = host.children[index];
      if (!(row instanceof HTMLElement)) return;
      const next = revealScroll(
        { top: row.offsetTop, height: row.offsetHeight },
        { scrollTop: host.scrollTop, height: host.clientHeight },
      );
      if (next !== null) host.scrollTop = next;
    });
    return () => cancelAnimationFrame(frame);
  });

  function roving(node: HTMLElement) {
    const roam = (event: KeyboardEvent) => {
      if (!pressable || event.altKey || event.metaKey || event.ctrlKey) return;
      const rows = Array.from(node.children);
      const index = rows.findIndex((row) => row.contains(document.activeElement));
      const next = focusStep(event.key, index, rows.length);
      const target = next === null ? null : rows[next].querySelector<HTMLElement>(':scope > .main');
      if (!target) return;
      event.preventDefault();
      target.focus();
    };
    node.addEventListener('keydown', roam);
    return () => node.removeEventListener('keydown', roam);
  }
</script>

{#snippet content(item: T, index: number)}
  {@const detail = meta?.(item)}
  {#if lead}
    <span class="lead">{@render lead(item, index)}</span>
  {/if}
  <span class="body">
    <span class="name">{name(item)}</span>
    {#if detail}
      <span class="meta">{detail}</span>
    {/if}
  </span>
  {#if trail}
    <span class="trail">{@render trail(item, index)}</span>
  {/if}
{/snippet}

{#snippet rows()}
  <div class="rows">
    <svelte:element
      this={ordered ? 'ol' : 'ul'}
      bind:this={list}
      id={collapsed === undefined ? id : undefined}
      class="list"
      class:is-scroll={Boolean(scroll)}
      role="list"
      style:--glass-scroll={scroll}
      aria-label={label}
      {@attach roving}
    >
      {#each items as item, index (key(item))}
        {@const isActive = current === index}
        {@const detailId = `${listId}-detail-${index}`}
        <li
          class="glass-row"
          class:is-active={isActive}
          class:is-summary={disclosureProgress !== undefined && index === Math.max(0, current)}
          class:is-pressable={pressable}
          data-key={key(item)}
          lang={lang?.(item)}
        >
          {#if onselect}
            <button
              type="button"
              class="main"
              data-action={action}
              aria-current={!expands && isActive ? 'true' : undefined}
              aria-expanded={expands ? isActive : undefined}
              aria-controls={expands && below ? detailId : undefined}
              onclick={() => onselect(item, index)}
            >
              {@render content(item, index)}
            </button>
          {:else if href}
            <a class="main" data-action={action} href={href(item)} target="_blank" rel="noopener noreferrer">
              {@render content(item, index)}
            </a>
          {:else}
            <div class="main">
              {@render content(item, index)}
            </div>
          {/if}
          {#if external}
            <a
              class="external"
              data-action={external.action}
              href={external.href(item)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={external.label(item)}
            >
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </a>
          {/if}
          {#if below}
            <div class="below">
              {#if expands}
                <ListExpansion id={detailId} open={isActive}>
                  {@render below(item, index)}
                </ListExpansion>
              {:else}
                {@render below(item, index)}
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </svelte:element>
  </div>
{/snippet}

<GlassPanel interactive={Boolean(scroll)} header={disclosureProgress === undefined ? header : undefined}>
  {#if disclosureProgress !== undefined}
    <div
      class="disclosure"
      style:--progress={disclosureProgress}
      style:--track-size={`${disclosureProgress}fr`}
    >
      {@render header?.()}
      <div {id} class="list-expansion" inert={collapsed} style:opacity={disclosureProgress === 0 ? 0 : 1}>
        {@render rows()}
      </div>
    </div>
  {:else if collapsed === undefined}
    {@render rows()}
  {:else}
    <ListExpansion {id} open={!collapsed}>
      {@render rows()}
    </ListExpansion>
  {/if}
</GlassPanel>

<style>
  .disclosure {
    --fold: calc(1 - var(--progress));
    --details: clamp(0, (var(--progress) - 0.62) / 0.38, 1);
    overflow: clip;
    overflow-anchor: none;
  }

  .disclosure .rows {
    padding-block: calc(6px * var(--progress));
  }

  .disclosure .list {
    gap: calc(2px * var(--progress));
  }

  .disclosure .glass-row {
    grid-template-rows: minmax(0, var(--track-size));
  }

  .disclosure .glass-row:not(.is-summary),
  .disclosure .is-summary :is(.lead, .external, .meta),
  .disclosure .is-summary.is-active::before {
    opacity: var(--details);
  }

  .disclosure .glass-row:not(.is-summary) {
    transform: scale(var(--progress));
    transform-origin: left center;
  }

  .disclosure .is-summary ~ .glass-row {
    opacity: clamp(0, (var(--progress) - 0.2) / 0.8, 1);
  }

  .disclosure .is-summary .meta {
    transform: translateY(calc(-150% * var(--fold))) scale(var(--progress));
    transform-origin: left center;
  }

  .disclosure .is-summary .main {
    gap: calc(10px * var(--progress));
  }

  .disclosure .is-summary .lead {
    min-width: 0;
    width: calc(18px * var(--progress));
  }

  .disclosure .is-summary .external {
    margin-inline-end: calc(4px - 8px * var(--fold));
  }

  .disclosure .is-summary .body {
    transform: translateY(calc(50% * var(--fold)));
  }

  .disclosure .is-summary .name {
    font-size: calc(14px + 1px * var(--fold));
    font-weight: calc(400 + 100 * var(--fold));
    line-height: calc(1.3 + 0.1 * var(--fold));
    transform: translateY(calc((-100% - 13px) * var(--fold)));
  }

  .rows {
    padding: 6px;
  }

  .list {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list.is-scroll {
    max-height: var(--glass-scroll);
    padding-bottom: 18px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
  }

  .glass-row {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    min-width: 0;
    border-radius: var(--radius-sm);
  }

  .glass-row::before,
  .glass-row::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-micro) ease;
  }

  .glass-row::before {
    background: var(--glass-row-active);
    box-shadow:
      inset 0 0.5px 0 color-mix(in srgb, var(--lg-tint-edge) 22%, transparent),
      inset 0 0 0 0.5px color-mix(in srgb, var(--lg-ink) 10%, transparent);
  }

  .glass-row::after {
    background: var(--glass-row-hover);
  }

  .glass-row.is-active::before {
    opacity: 1;
  }

  .glass-row.is-pressable:not(.is-active):active::after {
    opacity: 1;
  }

  @media (hover: hover) {
    .glass-row.is-pressable:not(.is-active):hover::after {
      opacity: 1;
    }
  }

  .main {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 6px 10px;
    border: 0;
    border-radius: inherit;
    background: none;
    font-family: var(--font-ui);
    text-align: start;
    color: var(--text-primary);
    -webkit-tap-highlight-color: transparent;
  }

  button.main,
  a.main {
    cursor: pointer;
  }

  .main:focus-visible,
  .external:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .lead {
    flex: none;
    min-width: 18px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .glass-row.is-active :is(.lead, .trail) {
    color: var(--lg-ink);
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .name {
    font-size: 14px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .meta {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    color: var(--text-muted);
  }

  .trail {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .external {
    display: inline-grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-inline-end: 4px;
    border-radius: var(--radius-xs);
    color: var(--text-muted);
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
  }

  .below {
    grid-column: 1 / -1;
    min-width: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .glass-row::before,
    .glass-row::after {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .glass-row.is-active {
      outline: 1px solid CanvasText;
      outline-offset: -1px;
    }
  }
</style>
