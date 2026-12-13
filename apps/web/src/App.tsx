import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createGroundShotEnvironment, TICKS_PER_SECOND } from '@park-golf/physics-engine';
import type { BallState } from '@park-golf/contracts';
import { advanceRound } from '@park-golf/game-engine';
import {
  createInMemoryAuthAdapter,
  createOptionalAuthService,
  type AccessibilityPreset,
  type AuthSession,
} from '@park-golf/online-service';
import type { CharacterPose, CourseCameraMode } from '@park-golf/renderer';
import {
  Button,
  RoundResults,
  ScorecardPanel,
  StatusMessage,
  textScaleOptions,
  type TextScale,
} from '@park-golf/ui';
import {
  accessibilityPresetOptions,
  applyAccessibilityAppearance,
  applyContrastMode,
} from './accessibilityAppearance';
import { CourseCanvas } from './CourseCanvas';
import { shouldIgnoreAimShortcut, shouldIgnorePlayShortcut } from './keyboardPlay';
import { beginShot, clampPower, createInitialPlayState, finishShot, goToNextHole, rotateHeading, type PlayPhase } from './playState';
import { playableCourses, practice } from './playableCourses';
import { applyTextScale } from './textScale';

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

const degrees = Math.PI / 180;

const cameraModes: ReadonlyArray<{ id: CourseCameraMode; label: string }> = [
  { id: 'shot', label: '샷 카메라' },
  { id: 'follow', label: '공 추적' },
  { id: 'overview', label: '코스 개요' },
];

