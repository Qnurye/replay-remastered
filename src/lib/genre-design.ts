import type { ListeningGenre, Portrait } from './types';

const designs = {
  classical: ['Classical', 'classical'],
  rock: ['ROCK', 'rock'],
  metal: ['METAL', 'metal'],
  alternative: ['ALTERNATIVE', 'rock'],
  jazz: ['JAZZ', 'jazz'],
  blues: ['BLUES', 'jazz'],
  hipHop: ['HIP HOP', 'hipHop'],
  electronic: ['ELECTRONIC', 'electronic'],
  dance: ['DANCE', 'electronic'],
  pop: ['POP', 'pop'],
  latin: ['LATIN', 'pop'],
  reggae: ['REGGAE', 'hipHop'],
  rnb: ['R&B', 'soul'],
  soul: ['SOUL', 'soul'],
  folk: ['Folk', 'folk'],
  country: ['Country', 'folk'],
  soundtrack: ['OST', 'cinema'],
  ambient: ['AMBIENT', 'ambient'],
} as const satisfies Record<ListeningGenre, readonly [string, string]>;

export type GenreDesign = {
  name: string;
  treatment: typeof designs[keyof typeof designs][1] | 'cityPop';
};

export function genreDesign({ preference, subgenre }: Pick<Portrait['verdict'], 'preference' | 'subgenre'>): GenreDesign | null {
  if (!preference || !Object.hasOwn(designs, preference)) return null;
  const [label, treatment] = designs[preference as keyof typeof designs];
  const name = subgenre?.toUpperCase() ?? label;
  if (subgenre === 'Cantopop' || subgenre === 'Mandopop') return { name, treatment: 'cityPop' };
  return { name, treatment };
}

export function usesHeavyType(design: GenreDesign) {
  return ['rock', 'metal', 'pop', 'hipHop', 'electronic', 'cinema'].includes(design.treatment);
}
