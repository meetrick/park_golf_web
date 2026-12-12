import type { RuleEvent, RulesetVersion, ShotResult, Vec3 } from '@park-golf/contracts';
import { playablePosition, selectReliefPosition, type ReliefCandidate, type ReliefOptions } from './relief';

export type { ReliefCandidate, ReliefOptions } from './relief';

export const PRACTICE_RULESET = { id: 'single-player-practice', version: '1.0.0' } as const satisfies RulesetVersion;

const rules = {
  outOfBounds: 'PG-RULE-PEN-001',
  unplayable: 'PG-RULE-PEN-002',
  water: 'PG-RULE-PEN-003',
  doubleTouch: 'PG-RULE-PEN-007',
  practiceExit: 'practice-first-exit',
} as const;

export interface RuleDecision {
  readonly status: 'ready' | 'holed' | 'awaiting-settlement' | 'awaiting-boundary' | 'relief-required';
  readonly strokeDelta: 0 | 1;
  readonly ruleEvents: readonly RuleEvent[];
}

type BoundaryObservation =
  | { readonly kind: 'inside' }
  | { readonly kind: 'uncertain-contact' }
  | { readonly kind: 'confirmed-ob'; readonly lastExitM?: Vec3; readonly designatedTee?: ReliefCandidate }
  | { readonly kind: 'practice-exit'; readonly returnPositionM: Vec3 };

type Motion = Pick<ShotResult, 'ball' | 'elapsedTicks' | 'physicsEvents'>;

export type ShotObservation =
  | { readonly kind: 'no-stroke' }
  | {
      readonly kind: 'stroke' | 'double-touch';
      readonly motion: Motion;
      readonly boundary?: BoundaryObservation;
    };

/** 순서가 유지된 물리 이벤트에서 확정 관찰만 모은다. */
function readMotion({ ball, elapsedTicks, physicsEvents }: Motion) {
  let previousTick = -1;
  let lastCrossingTick = -1;
  let terminal: 'ball-holed' | 'ball-stopped' | undefined;

  if (!Number.isInteger(elapsedTicks) || elapsedTicks < 0) {
    throw new RangeError('물리 경과 tick이 유효하지 않습니다.');
  }

  for (const event of physicsEvents) {
    if (!Number.isInteger(event.tick) || event.tick < 0 || event.tick < previousTick ||
        event.tick > elapsedTicks) {
      throw new RangeError('물리 이벤트 tick 순서가 유효하지 않습니다.');
    }
    previousTick = event.tick;
    if (terminal && event.type !== terminal && event.type !== 'surface-changed') {
      throw new RangeError('공이 멈춘 뒤 이동 이벤트를 적용할 수 없습니다.');
    }

    if (event.type === 'boundary-crossed') {
      lastCrossingTick = event.tick;
    } else if (event.type === 'ball-holed' || event.type === 'ball-stopped') {
      if (event.tick !== elapsedTicks || (terminal && terminal !== event.type)) {
        throw new RangeError('물리 종료 이벤트가 최종 결과와 일치하지 않습니다.');
      }
      terminal = event.type;
    }
  }

  if ((ball.phase === 'holed') !== (terminal === 'ball-holed') ||
      (terminal === 'ball-stopped' && ball.phase !== 'at-rest')) {
    throw new RangeError('공 상태가 물리 종료 이벤트와 일치하지 않습니다.');
  }
  return { terminal, endedAtCrossing: lastCrossingTick === elapsedTicks };
}

function applyPenalty(ruleId: string): RuleEvent {
  return { type: 'penalty-applied', penalty: { ruleId, strokes: 2 } };
}

function withRelief(
  strokeDelta: 0 | 1,
  ruleId: string,
  ruleEvents: readonly RuleEvent[],
  positionM: Vec3 | undefined,
): RuleDecision {
  return positionM
    ? { status: 'ready', strokeDelta, ruleEvents: [...ruleEvents, { type: 'ball-relocated', ruleId, positionM }] }
    : { status: 'relief-required', strokeDelta, ruleEvents };
}

/** 이미 검증된 샷 사실을 판정한다. 연습용 재배치는 별도 규칙으로 기록한다. */
export function adjudicateShot(observation: ShotObservation, relief: ReliefOptions): RuleDecision {
  if (observation.kind === 'no-stroke') {
    return { status: 'ready', strokeDelta: 0, ruleEvents: [] };
  }

  const { boundary, motion } = observation;
  const { terminal, endedAtCrossing } = readMotion(motion);
  const ruleEvents = observation.kind === 'double-touch' ? [applyPenalty(rules.doubleTouch)] : [];
  if (motion.ball.phase === 'in-motion') {
    return { status: 'awaiting-settlement', strokeDelta: 0, ruleEvents: [] };
  }

  if (boundary?.kind === 'practice-exit') {
    if (!endedAtCrossing || terminal) {
      throw new RangeError('연습용 경계 복귀에는 첫 이탈로 종료된 샷이 필요합니다.');
    }
    const returnPosition = playablePosition({ positionM: boundary.returnPositionM, playable: true });
    if (!returnPosition) throw new RangeError('연습용 복귀 위치가 유효하지 않습니다.');
    return withRelief(1, rules.practiceExit, ruleEvents, returnPosition);
  }

  if (terminal === 'ball-holed') {
    if (boundary && boundary.kind !== 'inside') {
      throw new RangeError('홀인과 경계 판정을 함께 적용할 수 없습니다.');
    }
    return { status: 'holed', strokeDelta: 1, ruleEvents };
  }

  if (terminal !== 'ball-stopped' || !boundary || boundary.kind === 'uncertain-contact') {
    return { status: 'awaiting-boundary', strokeDelta: 1, ruleEvents };
  }
  if (boundary.kind === 'inside') {
    return { status: 'ready', strokeDelta: 1, ruleEvents };
  }

  const anchor = boundary.lastExitM;
  const position = anchor
    ? selectReliefPosition(anchor, relief) ?? playablePosition(boundary.designatedTee)
    : undefined;
  return withRelief(1, rules.outOfBounds, [...ruleEvents, applyPenalty(rules.outOfBounds)], position);
}

export interface UnplayableObservation {
  readonly kind: 'unplayable' | 'water-hazard';
  readonly anchorM: Vec3;
  /** 기본 구제 범위에 자리가 없을 때 해당 조문에 따라 확인한 대체 위치다. */
  readonly fallback?: ReliefCandidate;
}

/** 선언된 언플레이어블을 처리한다. 표면 이벤트는 선언으로 간주하지 않는다. */
export function adjudicateUnplayable(observation: UnplayableObservation, relief: ReliefOptions): RuleDecision {
  const isWater = observation.kind === 'water-hazard';
  const rule = isWater ? rules.water : rules.unplayable;
  const area = isWater ? 'near-side' : 'rear-semicircle';
  const position = selectReliefPosition(observation.anchorM, relief, area)
    ?? playablePosition(observation.fallback);
  return withRelief(0, rule, [applyPenalty(rule)], position);
}
