import { datedMinimum } from './eligibility';
import type { Portrait } from './types';

export type ListeningAge = Pick<Portrait['age'], 'meanYear' | 'birthYear' | 'recordingAge' | 'listeningAge' | 'basis'>;

const formativeAge = 18;
const youngestAge = 16;
const oldestReleaseAge = 95;

export function listeningAge(
  years: readonly number[], total: number, reportYear: number, compositionMatchedCount = 0,
): ListeningAge {
  const basis = compositionMatchedCount >= Math.max(3, Math.ceil(years.length * 0.25)) ? 'composition' : 'release';
  if (years.length < datedMinimum(total)) {
    return { meanYear: null, birthYear: null, recordingAge: null, listeningAge: null, basis };
  }
  const meanYear = years.reduce((sum, year) => sum + year, 0) / years.length;
  const birthYear = Math.floor(meanYear + 0.5);
  const recordingAge = reportYear - birthYear;
  const age = Math.max(youngestAge, recordingAge + formativeAge);
  return {
    meanYear, birthYear, recordingAge, basis,
    listeningAge: compositionMatchedCount > 0 ? age : Math.min(oldestReleaseAge, age),
  };
}
