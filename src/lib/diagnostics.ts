import { appChunks, errorKinds, type components } from './metric-fields';
import { SITE_ORIGIN } from './season';

type AppFrame = [typeof appChunks[number], number, number];
export type ComponentName = typeof components[number];

function appFrames(stack: string) {
  const frames: AppFrame[] = [];
  for (const line of stack.slice(0, 8192).split('\n')) {
    const match = /(?:^|[ (@])(https:\/\/[^/]+)\/assets\/([\w.-]+)-[\w-]{8}\.js:(\d{1,7}):(\d{1,7})\)?$/.exec(line.trim());
    if (!match || match[1] !== SITE_ORIGIN) continue;
    const chunk = appChunks.find(item => item === match[2]);
    if (chunk && Number(match[3]) > 0 && Number(match[4]) > 0) frames.push([chunk, Number(match[3]), Number(match[4])]);
    if (frames.length === 5) break;
  }
  return frames;
}

export function diagnostics(component: ComponentName, error: unknown) {
  try {
    const kind = error instanceof Error ? errorKinds.find(name => name === error.name) : undefined;
    const frames = error instanceof Error && typeof error.stack === 'string' ? appFrames(error.stack) : [];
    return { component, error_kind: kind ?? 'Unknown' as const, ...(frames.length && { frames }) };
  } catch {
    return { component, error_kind: 'Unknown' as const };
  }
}
