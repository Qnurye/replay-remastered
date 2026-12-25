import { onMount } from 'svelte';

type Effects = typeof import('./surface-material');

let effects = $state.raw<Effects>();
let loading: Promise<void> | undefined;

export function useSurfaceEffects() {
  onMount(() => {
    loading ??= import('./surface-material').then(module => {
      effects = module;
    }).catch(() => {
      loading = undefined;
    });
  });

  return {
    get Renderer() { return effects?.Renderer; },
    get light() { return effects?.glassLighting; },
  };
}
