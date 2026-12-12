import { useEffect, useMemo, useState } from 'react';
import { Button, StatusMessage, textScaleOptions, type TextScale } from '@park-golf/ui';
import { SceneView } from './SceneView';
import { shouldIgnoreAimShortcut, shouldIgnorePlayShortcut } from './keyboardPlay';
import {
  beginShot,
  clampPower,
  createInitialPlayState,
  finishShot,
  rotateHeading,
  type MockPlayState,
} from './mockPlay';

function statusFromPhase(phase: MockPlayState['phase']): 'ready' | 'moving' | 'holed' {
  return phase;
}

export function App() {
  const [play, setPlay] = useState(createInitialPlayState);
  const [textScale, setTextScale] = useState<TextScale>(1);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => {
      setReducedMotion(media.matches);
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--pg-text-scale', String(textScale));
  }, [textScale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shouldIgnoreAimShortcut(event.target)) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready'
            ? { ...current, headingRad: rotateHeading(current.headingRad, -0.06) }
            : current,
        );
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready'
            ? { ...current, headingRad: rotateHeading(current.headingRad, 0.06) }
            : current,
        );
      }
      if (event.key === 'ArrowUp' || event.key === ']') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready'
            ? { ...current, power: clampPower(current.power + 0.05) }
            : current,
        );
      }
      if (event.key === 'ArrowDown' || event.key === '[') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready'
            ? { ...current, power: clampPower(current.power - 0.05) }
            : current,
        );
      }
      if (event.key === ' ' || event.key === 'Enter') {
        if (shouldIgnorePlayShortcut(event.target)) {
          return;
        }
        event.preventDefault();
        setPlay((current) => {
          const resolution = beginShot(current);
          if (resolution === null) {
            return current;
          }
          window.setTimeout(() => {
            setPlay((moving) => finishShot(moving, resolution.landing));
          }, reducedMotion ? 120 : resolution.flightMs);
          return resolution.next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reducedMotion]);

  const headingDeg = useMemo(() => Math.round((play.headingRad * 180) / Math.PI), [play.headingRad]);
  const powerPercent = Math.round(play.power * 100);
  const canAim = play.phase === 'ready';

  const fireShot = (): void => {
    setPlay((current) => {
      const resolution = beginShot(current);
      if (resolution === null) {
        return current;
      }
      window.setTimeout(() => {
        setPlay((moving) => finishShot(moving, resolution.landing));
      }, reducedMotion ? 120 : resolution.flightMs);
      return resolution.next;
    });
  };

  return (
    <div className="prototype-shell">
      <header className="prototype-header pg-panel">
        <div>
          <p className="eyebrow">조작 프로토타입</p>
          <h1>파크골프 웹</h1>
          <p className="lede">방향과 세기를 고른 뒤 샷을 눌러 보세요. 물리 엔진 연동 전 모의 상태입니다.</p>
        </div>
        <label className="pg-label scale-label">
          글자 크기
          <select
            aria-label="글자 크기"
            value={textScale}
            onChange={(event) => setTextScale(Number(event.target.value) as TextScale)}
          >
            {textScaleOptions.map((scale) => (
              <option key={scale} value={scale}>
                {Math.round(scale * 100)}%
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="prototype-stage">
        <SceneView play={play} reducedMotion={reducedMotion} />

        <aside className="hud pg-panel" aria-label="플레이 조작">
          <StatusMessage status={statusFromPhase(play.phase)}>{play.statusText}</StatusMessage>

          <dl className="hud-stats">
            <div>
              <dt>타수</dt>
              <dd>{play.strokes}</dd>
            </div>
            <div>
              <dt>방향</dt>
              <dd>{headingDeg}°</dd>
            </div>
            <div>
              <dt>세기</dt>
              <dd>{powerPercent}%</dd>
            </div>
          </dl>

          <div className="control-row" role="group" aria-label="방향 조절">
            <Button
              variant="secondary"
              disabled={!canAim}
              aria-label="왼쪽으로 조준"
              onClick={() =>
                setPlay((current) => ({
                  ...current,
                  headingRad: rotateHeading(current.headingRad, -0.08),
                }))
              }
            >
              왼쪽
            </Button>
            <Button
              variant="secondary"
              disabled={!canAim}
              aria-label="오른쪽으로 조준"
              onClick={() =>
                setPlay((current) => ({
                  ...current,
                  headingRad: rotateHeading(current.headingRad, 0.08),
                }))
              }
            >
              오른쪽
            </Button>
          </div>

          <label className="pg-label" htmlFor="power">
            샷 세기
          </label>
          <input
            id="power"
            className="pg-slider"
            type="range"
            min={5}
            max={100}
            step={1}
            disabled={!canAim}
            value={powerPercent}
            aria-valuemin={5}
            aria-valuemax={100}
            aria-valuenow={powerPercent}
            onChange={(event) =>
              setPlay((current) => ({
                ...current,
                power: clampPower(Number(event.target.value) / 100),
              }))
            }
          />

          <div className="control-row">
            <Button disabled={!canAim} onClick={fireShot}>
              샷
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPlay(createInitialPlayState())}
            >
              다시 시작
            </Button>
          </div>

          <p className="hint">
            키보드: ← → 조준, ↑ ↓ 세기, 플레이 영역 Space/Enter 샷(버튼 포커스 시 해당 버튼만)
          </p>
        </aside>
      </div>
    </div>
  );
}