export function App() {
  const [course, setCourse] = useState(practice);
  const [play, setPlay] = useState(() => createInitialPlayState(practice));
  const holeIndex = play.round.currentHoleIndex;
  const hole = course.holes[holeIndex];
  if (!hole) throw new RangeError('현재 홀의 코스 데이터가 없습니다.');
  const environment = useMemo(() => createGroundShotEnvironment(hole), [hole]);
  const [cameraMode, setCameraMode] = useState<CourseCameraMode>('shot');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [displayBall, setDisplayBall] = useState<BallState | null>(null);
  const [screen, setScreen] = useState<AppScreen>('play');
  const [textScale, setTextScale] = useState<TextScale>(1);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const authService = useMemo(
    () => createOptionalAuthService({ adapter: createInMemoryAuthAdapter() }),
    [],
  );
  const [session, setSession] = useState<AuthSession>(() => authService.getSession());
  const playAreaRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    applyTextScale(document.documentElement, textScale);
  }, [textScale]);

  const signInAnonymously = async (): Promise<void> => {
    setAuthBusy(true);
    setAuthMessage(null);
    const result = await authService.signIn({
      provider: 'anonymous',
      displayName: '플레이어',
      preferredLanguage: 'ko',
      accessibilityPreset: 'default',
    });
    setAuthBusy(false);
    if (!result.ok) {
      setAuthMessage(result.message);
      return;
    }
    setSession(result.value);
    const appearance = applyAccessibilityAppearance(
      document.documentElement,
      result.value.profile.accessibilityPreset,
    );
    setTextScale(appearance.textScale);
  };

  const signOut = (): void => {
    setSession(authService.signOut());
    setAuthMessage(null);
    applyContrastMode(document.documentElement, 'normal');
  };

  const changeAccessibilityPreset = async (preset: AccessibilityPreset): Promise<void> => {
    if (!session.isAuthenticated) return;
    setAuthBusy(true);
    setAuthMessage(null);
    const updated = await authService.updateProfile(session.uid, { accessibilityPreset: preset });
    setAuthBusy(false);
    if (!updated.ok) {
      setAuthMessage(updated.message);
      return;
    }
    setSession({ ...session, profile: updated.value });
    const appearance = applyAccessibilityAppearance(document.documentElement, preset);
    setTextScale(appearance.textScale);
  };

  useEffect(() => {
    if (screen !== 'play') return;
    playAreaRef.current?.focus({ preventScroll: true });
  }, [screen]);

  const shot = play.pendingShot;
  useEffect(() => {
    if (!shot) return;

    let startedAt: number | undefined;
    let frameId: number;
    const durationMs = reducedMotion ? 0 : Math.min(4000, shot.elapsedTicks * 1000 / TICKS_PER_SECOND);
    const tick = (now: number): void => {
      startedAt ??= now;
      const progress = durationMs === 0 ? 1 : Math.min(1, (now - startedAt) / durationMs);
      if (progress < 1) {
        setDisplayBall(shot.frames[Math.floor(progress * shot.elapsedTicks)] ?? shot.ball);
        frameId = window.requestAnimationFrame(tick);
        return;
      }
      setDisplayBall(null);
      setPlay((current) => finishShot(current, shot, environment));
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [environment, shot, reducedMotion]);

  const canAim = play.phase === 'ready';
  const powerPercent = Math.round(play.power * 100);
  const headingDeg = Math.round(rotateHeading(play.headingRad, 0) / degrees) % 360;
  const scorecard = play.round.score.scorecard;
  const canAdvance = advanceRound(play.round) !== null;

  const runShot = (): void => {
    if (!canAim) return;
    setPlay((current) => beginShot(current, environment));
    if (cameraMode === 'shot') setCameraMode('follow');
  };

  const adjustHeading = (change: number): void => {
    setPlay((current) => current.phase === 'ready'
      ? { ...current, headingRad: rotateHeading(current.headingRad, change * degrees) }
      : current);
  };

  const onPlayKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (shouldIgnoreAimShortcut(event.target)) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      adjustHeading(event.key === 'ArrowLeft' ? -1 : 1);
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === '[' || event.key === ']') {
      event.preventDefault();
      const change = event.key === 'ArrowUp' || event.key === ']' ? 0.05 : -0.05;
      setPlay((current) => current.phase === 'ready'
        ? { ...current, power: clampPower(current.power + change) }
        : current);
    }
    if ((event.key === ' ' || event.key === 'Enter') && !shouldIgnorePlayShortcut(event.target)) {
      event.preventDefault();
      if (!event.repeat) runShot();
    }
  };

  const openPlayScreen = (): void => {
    setDisplayBall(null);
    setCameraMode('shot');
    setScreen('play');
  };

  const reset = (): void => {
    setPlay(createInitialPlayState(course));
    openPlayScreen();
  };

  const selectCourse = (id: string): void => {
    const selection = playableCourses.find((option) => option.ref.id === id);
    if (!selection || selection === course) return;
    setCourse(selection);
    setPlay(createInitialPlayState(selection));
    openPlayScreen();
  };

  const nextHole = (): void => {
    setPlay((current) => goToNextHole(course, current));
    openPlayScreen();
  };

  useEffect(() => {
    if (play.phase === 'holed') {
      setScreen('results');
    }
  }, [play.phase]);

  return (
    <div className="app-shell">
      <header className="app-header pg-panel">
        <div className="app-header-top">
          <div>
            <h1>파크골프 웹</h1>
            <p className="lede">
              {course.name} · 기준 타수 {hole.par}타
            </p>
            {course.holes.length > 1 && (
              <p className="lede" aria-label="라운드 진행">홀 {holeIndex + 1} / {course.holes.length}</p>
            )}
          </div>
          <div className="app-header-options">
            <label className="pg-label scale-label">
              코스 선택
              <select
                aria-label="코스 선택"
                value={course.ref.id}
                disabled={play.phase === 'moving'}
                onChange={(event) => selectCourse(event.target.value)}
              >
                {playableCourses.map((option) => (
                  <option key={option.ref.id} value={option.ref.id}>{option.name}</option>
                ))}
              </select>
            </label>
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
            {session.isAuthenticated ? (
              <label className="pg-label scale-label">
                접근성 프리셋
                <select
                  aria-label="접근성 프리셋"
                  value={session.profile.accessibilityPreset}
                  disabled={authBusy}
                  onChange={(event) => {
                    void changeAccessibilityPreset(event.target.value as AccessibilityPreset);
                  }}
                >
                  {accessibilityPresetOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </div>
        <div className="account-row" aria-label="계정">
          <p className="account-status">
            {session.isAuthenticated
              ? `${session.profile.displayName} · 로그인됨`
              : '게스트 · 로그인 없이 플레이 가능'}
          </p>
          {session.isAuthenticated ? (
            <Button variant="secondary" disabled={authBusy} onClick={signOut}>
              로그아웃
            </Button>
          ) : (
            <Button variant="secondary" disabled={authBusy} onClick={() => void signInAnonymously()}>
              익명 로그인
            </Button>
          )}
        </div>
        {authMessage ? (
          <p className="account-error" role="alert">
            {authMessage}
          </p>
        ) : null}
        <StatusMessage status={play.phase === 'paused' ? 'error' : play.phase}>{play.statusText}</StatusMessage>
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
          <Button variant="secondary" onClick={() => setScreen('play')}>
            플레이로 돌아가기
          </Button>
        </section>
      ) : null}

      {screen === 'results' ? (
        <section className="pg-panel score-screen" aria-label="결과 화면">
          <RoundResults
            scorecard={scorecard}
            courseName={course.name}
            {...(!canAdvance && { onPlayAgain: reset })}
          />
          {canAdvance && <Button onClick={nextHole}>다음 홀</Button>}
        </section>
      ) : null}

      {screen === 'play' ? (
        <section
          ref={playAreaRef}
          className="app-stage"
          aria-label="플레이 영역"
          tabIndex={0}
          onKeyDown={onPlayKeyDown}
        >
          <div className="canvas-host">
            <CourseCanvas
              hole={hole}
              ball={play.phase === 'moving' ? displayBall ?? play.ball : play.ball}
              cameraMode={cameraMode}
              headingRad={play.headingRad}
              characterPose={poseFromPhase(play.phase)}
              reducedMotion={reducedMotion}
            />
          </div>

          <aside className="hud pg-panel" aria-label="플레이 조작">
            <dl className="hud-stats">
              <div>
                <dt>타수</dt>
                <dd>{scorecard.holes[holeIndex]?.strokes ?? 0}</dd>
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
                onClick={() => adjustHeading(-1)}
              >
                왼쪽
              </Button>
              <Button
                variant="secondary"
                disabled={!canAim}
                aria-label="오른쪽으로 조준"
                onClick={() => adjustHeading(1)}
              >
                오른쪽
              </Button>
            </div>

            <label className="pg-label" htmlFor="heading">샷 방향</label>
            <input
              id="heading"
              className="pg-slider"
              type="range"
              min={0}
              max={359}
              step={1}
              disabled={!canAim}
              value={headingDeg}
              aria-valuetext={`${headingDeg}도`}
              onChange={(event) => {
                const headingRad = Number(event.target.value) * degrees;
                setPlay((current) => ({ ...current, headingRad }));
              }}
            />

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
              onChange={(event) => {
                const power = clampPower(Number(event.target.value) / 100);
                setPlay((current) => ({ ...current, power }));
              }}
            />

            <div className="control-row" role="group" aria-label="샷 방식">
              <Button
                variant={play.mode === 'stroke' ? 'primary' : 'secondary'}
                aria-pressed={play.mode === 'stroke'}
                disabled={!canAim}
                onClick={() => setPlay((current) => ({ ...current, mode: 'stroke' }))}
              >
                일반 샷
              </Button>
              <Button
                variant={play.mode === 'putt' ? 'primary' : 'secondary'}
                aria-pressed={play.mode === 'putt'}
                disabled={!canAim}
                onClick={() => setPlay((current) => ({ ...current, mode: 'putt' }))}
              >
                퍼트
              </Button>
            </div>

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
              플레이 영역에 포커스를 두고 ← →로 조준, ↑ ↓로 세기 조절, Space 또는 Enter로 샷을 합니다.
            </p>
          </aside>
        </section>
      ) : null}
    </div>
  );
}
