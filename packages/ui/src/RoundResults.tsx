import type { Scorecard } from '@park-golf/contracts';
import { ScorecardPanel } from './ScorecardPanel';
import { summarizeScorecard } from './scorecardSummary';

export interface RoundResultsProps {
  readonly scorecard: Scorecard;
  readonly courseName: string;
  readonly onPlayAgain?: () => void;
}

export function RoundResults({ scorecard, courseName, onPlayAgain }: RoundResultsProps) {
  const summary = summarizeScorecard(scorecard);
  const finished = summary.incompleteHoles === 0;

  return (
    <section className="pg-results" aria-labelledby="pg-results-title">
      <h2 id="pg-results-title">{finished ? '라운드 결과' : '중간 결과'}</h2>
      <p>
        {courseName} · 총타 {summary.grandTotal}타
        {summary.penaltyTotal > 0 ? ` (벌타 ${summary.penaltyTotal}타 포함)` : ''}
      </p>
      {!finished ? (
        <p role="status">아직 끝나지 않은 홀이 {summary.incompleteHoles}개 있습니다.</p>
      ) : null}

      <ScorecardPanel scorecard={scorecard} title="홀별 성적" />

      {onPlayAgain ? (
        <button type="button" className="pg-button" onClick={onPlayAgain}>
          다시 플레이
        </button>
      ) : null}
    </section>
  );
}
