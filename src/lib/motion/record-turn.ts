type RecordPhase = 'split' | 'settle' | null;
export type RecordEvent = 'flip' | 'swap' | 'rest' | 'instant';

export interface RecordTurn {
  flipped: boolean;
  phase: RecordPhase;
}

export function turnRecord(turn: RecordTurn, event: RecordEvent): RecordTurn {
  switch (event) {
    case 'flip':
      return { flipped: turn.flipped, phase: turn.phase === 'split' ? 'settle' : 'split' };
    case 'instant':
      return { flipped: turn.phase === 'split' ? turn.flipped : !turn.flipped, phase: null };
    case 'swap':
      return { flipped: !turn.flipped, phase: 'settle' };
    case 'rest':
      return { flipped: turn.flipped, phase: null };
  }
}
