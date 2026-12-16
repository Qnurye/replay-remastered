import type { ReplayDataset, ReportState, TierBEnrichment } from './types';

export function buildReportState(
  dataset: ReplayDataset,
  _tierB?: TierBEnrichment,
): ReportState {
  return {
    kind: 'empty',
    year: dataset.year,
    message: 'Placeholder analytics stub',
    detail: 'Replaced by core-engine slice.',
  };
}
