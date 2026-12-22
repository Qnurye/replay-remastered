import { hasYearShape } from './listening-insights';
import { posterEdition } from './poster/edition';
import type { Engagement } from './engagement';
import type { Variant } from './interaction-fields';
import type { ScreenContext } from './interaction-schema';
import type { DemoVariant } from './season';
import type { Portrait, ReplayReport, SlideId } from './types';

function listenerType({ verdict: { archetypeKey }, repertoire }: Portrait) {
  if (!archetypeKey) return 'unclassified';
  if (repertoire === 'recent-pop' && archetypeKey.includes('-archival-')) {
    return archetypeKey.startsWith('album-') ? 'album-pop' : 'single-pop';
  }
  return archetypeKey;
}

function variant(report: ReplayReport, screen: SlideId): Variant {
  const { portrait } = report;
  switch (screen) {
    case 'artists-albums': return report.artistsAndAlbums.isAlbumListener ? 'album' : 'single';
    case 'release-era': return portrait.age.basis;
    case 'new-vs-old': return report.newVsOld.stance;
    case 'year-pulse': return hasYearShape(report.insights) ? 'minutes' : 'monthly';
    case 'identity': return portrait.verdict.archetypeKey ? 'classified' : 'unclassified';
    case 'share-poster': return posterEdition(report);
    default: return report.summaryCounts.songs < 10 ? 'sparse' : 'standard';
  }
}

let reportCount = 0;

export function reportTracker() {
  let previous: string | undefined;
  let number = 0;
  return (timeline: Engagement, report: ReplayReport, index: number, demo?: DemoVariant) => {
    const { portrait, source, slides } = report;
    const context: ScreenContext = {
      screen: slides[index],
      source,
      demo_variant: source === 'demo' ? demo : undefined,
      listener_type: listenerType(portrait),
      report_kind: report.isOutdatedYear ? 'outdated' : report.summaryCounts.songs < 10 ? 'sparse' : 'current',
      has_history: !!report.tierB,
      content_variant: variant(report, slides[index]),
      chapter: index + 1,
    };
    const signature = [source, context.listener_type, context.report_kind, context.has_history, ...slides].join('/');
    const changed = signature !== previous;
    if (changed) {
      previous = signature;
      number = ++reportCount;
    }
    timeline.screen({ ...context, report_no: number }, changed ? [...slides] : undefined);
  };
}
