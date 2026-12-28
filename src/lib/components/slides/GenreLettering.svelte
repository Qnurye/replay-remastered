<script lang="ts">
  import { usesHeavyType } from '../../genre-design';
  import type { GenreTitle } from '../../genre-title';
  import { i18n } from '../../i18n/store.svelte';
  import { fontFamilies } from '../../styles/font-stacks';
  import { alignSerifTitle } from '../../styles/align-serif-title';
  import type { SlidePalette } from '../../types';
  import GenreMark from '../../ui/GenreMark.svelte';

  let { name, title, palette }: { name: string; title: GenreTitle; palette: SlidePalette } = $props();

  const LOOPS = [17, 23, 13, 29, 19, 31, 11, 37];
  const SLICES = [3, 2, 1];

  const design = $derived(title.design);
  const treatment = $derived(design.treatment);
  const heavy = $derived(usesHeavyType(design));
  const fonts = $derived(fontFamilies(i18n.locale, 'catalog'));
  const thin = $derived(i18n.isZh && /^\p{Script=Han}+$/u.test(design.name));
  const middle = $derived(Math.ceil(title.glyphs.length / 2));
</script>

<span class="sr-only">{name}</span>
{#if title.wide || treatment === 'ambient'}
  <span
    class="lettering"
    class:is-heavy={heavy}
    class:is-thickened={heavy && thin}
    class:is-dark={palette.isDark}
    class:is-wide={title.wide}
    data-treatment={treatment}
    style:font-family={heavy ? fonts.body : fonts.display}
    {@attach alignSerifTitle(design.name)}
    style:--count={title.glyphs.length}
    style:--paper={palette.bg}
    aria-hidden="true"
  >
    {#if treatment === 'ambient'}
      <span class="air"></span>
      <span class="echo">{#each title.glyphs as glyph, i (i)}<span style:--loop="{LOOPS[i % LOOPS.length]}s">{glyph}</span>{/each}</span>
    {:else if treatment === 'electronic'}
      {#each SLICES as slice (slice)}
        <span class="slice" style:--slice={slice}>{design.name}</span>
      {/each}
    {/if}
    <span class="ink">
      {#if treatment === 'hipHop' && title.glyphs.length > 1}
        <span class="block">{title.glyphs.slice(0, middle).join('')}</span><span>{title.glyphs.slice(middle).join('')}</span>
      {:else if treatment === 'pop'}
        {#each title.glyphs as glyph, i (i)}<span class="letter">{glyph}</span>{/each}
      {:else}{design.name}{/if}
    </span>
  </span>
{:else}
  <span class="mark" aria-hidden="true"><GenreMark {design} {palette} /></span>
{/if}

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .mark {
    display: block;
    max-width: 520px;
    margin-block: 6px;
  }

  .lettering {
    --advance: 0.6;
    --tracking: 0;
    --lean: 0;
    --second: transparent;
    display: grid;
    justify-items: start;
    width: max-content;
    max-width: 100%;
    font-size: min(clamp(88px, 15dvh, 128px), 100cqi / (var(--count) * (var(--advance) + var(--tracking)) + var(--lean)));
    font-weight: 400;
    font-kerning: none;
    letter-spacing: calc(var(--tracking) * 1em);
    line-height: 1.16;
    white-space: nowrap;
  }

  .lettering.is-wide {
    --advance: 1;
  }

  .lettering.is-heavy {
    font-weight: 900;
  }

  .lettering.is-thickened {
    -webkit-text-stroke: 0.022em currentColor;
  }

  .lettering > * {
    grid-area: 1 / 1;
  }

  .ink {
    position: relative;
    display: block;
    transform-origin: 0 100%;
  }

  [data-treatment='classical'] {
    --lean: 0.18;
  }

  [data-treatment='classical'] .ink {
    margin-left: -0.06em;
    transform: skewX(-9deg);
  }

  [data-treatment='rock'],
  [data-treatment='metal'] {
    --second: #fff2d2;
    --lean: 0.26;
    --cut: 4%;
  }

  [data-treatment='metal'] {
    --cut: 8%;
  }

  .is-dark:is([data-treatment='rock'], [data-treatment='metal']) {
    --second: #ff5f36;
  }

  :is([data-treatment='rock'], [data-treatment='metal']) .ink {
    margin: -0.1em;
    padding: 0.1em;
    text-shadow: 0.045em 0.04em 0 var(--second);
    transform: skew(-12deg, -2.6deg);
    mask-image: linear-gradient(176deg, #000 calc(56% - var(--cut) - 1px), transparent calc(56% - var(--cut)) 56%, #000 calc(56% + 1px));
  }

  [data-treatment='hipHop'] {
    --lean: 0.3;
  }

  [data-treatment='hipHop'] .ink {
    display: flex;
    gap: 0.08em;
    transform: skewX(-3deg);
  }

  .block {
    padding-inline: 0.08em;
    background: var(--text-primary);
    color: var(--paper);
  }

  [data-treatment='jazz'] {
    --second: #da462c;
    --knock: #ffffff;
    --center: calc(100% - 0.62em) 50%;
    --radius: 0.58em;
  }

  .is-dark[data-treatment='jazz'] {
    --second: #ffb744;
    --knock: #161313;
  }

  [data-treatment='jazz'] {
    background: radial-gradient(circle at var(--center), var(--second) calc(var(--radius) - 0.8px), transparent calc(var(--radius) + 0.8px));
  }

  [data-treatment='jazz'] .ink {
    background: radial-gradient(circle at var(--center), var(--knock) calc(var(--radius) - 0.8px), var(--text-primary) calc(var(--radius) + 0.8px));
    background-clip: text;
    color: transparent;
  }

  [data-treatment='electronic'] {
    padding-top: 0.42em;
  }

  .slice {
    color: transparent;
    opacity: calc(0.88 - var(--slice) * 0.18);
    translate: 0 calc(var(--slice) * -0.13em);
    mask-image: linear-gradient(#000 26%, transparent 62%);
    -webkit-text-stroke: 1px var(--text-primary);
  }

  [data-treatment='pop'] {
    --second: #fffbad;
    --lean: 0.12;
  }

  .is-dark[data-treatment='pop'] {
    --second: #f999cb;
  }

  .letter {
    display: inline-block;
    rotate: -4deg;
    text-shadow: 0.05em 0.05em 0 var(--second);
    translate: 0 0.04em;
  }

  .letter:nth-child(even) {
    rotate: 4deg;
    translate: 0 -0.04em;
  }

  [data-treatment='soul'] {
    --lean: 0.3;
    --tracking: -0.02;
  }

  [data-treatment='soul'] .ink {
    transform: skew(-14deg, -1.7deg);
  }

  [data-treatment='cityPop'] {
    --second: #fef7e2;
    --lean: 0.34;
  }

  .is-dark[data-treatment='cityPop'] {
    --second: #fc618f;
  }

  [data-treatment='cityPop'] .ink {
    text-shadow: 0.035em 0.035em 0 var(--second);
    transform: skew(-15.6deg, -2.3deg);
  }

  [data-treatment='cinema'] {
    --tracking: 0.08;
  }

  [data-treatment='ambient'] {
    --tracking: 0.12;
    --waterline: 85%;
    position: relative;
    isolation: isolate;
    padding-bottom: 0.38em;
  }

  .is-wide[data-treatment='ambient'] {
    --waterline: 95%;
  }

  .air {
    position: absolute;
    z-index: -2;
    inset: -0.45em -0.8em -0.3em;
    background:
      radial-gradient(closest-side at 36% 44%, var(--mist), transparent),
      radial-gradient(closest-side at 62% 64%, var(--mist), transparent);
    pointer-events: none;
  }

  [data-treatment='ambient'] {
    --mist: rgb(255 255 255 / 0.5);
  }

  .is-dark[data-treatment='ambient'] {
    --mist: color-mix(in srgb, var(--text-primary) 15%, transparent);
  }

  .echo {
    z-index: -1;
    filter: blur(0.035em);
    mask-image: linear-gradient(transparent 38%, #000 88%);
    transform: scaleY(-0.72);
    transform-origin: 0 var(--waterline);
    pointer-events: none;
  }

  .echo span {
    opacity: 0.34;
  }

  @media (prefers-reduced-motion: no-preference) {
    .echo span {
      animation: tape-loop var(--loop) ease-in-out calc(var(--loop) / -3) infinite;
    }
  }

  @keyframes tape-loop {
    0%, 100% { opacity: 0.12; }
    50% { opacity: 0.52; }
  }
</style>
