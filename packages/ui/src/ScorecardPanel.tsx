import type { Scorecard } from '@park-golf/contracts';
import { summarizeScorecard } from './scorecardSummary';

export interface ScorecardPanelProps {
  readonly scorecard: Scorecard;
  readonly title?: string;
}

export function ScorecardPanel({ scorecard, title = '스코어카드' }: ScorecardPanelProps) {
  const summary = summarizeScorecard(scorecard);

  return (
    <section className="pg-scorecard" aria-labelledby="pg-scorecard-title">
      <h2 id="pg-scorecard-title">{title}</h2>
      <p className="pg-scorecard__meta">플레이어 {summary.playerId}</p>

      <table className="pg-scorecard__table">
        <caption className="pg-visually-hidden">홀별 타수와 벌타</caption>
        <thead>
          <tr>
            <th scope="col">홀</th>
            <th scope="col">타수</th>
            <th scope="col">벌타</th>
            <th scope="col">합계</th>
            <th scope="col">상태</th>
          </tr>
        </thead>
        <tbody>
          {summary.holes.map((hole) => (
            <tr key={hole.holeId}>
              <th scope="row">{hole.holeId}</th>
              <td>{hole.complete ? hole.strokes : '—'}</td>
              <td>{hole.complete ? hole.penaltyStrokes : '—'}</td>
              <td>{hole.complete ? hole.total : '—'}</td>
              <td>{hole.complete ? '완료' : '진행 중'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">합계</th>
            <td>{summary.strokeTotal}</td>
            <td>{summary.penaltyTotal}</td>
            <td>{summary.grandTotal}</td>
            <td>
              {summary.incompleteHoles > 0
                ? `미완료 ${summary.incompleteHoles}홀`
                : '전 홀 완료'}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
