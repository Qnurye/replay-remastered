import { appChunks, errorKinds, type components, type errorOrigins } from './metric-fields';
import { SITE_ORIGIN } from './season';

type AppFrame = [typeof appChunks[number], number, number];
type ErrorOrigin = typeof errorOrigins[number];
type CaughtEvent = Pick<ErrorEvent, 'message' | 'filename' | 'lineno' | 'colno'>;
export type ComponentName = typeof components[number];
interface Diagnostics {
  component: ComponentName;
  error_kind: typeof errorKinds[number];
  frames?: AppFrame[];
  error_origin?: ErrorOrigin;
}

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

function errorKind(error: unknown, message: string) {
  if (error instanceof Error) {
    if ('isMKError' in error && error.isMKError === true) return 'MKError';
    return errorKinds.find(name => name === error.name);
  }
  if (error !== null && error !== undefined) return;
  const prefix = /^(?:Uncaught )?(\w+):/.exec(message)?.[1];
  return errorKinds.find(name => name === prefix);
}

function scriptOrigin(trace: string): ErrorOrigin | undefined {
  for (const line of trace.slice(0, 8192).split('\n')) {
    const source = /(?:^|[ (@])((?:[a-z-]+:\/\/|user-script:)[^\s()]*?):\d+:\d+\)?$/i.exec(line.trim())?.[1];
    if (!source) continue;
    if (/^(?:webkit-masked-url|user-script|[a-z-]+-extension):/i.test(source)) return 'injected-script';
    if (source.startsWith(SITE_ORIGIN + '/assets/')) return 'site-chunk';
    if (source.startsWith(SITE_ORIGIN + '/')) return 'site-page';
    return source.startsWith('https://js-cdn.music.apple.com/') ? 'musickit' : 'external-script';
  }
}

function valueOrigin(error: unknown): ErrorOrigin {
  if (error instanceof Error) return 'no-location';
  if (error === null || error === undefined) return 'thrown-empty';
  return typeof error === 'object' || typeof error === 'function' ? 'thrown-object' : 'thrown-value';
}

export function diagnostics(component: ComponentName, error: unknown, caught?: CaughtEvent): Diagnostics {
  try {
    const message = caught?.message ?? '';
    const stack = error instanceof Error && typeof error.stack === 'string' ? error.stack : '';
    const position = caught?.filename ? [caught.filename, caught.lineno, caught.colno].join(':') : '';
    const located = appFrames(stack);
    const frames = located.length ? located : appFrames(position);
    const details: Diagnostics = { component, error_kind: errorKind(error, message) ?? 'Unknown' };
    if (frames.length) return { ...details, frames };
    if (/^ResizeObserver loop /.test(message)) return { ...details, error_origin: 'resize-observer' };
    if (/^Script error\.?$/.test(message)) return { ...details, error_origin: 'masked-script' };
    return { ...details, error_origin: scriptOrigin(stack + '\n' + position) ?? valueOrigin(error) };
  } catch {
    return { component, error_kind: 'Unknown' };
  }
}
