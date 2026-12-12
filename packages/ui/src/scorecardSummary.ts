import type { HoleScore, Penalty, Scorecard } from '@park-golf/contracts';

export interface HoleScoreSummary {
  readonly holeId: string;
  readonly strokes: number;
  readonly penaltyStrokes: number;
  readonly total: number;
  readonly complete: boolean;
}

export interface ScorecardSummary {
  readonly playerId: string;
  readonly holes: readonly HoleScoreSummary[];
  readonly completedHoles: number;
  readonly incompleteHoles: number;
  readonly strokeTotal: number;
  readonly penaltyTotal: number;
  readonly grandTotal: number;
}

export function sumPenalties(penalties: readonly Penalty[]): number {
  return penalties.reduce((sum, penalty) => sum + penalty.strokes, 0);
}

export function summarizeHole(hole: HoleScore): HoleScoreSummary {
  const penaltyStrokes = sumPenalties(hole.penalties);
  return {
    holeId: hole.holeId,
    strokes: hole.strokes,
    penaltyStrokes,
    total: hole.strokes + penaltyStrokes,
    complete: hole.complete,
  };
}

export function summarizeScorecard(scorecard: Scorecard): ScorecardSummary {
  const holes = scorecard.holes.map(summarizeHole);
  const completed = holes.filter((hole) => hole.complete);
  const strokeTotal = completed.reduce((sum, hole) => sum + hole.strokes, 0);
  const penaltyTotal = completed.reduce((sum, hole) => sum + hole.penaltyStrokes, 0);

  return {
    playerId: scorecard.playerId,
    holes,
    completedHoles: completed.length,
    incompleteHoles: holes.length - completed.length,
    strokeTotal,
    penaltyTotal,
    grandTotal: strokeTotal + penaltyTotal,
  };
}
