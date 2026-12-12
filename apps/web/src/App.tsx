import { useEffect, useRef, useState } from 'react';
import { Button, RoundResults, ScorecardPanel, StatusMessage } from '@park-golf/ui';
import {
  createDemoCourse,
  createDemoHole,
  type CharacterPose,
  type CourseCameraMode,
} from '@park-golf/renderer';
import { CourseCanvas } from './CourseCanvas';
import {
  isPlayScreenShortcutAllowed,
  shouldIgnoreAimShortcut,
  shouldIgnorePlayShortcut,
} from './keyboardPlay';
import { createDemoScorecard } from './mockScorecard';
import {
  beginShot,
  clampPower,
  createInitialPlayState,
  finishShot,
  interpolateBall,
  rotateHeading,
  statusTone,
  toBallState,
  type PlayBall,
  type PlayPhase,
  type PlayState,
} from './playState';

type AppScreen = 'play' | 'scorecard' | 'results';

function poseFromPhase(phase: PlayPhase): CharacterPose {
  if (phase === 'moving') {
    return 'shot';
  }
  if (phase === 'holed') {
    return 'holed';
  }
  return 'idle';
}

const course = createDemoCourse();
const hole = createDemoHole();

const cameraModes: ReadonlyArray<{ id: CourseCameraMode; label: string }> = [
  { id: 'shot', label: '샷 카메라' },
  { id: 'follow', label: '공 추적' },
  { id: 'overview', label: '코스 개요' },
];

