import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createSession, finishSession, getHighScores, updateSessionScore } from './api';
import type { GameScreen, HighScore, PlayerProfile, SessionResult } from './types';
import type { ArcadeScene, Difficulty, TimedPowerUp } from './game/ArcadeScene';
import { SoundEffects } from './game/SoundEffects';
import type { SoundEffectName, SoundSettings } from './game/SoundEffects';
import { ACHIEVEMENTS, loadAchievements, saveAchievements } from './game/Achievements';
import { DEFAULT_GRAPHICS, isGraphicsQuality, type GraphicsQuality } from './game/graphics';
import { DIFFICULTY_SETTINGS } from './game/rules';
import { themeForLevel } from './game/theme';
import { Backdrop } from './ui/Backdrop';
import { Countdown, LevelTitle } from './ui/Countdown';
import { GameHud, type PowerUpTimer } from './ui/GameHud';
import { Icon } from './ui/Icon';
import { LoadingScreen } from './ui/LoadingScreen';
import { MainMenu } from './ui/MainMenu';
import { prefersReducedMotion } from './ui/motion';
import { OptionsPanel } from './ui/OptionsPanel';
import { AchievementsPanel, ExitPanel, LevelComplete, ProfilePanel, ResultPanel, ScoresPanel, type GameResult } from './ui/panels';
import { PausePanel, type PauseQuestion } from './ui/PausePanel';

const PROFILE_STORAGE_KEY = 'ball-brick.player-profile.v1';
const SOUND_STORAGE_KEY = 'ball-brick.sound-settings.v1';
const DIFFICULTY_STORAGE_KEY = 'ball-brick.difficulty.v1';
const SHAKE_STORAGE_KEY = 'ball-brick.screen-shake.v1';
const GRAPHICS_STORAGE_KEY = 'ball-brick.graphics.v1';
/** Long enough to enjoy the loading animation. Real loading may take longer on a slow connection. */
const MIN_LOADING_MS = 1_400;
const LOADING_FADE_MS = 450;
/** A font that is this late should not hold up the game. */
const FONT_PATIENCE_MS = 4_000;
const LEVEL_INTRO_MS = 1_800;
/** Keeps dragging a slider from playing a sound for every step. */
const TOGGLE_SOUND_GAP_MS = 90;
/** The server drops sessions it has not heard from for a day. */
const SESSION_CHECK_IN_MS = 5 * 60_000;

/** Space kept free under the play field, so the touch buttons fit below the paddle. */
const FIELD_BOTTOM_INSET = 26;
/** Longer messages do not fit between the touch buttons on a phone. */
const LONG_MESSAGE_LENGTH = 45;

type SaveOutcome = 'saved' | 'expired' | 'failed';

/** Matches the error the server sends with a 404 when it no longer has the session. */
function saveFailure(error: unknown): 'expired' | 'failed' {
  return error instanceof Error && error.message === 'Game session not found.' ? 'expired' : 'failed';
}

function loadScreenShake(): boolean {
  try {
    return localStorage.getItem(SHAKE_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function loadGraphics(): GraphicsQuality {
  try {
    const value = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    return isGraphicsQuality(value) ? value : DEFAULT_GRAPHICS;
  } catch {
    return DEFAULT_GRAPHICS;
  }
}

function loadProfile(): PlayerProfile | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) ?? 'null');
    return isPlayerProfile(value) ? value : null;
  } catch {
    // Continue with an in-memory profile when browser storage is unavailable.
    return null;
  }
}

async function loadFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const fonts = Promise.all([document.fonts.load("1rem 'Lilita One'"), document.fonts.load("1rem 'Nunito'")]);
  const patience = new Promise(resolve => { window.setTimeout(resolve, FONT_PATIENCE_MS); });
  // The page falls back to system fonts, so a failure is not a problem.
  await Promise.race([fonts, patience]).catch(() => undefined);
}

function loadDifficulty(): Difficulty {
  try {
    const value = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    return value === 'casual' || value === 'expert' ? value : 'standard';
  } catch {
    return 'standard';
  }
}

function loadSoundSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    if (!raw) return { volume: 0.25, muted: false };
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return { volume: 0.25, muted: false };
    const settings = value as Partial<SoundSettings>;
    return {
      volume: typeof settings.volume === 'number' ? Math.max(0, Math.min(1, settings.volume)) : 0.25,
      muted: settings.muted === true,
    };
  } catch {
    return { volume: 0.25, muted: false };
  }
}

