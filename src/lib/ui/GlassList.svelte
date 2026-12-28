<script lang="ts" generics="T">
  import { catalogLabel } from '../copy/display-text';
  import { appleMusicLink } from './apple-music-link';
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
    plain = false,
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

  let disclosure = $state<HTMLDivElement>();

  $effect(() => {
    const panel = disclosure;
    if (!panel || !list) return;
    const row = list.children[Math.max(0, current)];
    const title = row?.querySelector<HTMLElement>('.name');
    if (!title) return;
    const rows = list.parentElement!;
    const align = () => {
      const text = title.getBoundingClientRect();
      const offset = text.top - rows.getBoundingClientRect().top;
      panel.style.setProperty('--summary-top', offset + 'px');
      panel.style.setProperty('--summary-height', text.height + 'px');
    };
    const observer = new ResizeObserver(align);
    observer.observe(rows);
    observer.observe(title);
    return () => observer.disconnect();
  });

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
      if (!pressable || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      const rows = Array.from(node.children).filter(row => row.classList.contains('is-pressable'));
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
    <span class="name">{catalogLabel(name(item))}</span>
    {#if detail}
      <span class="meta">{catalogLabel(detail)}</span>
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
        {@const link = href && appleMusicLink(href(item))}
        {@const detailId = `${listId}-detail-${index}`}
        <li
          class="glass-row"
          class:is-active={isActive}
          class:is-summary={disclosureProgress !== undefined && index === Math.max(0, current)}
          class:is-pressable={Boolean(onselect || link?.href)}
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
          {:else if link?.href}
            <a class="main" data-action={action} {...link}>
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
              {...appleMusicLink(external.href(item))}
              aria-label={catalogLabel(external.label(item))}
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

{#snippet body()}
  {#if disclosureProgress !== undefined}
    <div
      class="disclosure"
      class:is-folding={disclosureProgress > 0 && disclosureProgress < 1}
      style:--progress={disclosureProgress}
      style:--rank-space={lead ? '28px' : '0px'}
      style:--link-space={external ? '36px' : '0px'}
      bind:this={disclosure}
    >
      {@render header?.()}
      <ListExpansion {id} open={!collapsed} progress={disclosureProgress} allowOverflow>
        {@render rows()}
      </ListExpansion>
    </div>
  {:else if collapsed === undefined}
    {@render rows()}
  {:else}
    <ListExpansion {id} open={!collapsed}>
      {@render rows()}
    </ListExpansion>
  {/if}
{/snippet}

{#if plain}
  {@render body()}
{:else}
  <GlassPanel
    interactive={Boolean(scroll)}
    stretch={expands || collapsed !== undefined}
    header={disclosureProgress === undefined ? header : undefined}
  >
    {@render body()}
  </GlassPanel>
{/if}

<style>
  .disclosure {
    border-radius: inherit;
    --fold: calc(1 - var(--progress));
    --summary-font: 500 15px/1.4 var(--font-ui);
    --summary-inset: 13px;
    --rise: calc(var(--summary-top, 0px) + var(--summary-height, 0px) + var(--summary-inset));
    overflow: clip;
    overflow-anchor: none;
  }

  .disclosure .rows {
    transform: translateY(calc(-1 * var(--rise) * var(--fold)));
  }

  .disclosure.is-folding .rows {
    --start: calc((var(--summary-top, 0px) - 2px) * var(--fold));
    --end: calc(100% * var(--progress) + var(--rise) * var(--fold));
    --edge: min(16px, var(--summary-top, 0px) * var(--progress), 100px * var(--fold));
    mask-image: linear-gradient(to bottom,
      transparent var(--start),
      black calc(var(--start) + var(--edge)),
      black calc(var(--end) - var(--edge)),
      transparent var(--end)
    );
  }

  .disclosure .glass-row:not(.is-summary) {
    opacity: clamp(0, (var(--progress) - 0.08) / 0.72, 1);
  }

  .disclosure .is-summary :is(.lead, .external, .meta),
  .disclosure .is-summary.is-active::before {
    opacity: clamp(0, (var(--progress) - 0.64) / 0.36, 1);
    transition: none;
  }

  .disclosure .name {
    font: var(--summary-font);
  }

  .disclosure .is-summary .name {
    transform: translateX(calc(-1 * var(--rank-space) * var(--fold)));
  }

  .disclosure:dir(rtl) .is-summary .name {
    transform: translateX(calc(var(--rank-space) * var(--fold)));
  }

  .rows {
    --row-inset: 6px;
    --row-radius: max(0px, calc(var(--radius-panel) - var(--row-inset)));
    padding: var(--row-inset);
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
    border-radius: var(--row-radius);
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

  .external[aria-disabled='true'] {
    opacity: 0.4;
  }

  .external[href]:hover,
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