export function App() {
  const [play, setPlay] = useState<PlayState>(() => createInitialPlayState(hole));
  const [cameraMode, setCameraMode] = useState<CourseCameraMode>('shot');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [displayBall, setDisplayBall] = useState<PlayBall>(() => createInitialPlayState(hole).ball);
  const [screen, setScreen] = useState<AppScreen>('play');
  const shotTokenRef = useRef(0);
  const reducedMotionRef = useRef(reducedMotion);
  const cameraModeRef = useRef(cameraMode);
  reducedMotionRef.current = reducedMotion;
  cameraModeRef.current = cameraMode;
  const scorecard = createDemoScorecard(play);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setDisplayBall(play.ball);
  }, [play.ball, play.phase]);

  const canAim = play.phase === 'ready' && !play.inputLocked;
  const powerPercent = Math.round(play.power * 100);
  const headingDeg = Math.round((play.headingRad * 180) / Math.PI);

  const runShot = (): void => {
    setPlay((current) => {
      const resolution = beginShot(current);
      if (resolution === null) {
        return current;
      }

      const token = shotTokenRef.current + 1;
      shotTokenRef.current = token;
      const origin = current.ball;
      const duration = reducedMotionRef.current ? 120 : resolution.flightMs;
      const startedAt = performance.now();

      const tick = (now: number): void => {
        if (shotTokenRef.current !== token) {
          return;
        }
        const progress = Math.min(1, (now - startedAt) / duration);
        setDisplayBall(interpolateBall(origin, resolution.landing, progress));
        if (progress < 1) {
          window.requestAnimationFrame(tick);
          return;
        }
        setPlay((moving) => finishShot(moving, resolution.landing, hole));
      };

      window.requestAnimationFrame(tick);
      if (cameraModeRef.current === 'shot') {
        setCameraMode('follow');
      }
      return resolution.next;
    });
  };

  const runShotRef = useRef(runShot);
  runShotRef.current = runShot;
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isPlayScreenShortcutAllowed(screenRef.current)) {
        return;
      }
      if (shouldIgnoreAimShortcut(event.target)) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready' && !current.inputLocked
            ? { ...current, headingRad: rotateHeading(current.headingRad, -0.06) }
            : current,
        );
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready' && !current.inputLocked
            ? { ...current, headingRad: rotateHeading(current.headingRad, 0.06) }
            : current,
        );
      }
      if (event.key === 'ArrowUp' || event.key === ']') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready' && !current.inputLocked
            ? { ...current, power: clampPower(current.power + 0.05) }
            : current,
        );
      }
      if (event.key === 'ArrowDown' || event.key === '[') {
        event.preventDefault();
        setPlay((current) =>
          current.phase === 'ready' && !current.inputLocked
            ? { ...current, power: clampPower(current.power - 0.05) }
            : current,
        );
      }
      if (event.key === ' ' || event.key === 'Enter') {
        if (shouldIgnorePlayShortcut(event.target)) {
          return;
        }
        event.preventDefault();
        runShotRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const reset = (): void => {
    shotTokenRef.current += 1;
    const initial = createInitialPlayState(hole);
    setPlay(initial);
    setDisplayBall(initial.ball);
    setCameraMode('shot');
    setScreen('play');
  };

  useEffect(() => {
    if (play.phase === 'holed') {
      setScreen('results');
    }
  }, [play.phase]);

  return (
    <div className="app-shell">
      <header className="app-header pg-panel">
        <div>
          <p className="eyebrow">모바일 플레이 조작</p>
          <h1>파크골프 웹</h1>
          <p className="lede">
            {course.name} · {hole.id} · Par {hole.par} · 터치와 키보드로 샷을 해보세요.
          </p>
        </div>
        <StatusMessage status={statusTone(play.phase)}>{play.statusText}</StatusMessage>
        <div className="control-row" role="navigation" aria-label="화면 전환">
          <Button
            variant={screen === 'play' ? 'primary' : 'secondary'}
            aria-pressed={screen === 'play'}
            onClick={() => setScreen('play')}
          >
            플레이
          </Button>
          <Button
            variant={screen === 'scorecard' ? 'primary' : 'secondary'}
            aria-pressed={screen === 'scorecard'}
            onClick={() => setScreen('scorecard')}
          >
            스코어카드
          </Button>
          <Button
            variant={screen === 'results' ? 'primary' : 'secondary'}
            aria-pressed={screen === 'results'}
            onClick={() => setScreen('results')}
          >
            결과
          </Button>
        </div>
      </header>

      {screen === 'scorecard' ? (
        <section className="pg-panel score-screen" aria-label="스코어카드 화면">
          <ScorecardPanel scorecard={scorecard} />
          <p className="hint">엔진(#20) 연동 전 모의 Scorecard입니다. 미완료 홀은 — 로 표시됩니다.</p>
          <Button variant="secondary" onClick={() => setScreen('play')}>
            플레이로 돌아가기
          </Button>
        </section>
      ) : null}

      {screen === 'results' ? (
        <section className="pg-panel score-screen" aria-label="결과 화면">
          <RoundResults scorecard={scorecard} courseName={course.name} onPlayAgain={reset} />
        </section>
      ) : null}

      {screen === 'play' ? (
        <div className="app-stage">
          <div className="canvas-host">
            <CourseCanvas
              hole={hole}
              ball={toBallState(displayBall, play.phase)}
              cameraMode={cameraMode}
              headingRad={play.headingRad}
              characterPose={poseFromPhase(play.phase)}
              reducedMotion={reducedMotion}
            />
          </div>

          <aside className="hud pg-panel" aria-label="플레이 조작">
            <p className="hint" role="status">
              캐릭터 포즈: {poseFromPhase(play.phase)}
              {reducedMotion ? ' · 모션 감소' : ''}
            </p>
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
              <Button disabled={!canAim} onClick={runShot}>
                샷
              </Button>
              <Button variant="secondary" onClick={reset}>
                다시 시작
              </Button>
            </div>

            <div className="control-stack" role="group" aria-label="카메라 전환">
              {cameraModes.map((mode) => (
                <Button
                  key={mode.id}
                  variant={cameraMode === mode.id ? 'primary' : 'secondary'}
                  aria-pressed={cameraMode === mode.id}
                  onClick={() => setCameraMode(mode.id)}
                >
                  {mode.label}
                </Button>
              ))}
            </div>

            <p className="hint">
              키보드: ← → 조준, ↑ ↓ 세기, 플레이 영역에서 Space/Enter 샷. 버튼에 포커스한 Enter는 해당 버튼만
              동작합니다. 공 이동 중에는 입력이 잠깁니다.
            </p>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