function isPlayerProfile(value: unknown): value is PlayerProfile {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<PlayerProfile>;
  return typeof candidate.name === 'string' && candidate.name.trim().length > 0 &&
    typeof candidate.age === 'number' && Number.isInteger(candidate.age) && candidate.age >= 1 && candidate.age <= 120;
}

const isInGame = (screen: GameScreen) => screen === 'playing' || screen === 'paused' || screen === 'resuming' || screen === 'levelup';

type Dialog = 'options' | 'achievements' | 'scores' | 'exit';

export function App() {
  const sceneHost = useRef<HTMLDivElement>(null);
  const scene = useRef<ArcadeScene | null>(null);
  const hud = useRef<HTMLElement>(null);
  const timerId = useRef(0);
  const sound = useRef<SoundEffects | null>(null);
  const lastToggleSound = useRef(-Infinity);
  const topScore = useRef<number | null>(null);
  const currentLevel = useRef(1);
  const shakeAllowed = useRef(true);
  /** The player is in another tab or window. */
  const away = useRef(false);
  const sessionId = useRef<string | null>(null);
  const currentScore = useRef(0);
  const scoreQueue = useRef<Promise<void>>(Promise.resolve());
  const [screen, showScreen] = useState<GameScreen>('loading');
  /**
   * The screen as of the latest change. React shows a change a moment later, so anything that can happen at any time,
   * like the player leaving, has to look here. Otherwise it would act on the previous screen.
   */
  const latestScreen = useRef<GameScreen>('loading');
  const setScreen = useCallback((next: GameScreen) => {
    latestScreen.current = next;
    showScreen(next);
  }, []);
  const [loadProgress, setLoadProgress] = useState(0);
  const [shownLongEnough, setShownLongEnough] = useState(false);
  const [showLoading, setShowLoading] = useState(true);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const [bossHealth, setBossHealth] = useState({ current: 0, maximum: 0 });
  const [bricks, setBricks] = useState({ remaining: 0, total: 0 });
  const [timers, setTimers] = useState<Partial<Record<TimedPowerUp, PowerUpTimer>>>({});
  const [ballReady, setBallReady] = useState(false);
  /** A new level stands still until its first launch, and so do the power-up bars. */
  const [levelHeld, setLevelHeld] = useState(false);
  const [soundSettings, setSoundSettings] = useState<SoundSettings>(loadSoundSettings);
  const [difficulty, setDifficulty] = useState<Difficulty>(loadDifficulty);
  const [scores, setScores] = useState<HighScore[]>([]);
  const [scoresUnavailable, setScoresUnavailable] = useState(false);
  const [screenShake, setScreenShake] = useState(loadScreenShake);
  const [graphics, setGraphics] = useState(loadGraphics);
  /** The scene reads this for every frame, so a change shows at once. */
  const currentGraphics = useRef(graphics);
  /** How long the picture is slowed down for, or 0 at normal speed. */
  const [slowMotionMs, setSlowMotionMs] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [question, setQuestion] = useState<PauseQuestion | null>(null);
  const [outcome, setOutcome] = useState<GameResult | null>(null);
  /** The level to announce while it is new. */
  const [newLevel, setNewLevel] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [unlockedAchievements, setUnlockedAchievements] = useState<string[]>(loadAchievements);
  const unlockedAchievementsRef = useRef(unlockedAchievements);

  const notify = useCallback((message: string) => setToast(message), []);
  const getSound = useCallback(() => {
    sound.current ??= new SoundEffects(loadSoundSettings());
    return sound.current;
  }, []);
  const playSound = useCallback((name: SoundEffectName) => getSound().play(name), [getSound]);

  const unlockAchievement = useCallback((id: string) => {
    if (unlockedAchievementsRef.current.includes(id)) return;
    const achievement = ACHIEVEMENTS.find(item => item.id === id);
    if (!achievement) return;
    const next = [...unlockedAchievementsRef.current, id];
    unlockedAchievementsRef.current = next;
    setUnlockedAchievements(next);
    saveAchievements(next);
    notify(`Achievement unlocked: ${achievement.title}`);
  }, [notify]);

  const refreshScores = useCallback(async () => {
    try {
      const response = await getHighScores();
      setScores(response.scores.slice(0, 1));
      topScore.current = response.scores[0]?.score ?? null;
      setScoresUnavailable(false);
    } catch {
      setScoresUnavailable(true);
    }
  }, []);

  const closeSession = useCallback(async (result: SessionResult): Promise<SaveOutcome> => {
    const id = sessionId.current;
    if (!id) return 'failed';
    // Detach the session before awaiting, so a new game can start while this one is saving.
    const finalScore = currentScore.current;
    const pendingScores = scoreQueue.current;
    sessionId.current = null;
    let outcome: SaveOutcome = 'saved';
    try {
      await pendingScores;
      await finishSession(id, finalScore, result);
    } catch (error) {
      outcome = saveFailure(error);
    }
    await refreshScores();
    return outcome;
  }, [refreshScores]);

  const onScoreChange = useCallback((nextScore: number) => {
    currentScore.current = nextScore;
    setScore(nextScore);
    if (nextScore >= 100) unlockAchievement('first-break');
    const id = sessionId.current;
    if (!id) return;
    scoreQueue.current = scoreQueue.current
      .then(async () => { await updateSessionScore(id, nextScore); })
      .catch((error: unknown) => {
        notify(saveFailure(error) === 'expired'
          ? 'This game session expired, so your score could not be saved.'
          : 'Score sync failed. Check that the game server is running.');
      });
  }, [notify, unlockAchievement]);

  const onGameOver = useCallback(async (result: SessionResult) => {
    if (result === 'won') unlockAchievement('campaign-clear');
    playSound(result === 'won' ? 'victory' : 'gameOver');
    const summary = result === 'won' ? 'You cleared every level! ' : '';
    const finalScore = currentScore.current;
    const previousBest = topScore.current;
    const saving: GameResult = {
      result,
      score: finalScore,
      level: currentLevel.current,
      best: previousBest,
      isNewBest: false,
      message: `${summary}Saving your score…`,
    };
    setQuestion(null);
    setDialog(null);
    setNewLevel(null);
    setScreen('over');
    setOutcome(saving);
    const saved = await closeSession(result);
    const messages: Record<SaveOutcome, string> = {
      saved: 'Your score has been saved to the arcade board.',
      expired: 'This game session expired, so your score could not be saved.',
      failed: 'Your score could not be saved. Check that the game server is running.',
    };
    // Leave the panel alone if the player has already moved on.
    setOutcome(current => current === saving ? {
      ...saving,
      best: topScore.current,
      isNewBest: saved === 'saved' && finalScore > (previousBest ?? 0),
      message: summary + messages[saved],
    } : current);
  }, [closeSession, playSound, unlockAchievement, setScreen]);

  useEffect(() => () => {
    scene.current?.dispose();
    scene.current = null;
  }, []);

  useEffect(() => {
    if (screen === 'menu') void refreshScores();
  }, [refreshScores, screen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    sound.current?.configure(soundSettings);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(soundSettings));
    } catch {
      // Sound settings still work for this visit if browser storage is disabled.
    }
  }, [soundSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
    } catch {
      // The selected difficulty still applies for this visit.
    }
  }, [difficulty]);

  useEffect(() => {
    shakeAllowed.current = screenShake;
    try {
      localStorage.setItem(SHAKE_STORAGE_KEY, screenShake ? 'on' : 'off');
    } catch {
      // The setting still applies for this visit.
    }
  }, [screenShake]);

  useEffect(() => {
    currentGraphics.current = graphics;
    try {
      localStorage.setItem(GRAPHICS_STORAGE_KEY, graphics);
    } catch {
      // The setting still applies for this visit.
    }
  }, [graphics]);

  useEffect(() => {
    if (!slowMotionMs) return;
    const timer = window.setTimeout(() => setSlowMotionMs(0), slowMotionMs);
    return () => window.clearTimeout(timer);
  }, [slowMotionMs]);

  const inGame = isInGame(screen);
  useEffect(() => {
    if (!inGame) return;
    // A paused game sends no score updates, so check in to keep its session alive.
    const timer = window.setInterval(() => {
      const id = sessionId.current;
      if (id) void updateSessionScore(id, currentScore.current).catch(() => undefined);
    }, SESSION_CHECK_IN_MS);
    return () => window.clearInterval(timer);
  }, [inGame]);

  /** Loads the 3D scene once. It draws the menu background as well as the game. */
  const prepareScene = useCallback(async (onDownloaded?: () => void) => {
    if (scene.current) return;
    const { ArcadeScene: Scene } = await import('./game/ArcadeScene');
    onDownloaded?.();
    if (scene.current || !sceneHost.current) return;
    scene.current = new Scene(sceneHost.current, {
      onScoreChange,
      onLivesChange: setLives,
      onLevelChange: nextLevel => {
        setLevel(nextLevel);
        currentLevel.current = nextLevel;
        setNewLevel(nextLevel);
        setLevelHeld(nextLevel > 1);
        if (nextLevel > 1) {
          // The game waits while the finished level is celebrated and the next one is announced.
          scene.current?.pause();
          setScreen('levelup');
        }
        if (nextLevel >= 3) unlockAchievement('level-three');
      },
      onPowerUp: notify,
      onPowerUpCollected: () => unlockAchievement('power-hunter'),
      onBallReady: ready => {
        setBallReady(ready);
        if (!ready) setLevelHeld(false);
      },
      onSound: playSound,
      onBossHealthChange: (current, maximum) => setBossHealth({ current, maximum }),
      onGameOver: result => { void onGameOver(result); },
      onSlowMotion: setSlowMotionMs,
      onBricksChange: (remaining, total) => setBricks({ remaining, total }),
      onTimedPowerUp: (kind, durationMs) => {
        timerId.current += 1;
        const timer = durationMs > 0 ? { id: timerId.current, durationMs } : undefined;
        setTimers(current => ({ ...current, [kind]: timer }));
      },
    }, {
      getInsets: () => {
        const bar = hud.current?.getBoundingClientRect();
        // On low, wide screens the status panels stand beside the field and cover nothing.
        if (!bar || bar.height > window.innerHeight / 2) return { top: 0, bottom: 0 };
        // Leaves room for the rail along the top of the field.
        return { top: bar.bottom + 4 + window.innerHeight * 0.02, bottom: FIELD_BOTTOM_INSET };
      },
      prefersReducedMotion,
      allowsShake: () => shakeAllowed.current,
      getGraphics: () => currentGraphics.current,
    });
  }, [notify, onGameOver, onScoreChange, playSound, unlockAchievement, setScreen]);

  useEffect(() => {
    const timer = window.setTimeout(() => setShownLongEnough(true), MIN_LOADING_MS);
    let cancelled = false;
    // Each finished piece of work moves the bar by roughly its share of the wait.
    const advance = (share: number) => { if (!cancelled) setLoadProgress(progress => progress + share); };
    void Promise.all([
      loadFonts().then(() => advance(0.2)),
      // Without WebGL the menu still works over its painted background. Starting a game reports the problem.
      prepareScene(() => advance(0.5)).then(() => advance(0.3), () => undefined),
    ]).then(() => { if (!cancelled) setLoadProgress(1); });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setLoadProgress(0);
    };
  }, [prepareScene]);

  useEffect(() => {
    if (screen !== 'loading' || !shownLongEnough || loadProgress < 1) return;
    const savedProfile = loadProfile();
    setProfile(savedProfile);
    setScreen(savedProfile ? 'menu' : 'profile');
  }, [loadProgress, screen, shownLongEnough, setScreen]);

  const isLoading = screen === 'loading';
  useEffect(() => {
    if (isLoading) return;
    const timer = window.setTimeout(() => setShowLoading(false), LOADING_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  const beginGame = useCallback(async () => {
    setDialog(null);
    setQuestion(null);
    setOutcome(null);
    setSlowMotionMs(0);
    setScreen('starting');
    try {
      void getSound().unlock().catch(() => undefined);
      await prepareScene();
      const session = await createSession(profile?.name);
      sessionId.current = session.id;
      scoreQueue.current = Promise.resolve();
      currentScore.current = 0;
      setScore(0);
      setLives(DIFFICULTY_SETTINGS[difficulty].lives);
      setLevel(1);
      setBallReady(false);
      scene.current?.start(difficulty);
      setHasPlayed(true);
      // The player may have left while the game was starting.
      if (away.current) scene.current?.pause();
      setScreen(away.current ? 'paused' : 'playing');
    } catch (error) {
      scene.current?.hide();
      setScreen('menu');
      notify(`Could not start a game. Start the local server first. ${error instanceof Error ? error.message : ''}`);
    }
  }, [difficulty, getSound, notify, prepareScene, profile, setScreen]);

  const startGame = useCallback(async () => {
    if (screen === 'starting' || inGame) return;
    if (!profile) {
      setScreen('profile');
      return;
    }
    await beginGame();
  }, [beginGame, inGame, profile, screen, setScreen]);

  const endSession = useCallback(async () => {
    const messages: Record<SaveOutcome, string> = {
      saved: 'Session saved.',
      expired: 'This game session expired, so your score could not be saved.',
      failed: 'Could not save this session. Check that the game server is running.',
    };
    notify(messages[await closeSession('abandoned')]);
  }, [closeSession, notify]);

  const quitToMenu = useCallback(async () => {
    if (!inGame && screen !== 'over') return;
    scene.current?.hide();
    setBallReady(false);
    setQuestion(null);
    setOutcome(null);
    setSlowMotionMs(0);
    setScreen('menu');
    if (inGame) await endSession();
  }, [endSession, inGame, screen, setScreen]);

  const restartGame = useCallback(async () => {
    if (screen !== 'paused') return;
    // Closing takes the old session and score with it at once, so both can run side by side.
    const saving = endSession();
    await beginGame();
    await saving;
  }, [beginGame, endSession, screen]);

  const pauseGame = useCallback(() => {
    if (!isInGame(latestScreen.current) || latestScreen.current === 'paused') return;
    scene.current?.pause();
    setScreen('paused');
  }, [setScreen]);

  const askToQuit = useCallback(() => {
    if (!inGame) return;
    pauseGame();
    setQuestion('quit');
  }, [inGame, pauseGame]);

  const resumeGame = useCallback(() => {
    if (screen !== 'paused') return;
    setQuestion(null);
    setScreen('resuming');
  }, [screen, setScreen]);

  const onCountdownTick = useCallback(() => playSound('count'), [playSound]);
  const onCountdownDone = useCallback(() => {
    // The player may have left at the very end of the countdown.
    if (latestScreen.current !== 'resuming') return;
    playSound('go');
    setNewLevel(null);
    scene.current?.resume();
    setScreen('playing');
  }, [playSound, setScreen]);
  /** The next level waits for the player to launch, so it needs no countdown. */
  const onLevelCelebrated = useCallback(() => {
    if (latestScreen.current !== 'levelup') return;
    scene.current?.resume();
    setScreen('playing');
  }, [setScreen]);

  useEffect(() => {
    if (screen !== 'playing' || newLevel === null) return;
    const timer = window.setTimeout(() => setNewLevel(null), LEVEL_INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [newLevel, screen]);

  useEffect(() => {
    const leave = () => {
      away.current = true;
      getSound().silence();
      pauseGame();
    };
    // The game stays paused, so the player decides when to continue.
    const comeBack = () => {
      away.current = false;
      getSound().allow();
    };
    const onVisibilityChange = () => {
      if (document.hidden) leave();
      else if (document.hasFocus()) comeBack();
    };
    window.addEventListener('blur', leave);
    window.addEventListener('focus', comeBack);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', leave);
      window.removeEventListener('focus', comeBack);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [getSound, pauseGame]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dialog) setDialog(null);
      else if (question) setQuestion(null);
      else if (screen === 'playing' || screen === 'resuming') pauseGame();
      else if (screen === 'paused') resumeGame();
      else if (screen === 'over') void quitToMenu();
      else if (screen === 'profile' && profile) setScreen('menu');
      else if (screen === 'menu') setDialog('exit');
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [dialog, pauseGame, profile, question, quitToMenu, resumeGame, screen, setScreen]);

  const saveProfile = (nextProfile: PlayerProfile) => {
    setProfile(nextProfile);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    } catch {
      notify('Profile saved for this visit. Browser storage is unavailable.');
    }
    setScreen('menu');
  };

  const closeTab = () => {
    window.close();
    setDialog(null);
    notify('If the tab stayed open, close it from your browser.');
  };

  const playToggleSound = () => {
    const now = performance.now();
    if (now - lastToggleSound.current < TOGGLE_SOUND_GAP_MS) return;
    lastToggleSound.current = now;
    playSound('toggle');
  };

  const changeSound = (settings: SoundSettings) => {
    setSoundSettings(settings);
    // Applied at once, so the sound below already has the new volume.
    getSound().configure(settings);
    if (!settings.muted) playToggleSound();
  };

  const playButtonSound = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (button && !button.closest('[data-own-sound], [data-game-control]')) playSound('button');
  };

  const gameVisible = inGame || screen === 'starting';
  const fieldVisible = gameVisible || screen === 'over';
  const covered = dialog !== null;
  const theme = themeForLevel(level);

  return (
    <div className={`app-shell ${gameVisible ? 'in-game' : ''} ${screen === 'loading' ? 'is-loading' : ''}`} onClickCapture={playButtonSound}>
      <Backdrop scene={fieldVisible ? theme.id : 'menu'} key={fieldVisible ? theme.id : 'menu'} />
      <div className="scene-layer" ref={sceneHost} aria-hidden="true" />

      {screen === 'menu' && profile && (
        <MainMenu
          playerName={profile.name}
          difficulty={difficulty}
          still={showLoading}
          covered={covered}
          onPlay={() => void startGame()}
          onOptions={() => setDialog('options')}
          onScores={() => setDialog('scores')}
          onAwards={() => setDialog('achievements')}
          onExit={() => setDialog('exit')}
        />
      )}

      {screen === 'profile' && (
        <ProfilePanel profile={profile} onSave={saveProfile} onInvalid={notify} onBack={profile ? () => setScreen('menu') : undefined} />
      )}

      {gameVisible && (
        <GameHud
          ref={hud}
          level={level}
          levelName={theme.name}
          score={score}
          lives={lives}
          bricks={bricks}
          boss={bossHealth}
          timers={timers}
          running={screen === 'playing' && !slowMotionMs && !levelHeld}
          canPause={screen === 'playing' || screen === 'resuming'}
          covered={screen === 'paused' || screen === 'levelup'}
          onPause={pauseGame}
          onQuit={askToQuit}
        />
      )}

      {screen === 'playing' && ballReady && (newLevel === null
        ? <div className="launch-hint" role="status">Tap or press a key to launch</div>
        : <div className="level-intro"><LevelTitle level={newLevel} name={theme.name} /></div>
      )}
      {screen === 'playing' && (
        <div className="game-shortcut-hint" aria-hidden="true">Press Esc to pause</div>
      )}
      {(screen === 'playing' || screen === 'resuming') && (
        <div className="touch-controls" data-game-control role="group" aria-label="Touch paddle controls">
          {([-1, 1] as const).map(direction => (
            <button
              className="toy-button toy-mint touch-control-button"
              key={direction}
              type="button"
              aria-label={direction < 0 ? 'Move paddle left' : 'Move paddle right'}
              data-game-control
              onPointerDown={event => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                scene.current?.setTouchDirection(direction);
              }}
              onPointerUp={() => scene.current?.setTouchDirection(0)}
              onPointerCancel={() => scene.current?.setTouchDirection(0)}
              onLostPointerCapture={() => scene.current?.setTouchDirection(0)}
            ><Icon name={direction < 0 ? 'left' : 'right'} /></button>
          ))}
        </div>
      )}

      {screen === 'levelup' && <LevelComplete level={level - 1} score={score} onDone={onLevelCelebrated} />}
      {screen === 'resuming' && (
        <Countdown
          intro={newLevel === null || newLevel === 1 ? undefined : { level: newLevel, name: theme.name }}
          onTick={onCountdownTick}
          onDone={onCountdownDone}
        />
      )}
      {screen === 'paused' && !dialog && (
        <PausePanel
          score={score}
          level={level}
          lives={lives}
          question={question}
          onAsk={setQuestion}
          onResume={resumeGame}
          onOptions={() => setDialog('options')}
          onRestart={() => void restartGame()}
          onQuit={() => void quitToMenu()}
        />
      )}
      {/* A win by defeating the boss is shown in slow motion first. */}
      {screen === 'over' && outcome && !slowMotionMs && (
        <ResultPanel outcome={outcome} onPlayAgain={() => void startGame()} onMenu={() => void quitToMenu()} />
      )}

      {dialog === 'options' && (
        <OptionsPanel
          sound={soundSettings}
          screenShake={screenShake}
          graphics={graphics}
          difficulty={difficulty}
          duringGame={screen !== 'menu'}
          onSoundChange={changeSound}
          onScreenShakeChange={enabled => { setScreenShake(enabled); playToggleSound(); }}
          onGraphicsChange={value => { setGraphics(value); playToggleSound(); }}
          onDifficultyChange={value => { setDifficulty(value); playToggleSound(); }}
          onEditProfile={() => { setDialog(null); setScreen('profile'); }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'scores' && <ScoresPanel scores={scores} unavailable={scoresUnavailable} onClose={() => setDialog(null)} />}
      {dialog === 'achievements' && <AchievementsPanel unlocked={unlockedAchievements} onClose={() => setDialog(null)} />}
      {dialog === 'exit' && <ExitPanel onStay={() => setDialog(null)} onLeave={closeTab} />}

      {hasPlayed && <div className="curtain" key={fieldVisible ? 'game' : 'menu'} aria-hidden="true" />}
      {showLoading && <LoadingScreen progress={loadProgress} leaving={screen !== 'loading'} />}
      {toast && <div className={`toast ${toast.length > LONG_MESSAGE_LENGTH ? 'toast-long' : ''}`} role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}
