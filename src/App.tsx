import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createSession, finishSession, getHighScores, updateSessionScore } from './api';
import type { GameScreen, HighScore, PlayerProfile, SessionResult } from './types';
import type { ArcadeScene, Difficulty } from './game/ArcadeScene';
import { SoundEffects } from './game/SoundEffects';
import type { SoundEffectName, SoundSettings } from './game/SoundEffects';
import { ACHIEVEMENTS, loadAchievements, saveAchievements } from './game/Achievements';

const PROFILE_STORAGE_KEY = 'ball-brick.player-profile.v1';
const SOUND_STORAGE_KEY = 'ball-brick.sound-settings.v1';
const DIFFICULTY_STORAGE_KEY = 'ball-brick.difficulty.v1';
/** The server drops sessions it has not heard from for a day. */
const SESSION_CHECK_IN_MS = 5 * 60_000;

type SaveOutcome = 'saved' | 'expired' | 'failed';

/** Matches the error the server sends with a 404 when it no longer has the session. */
function saveFailure(error: unknown): 'expired' | 'failed' {
  return error instanceof Error && error.message === 'Game session not found.' ? 'expired' : 'failed';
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

interface DialogState {
  kind: 'options' | 'exit' | 'result';
  title: string;
  message: string;
  score?: number;
  result?: SessionResult;
}

export function App() {
  const sceneHost = useRef<HTMLDivElement>(null);
  const scene = useRef<ArcadeScene | null>(null);
  const sound = useRef<SoundEffects | null>(null);
  const sessionId = useRef<string | null>(null);
  const currentScore = useRef(0);
  const scoreQueue = useRef<Promise<void>>(Promise.resolve());
  const [screen, setScreen] = useState<GameScreen>('loading');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileAge, setProfileAge] = useState('');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const [bossHealth, setBossHealth] = useState({ current: 0, maximum: 0 });
  const [ballReady, setBallReady] = useState(false);
  const [soundSettings, setSoundSettings] = useState<SoundSettings>(loadSoundSettings);
  const [difficulty, setDifficulty] = useState<Difficulty>(loadDifficulty);
  const [scores, setScores] = useState<HighScore[]>([]);
  const [scoresUnavailable, setScoresUnavailable] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [toast, setToast] = useState('');
  const [unlockedAchievements, setUnlockedAchievements] = useState<string[]>(loadAchievements);
  const unlockedAchievementsRef = useRef(unlockedAchievements);

  const notify = useCallback((message: string) => setToast(message), []);
  const playSound = useCallback((name: SoundEffectName) => sound.current?.play(name), []);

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
    const summary = result === 'won' ? 'Every brick is down. ' : '';
    const savingDialog: DialogState = {
      kind: 'result',
      result,
      score: currentScore.current,
      title: result === 'won' ? 'Beautiful smash!' : 'Good run!',
      message: `${summary}Saving your score…`,
    };
    setScreen('over');
    setDialog(savingDialog);
    const messages: Record<SaveOutcome, string> = {
      saved: 'Your score has been saved to the arcade board.',
      expired: 'This game session expired, so your score could not be saved.',
      failed: 'Your score could not be saved. Check that the game server is running.',
    };
    const message = summary + messages[await closeSession(result)];
    // Leave the dialog alone if the player has already moved on.
    setDialog(current => current === savingDialog ? { ...savingDialog, message } : current);
  }, [closeSession, unlockAchievement]);

  useEffect(() => {
    const loadingTimer = window.setTimeout(() => {
      try {
        const savedProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
        if (savedProfile) {
          const parsed: unknown = JSON.parse(savedProfile);
          if (isPlayerProfile(parsed)) {
            setProfile(parsed);
            setProfileName(parsed.name);
            setProfileAge(String(parsed.age));
            setScreen('menu');
            return;
          }
        }
      } catch {
        // Continue with an in-memory profile when browser storage is unavailable.
      }
      setScreen('profile');
    }, 1500);
    return () => window.clearTimeout(loadingTimer);
  }, []);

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

  const inGame = screen === 'playing' || screen === 'paused';
  useEffect(() => {
    if (!inGame) return;
    // A paused game sends no score updates, so check in to keep its session alive.
    const timer = window.setInterval(() => {
      const id = sessionId.current;
      if (id) void updateSessionScore(id, currentScore.current).catch(() => undefined);
    }, SESSION_CHECK_IN_MS);
    return () => window.clearInterval(timer);
  }, [inGame]);

  const startGame = useCallback(async () => {
    if (screen === 'playing' || screen === 'starting' || screen === 'paused') return;
    if (!profile) {
      setScreen('profile');
      return;
    }
    setDialog(null);
    setScreen('starting');
    try {
      sound.current ??= new SoundEffects(soundSettings);
      void sound.current.unlock().catch(() => undefined);
      if (!scene.current && sceneHost.current) {
        const { ArcadeScene: Scene } = await import('./game/ArcadeScene');
        scene.current = new Scene(sceneHost.current, {
          onScoreChange,
          onLivesChange: setLives,
          onLevelChange: nextLevel => {
            setLevel(nextLevel);
            if (nextLevel >= 3) unlockAchievement('level-three');
          },
          onPowerUp: notify,
          onPowerUpCollected: () => unlockAchievement('power-hunter'),
          onBallReady: setBallReady,
          onSound: playSound,
          onBossHealthChange: (current, maximum) => setBossHealth({ current, maximum }),
          onGameOver: result => { void onGameOver(result); },
        });
      }
      const session = await createSession(profile.name);
      sessionId.current = session.id;
      scoreQueue.current = Promise.resolve();
      currentScore.current = 0;
      setScore(0);
      setLives(difficulty === 'casual' ? 4 : difficulty === 'expert' ? 2 : 3);
      setLevel(1);
      setBallReady(false);
      scene.current?.start(difficulty);
      setScreen('playing');
    } catch (error) {
      setScreen('menu');
      notify(`Could not start a game. Start the local server first. ${error instanceof Error ? error.message : ''}`);
    }
  }, [difficulty, notify, onGameOver, onScoreChange, playSound, profile, screen, soundSettings, unlockAchievement]);

  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = profileName.trim().slice(0, 20);
    const age = Number(profileAge);
    if (!name) {
      notify('Enter a player name to continue.');
      return;
    }
    if (!Number.isInteger(age) || age < 1 || age > 120) {
      notify('Enter an age from 1 to 120.');
      return;
    }

    const nextProfile: PlayerProfile = { name, age };
    setProfile(nextProfile);
    setProfileName(name);
    setProfileAge(String(age));
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
    } catch {
      notify('Profile saved for this visit. Browser storage is unavailable.');
    }
    setDialog(null);
    setScreen('menu');
  };

  const editProfile = () => {
    if (profile) {
      setProfileName(profile.name);
      setProfileAge(String(profile.age));
    }
    setDialog(null);
    setScreen('profile');
  };

  const quitToMenu = useCallback(async () => {
    if (screen === 'playing' || screen === 'paused') {
      scene.current?.hide();
      setBallReady(false);
      setScreen('menu');
      const messages: Record<SaveOutcome, string> = {
        saved: 'Session saved.',
        expired: 'This game session expired, so your score could not be saved.',
        failed: 'Could not save this session. Check that the game server is running.',
      };
      notify(messages[await closeSession('abandoned')]);
      return;
    }
    if (screen === 'over') {
      scene.current?.hide();
      setBallReady(false);
      setDialog(null);
      setScreen('menu');
    }
  }, [closeSession, notify, screen]);

  const pauseGame = useCallback(() => {
    if (screen !== 'playing') return;
    scene.current?.pause();
    setScreen('paused');
  }, [screen]);

  const resumeGame = useCallback(() => {
    if (screen !== 'paused') return;
    scene.current?.resume();
    setScreen('playing');
  }, [screen]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dialog && dialog.kind !== 'result') {
        setDialog(null);
      } else if (screen === 'playing') {
        pauseGame();
      } else if (screen === 'paused') {
        resumeGame();
      } else if (screen === 'over') {
        void quitToMenu();
      } else if (screen === 'menu') {
        setDialog({
          kind: 'exit',
          title: 'Exit the game?',
          message: 'Browsers do not let a page close a tab it did not open. You can close this tab to leave.',
        });
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [dialog, pauseGame, quitToMenu, resumeGame, screen]);

  const requestExit = () => setDialog({
    kind: 'exit',
    title: 'Exit the game?',
    message: 'Browsers do not let a page close a tab it did not open. You can close this tab to leave.',
  });

  const closeTab = () => {
    window.close();
    setDialog(null);
    notify('If the tab stayed open, close it from your browser.');
  };

  return (
    <div className={`app-shell ${screen === 'menu' ? 'home-background' : ''}`}>
      <div className="scene-layer" ref={sceneHost} aria-hidden="true" />
      <div className="ambient-glow" aria-hidden="true" />

      {screen === 'loading' && (
        <div className="loading-screen" role="status" aria-live="polite">
          <div className="loading-card">
            <div className="brand-mark loading-mark">B</div>
            <p className="eyebrow-text">GETTING THINGS READY</p>
            <h1>Ball <span>&amp;</span> Brick</h1>
            <div className="loading-track"><span /></div>
          </div>
        </div>
      )}

      <header className={`brand ${screen === 'playing' || screen === 'starting' || screen === 'paused' ? 'brand-hidden' : ''}`}>
        <div className="brand-mark">B</div>
        <div className="brand-copy">
          <p>SMASH YOUR WAY THROUGH</p>
          <h1>BALL <span>&amp; BRICK</span></h1>
        </div>
      </header>

      {screen === 'profile' && (
        <main className="profile-card">
          <div className="profile-mark" aria-hidden="true">✦</div>
          <p className="eyebrow-text">PLAYER PROFILE</p>
          <h2>{profile ? 'Update your details' : 'Welcome to the arcade'}</h2>
          <p className="profile-description">Choose the name that will appear beside your top score.</p>
          <form className="profile-form" onSubmit={saveProfile}>
            <label htmlFor="player-name">Player name</label>
            <input
              id="player-name"
              name="playerName"
              type="text"
              value={profileName}
              onChange={event => setProfileName(event.target.value)}
              maxLength={20}
              autoComplete="nickname"
              placeholder="What should we call you?"
              required
              autoFocus
            />
            <label htmlFor="player-age">Age</label>
            <input
              id="player-age"
              name="playerAge"
              type="number"
              value={profileAge}
              onChange={event => setProfileAge(event.target.value)}
              min={1}
              max={120}
              inputMode="numeric"
              placeholder="Your age"
              required
            />
            <button className="menu-button play-button profile-submit" type="submit">
              <span>Continue to game</span><span className="button-arrow">↗</span>
            </button>
          </form>
          <p className="profile-note">We’ll remember this on this device so you won’t need to enter it again.</p>
        </main>
      )}

      {screen === 'menu' && (
        <main className="menu-card">
          <div className="eyebrow"><span className="status-dot" /> WELCOME BACK, {profile?.name.toUpperCase()}</div>
          <h2 className="menu-title">Ready to<br /><span>make a smash?</span></h2>
          <p className="menu-description">Move your paddle, keep the ball in play, and clear every brick.</p>
          <p className="difficulty-summary">CURRENT MODE <strong>{difficulty}</strong> <button onClick={() => setDialog({ kind: 'options', title: 'Options', message: '' })}>Change</button></p>

          <div className="menu-actions">
            <button className="menu-button play-button" onClick={() => void startGame()}>
              <span className="button-icon">▶</span><span>Play game</span><span className="button-arrow">↗</span>
            </button>
            <button className="menu-button secondary-button" onClick={() => {
              setShowHowToPlay(false);
              setDialog({ kind: 'options', title: 'Options', message: '' });
            }}>
              <span className="button-icon">⚙</span><span>Options</span>
            </button>
            <button className="menu-button secondary-button exit-button" onClick={requestExit}>
              <span className="button-icon">⏻</span><span>Exit game</span>
            </button>
          </div>

          <div className="menu-footer"><span>✦</span> Open Options for controls and top scores</div>
        </main>
      )}

      {(screen === 'playing' || screen === 'starting' || screen === 'paused') && (
        <section className="game-hud" aria-label="Game status">
          <div className="hud-stat"><span className="hud-label">LEVEL</span><strong>{level} / 5</strong></div>
          <div className="hud-stat"><span className="hud-label">SCORE</span><strong>{String(score).padStart(5, '0')}</strong></div>
          <div className="hud-stat lives-stat"><span className="hud-label">LIVES</span><strong>{'♥ '.repeat(lives).trim()}{lives < 5 ? ` ${'♡ '.repeat(5 - lives).trim()}` : ''}</strong></div>
          {screen === 'playing' && <button className="hud-pause" aria-label="Pause game" onClick={pauseGame}>Ⅱ <span>Pause</span></button>}
          <button className="hud-exit" aria-label="Quit to menu" onClick={() => void quitToMenu()}>← <span>Quit to menu</span></button>
        </section>
      )}

      {bossHealth.maximum > 0 && (screen === 'playing' || screen === 'starting' || screen === 'paused') && (
        <div className="boss-health" role="status" aria-label={`Boss health ${bossHealth.current} of ${bossHealth.maximum}`}>
          <div><span>BRICK BOSS</span><strong>{bossHealth.current} / {bossHealth.maximum}</strong></div>
          <div className="boss-health-track"><span style={{ width: `${Math.max(0, bossHealth.current / bossHealth.maximum) * 100}%` }} /></div>
        </div>
      )}

      {screen === 'playing' && ballReady && (
        <div className="launch-hint" role="status">PRESS ANY KEY OR TAP TO LAUNCH</div>
      )}
      {screen === 'playing' && (
        <div className="game-shortcut-hint" aria-hidden="true">ESC <span>TO PAUSE</span></div>
      )}
      {screen === 'playing' && (
        <div className="touch-controls" data-game-control role="group" aria-label="Touch paddle controls">
          <span className="touch-controls-hint">HOLD TO MOVE</span>
          {([-1, 1] as const).map(direction => (
            <button
              className="touch-control-button"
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
            >{direction < 0 ? '‹' : '›'}</button>
          ))}
        </div>
      )}

      {screen === 'paused' && !dialog && (
        <div className="pause-backdrop">
          <section className="dialog-card pause-card" role="dialog" aria-modal="true" aria-labelledby="pause-title">
            <p className="dialog-kicker">TAKE YOUR TIME</p>
            <h2 id="pause-title">Game paused</h2>
            <p className="dialog-message">You’re on level {level}. Press Esc or select Resume to continue.</p>
            <div className="pause-actions">
              <button className="dialog-button dialog-primary" onClick={resumeGame}>Resume game</button>
              <button className="dialog-button" onClick={() => {
                setShowHowToPlay(false);
                setDialog({ kind: 'options', title: 'Options', message: '' });
              }}>Sound &amp; options</button>
              <button className="dialog-button" onClick={() => void quitToMenu()}>Quit to menu</button>
            </div>
          </section>
        </div>
      )}

      {dialog && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={event => {
          // The result dialog holds the only buttons on the game-over screen.
          if (event.target === event.currentTarget && dialog.kind !== 'result') setDialog(null);
        }}>
          <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
            <p className="dialog-kicker">{dialog.kind === 'options' ? 'GAME SETTINGS' : dialog.kind === 'exit' ? 'SEE YOU NEXT TIME' : dialog.result === 'won' ? 'WALL CLEARED' : 'GAME OVER'}</p>
            <h2 id="dialog-title">{dialog.title}</h2>
            {dialog.kind !== 'options' && <p className="dialog-message">{dialog.message}</p>}
            {dialog.score !== undefined && <div className="dialog-score">{dialog.score.toLocaleString()} points</div>}
            {dialog.kind === 'options' && (
              <div className="options-body">
                <section className="sound-settings" aria-label="Sound settings">
                  <div className="sound-setting-heading">
                    <label htmlFor="sound-volume">Sound effects</label>
                    <span>{soundSettings.muted ? 'Muted' : `${Math.round(soundSettings.volume * 100)}%`}</span>
                  </div>
                  <input
                    id="sound-volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={soundSettings.volume}
                    aria-label="Sound effect volume"
                    onChange={event => setSoundSettings(settings => ({ ...settings, volume: Number(event.target.value) }))}
                  />
                  <button
                    className="mute-button"
                    aria-pressed={soundSettings.muted}
                    onClick={() => setSoundSettings(settings => ({ ...settings, muted: !settings.muted }))}
                  >
                    {soundSettings.muted ? 'Unmute sounds' : 'Mute sounds'}
                  </button>
                </section>
                <fieldset className="difficulty-settings">
                  <legend>Difficulty <small>Applies to your next run</small></legend>
                  <div className="difficulty-options">
                    {([
                      ['casual', 'Casual', '4 lives · wider paddle'],
                      ['standard', 'Standard', '3 lives · balanced'],
                      ['expert', 'Expert', '2 lives · armored bricks'],
                    ] as const).map(([value, title, description]) => (
                      <label className={difficulty === value ? 'difficulty-choice selected' : 'difficulty-choice'} key={value}>
                        <input type="radio" name="difficulty" value={value} checked={difficulty === value} onChange={() => setDifficulty(value)} />
                        <span><strong>{title}</strong><small>{description}</small></span>
                      </label>
                    ))}
                  </div>
                  <p className="difficulty-note">Expert mode also speeds up the ball and strengthens the final boss.</p>
                </fieldset>
                <button className="option-toggle" aria-expanded={showHowToPlay} onClick={() => setShowHowToPlay(value => !value)}>
                  <span><span className="option-icon">⌨</span> How to play</span>
                  <span className={`option-chevron ${showHowToPlay ? 'expanded' : ''}`}>⌄</span>
                </button>
                {showHowToPlay && <p className="option-help">Press any key or tap to launch after a life is ready. Move the paddle with your mouse, drag on touchscreens, use the on-screen arrows, or press the left and right arrow keys. Press Escape or the pause button to pause or resume. Clear five increasingly tough walls and catch falling gems for power-ups.</p>}
                <section className="achievements-panel" aria-label="Achievements">
                  <div className="leaderboard-heading"><span>ACHIEVEMENTS</span><span>{unlockedAchievements.length} / {ACHIEVEMENTS.length} UNLOCKED</span></div>
                  <ul className="achievement-list">
                    {ACHIEVEMENTS.map(achievement => {
                      const unlocked = unlockedAchievements.includes(achievement.id);
                      return <li className={unlocked ? 'achievement-unlocked' : ''} key={achievement.id}>
                        <span className="achievement-check" aria-hidden="true">{unlocked ? '✓' : '·'}</span>
                        <span><strong>{achievement.title}</strong><small>{achievement.description}</small></span>
                        <span className="achievement-state">{unlocked ? 'DONE' : 'LOCKED'}</span>
                      </li>;
                    })}
                  </ul>
                </section>
                <section className="leaderboard options-leaderboard" aria-label="Top scores">
                  <div className="leaderboard-heading"><span>TOP SCORE</span><span>SERVER BOARD</span></div>
                  <ol>
                    {scores.length > 0 ? scores.map((entry, index) => (
                      <li key={`${entry.playedAt}-${index}`}>
                        <span>{String(index + 1).padStart(2, '0')} &nbsp; {entry.name}</span>
                        <strong>{entry.score.toLocaleString()}</strong>
                      </li>
                    )) : (
                      <li className="leaderboard-empty">
                        <span>{scoresUnavailable ? 'Start the local server to load scores.' : 'No scores yet. Set the first record!'}</span>
                      </li>
                    )}
                  </ol>
                  <p className="leaderboard-note">Shared with players using this game server.</p>
                </section>
                {screen === 'menu' && <button className="change-profile-button" onClick={editProfile}>Change player details</button>}
              </div>
            )}
            <div className="dialog-actions">
              {dialog.kind === 'options' ? (
                <button className="dialog-button dialog-primary" onClick={() => setDialog(null)}>Done</button>
              ) : dialog.kind === 'result' ? <>
                <button className="dialog-button dialog-primary" onClick={() => void startGame()}>Play again</button>
                <button className="dialog-button" onClick={() => void quitToMenu()}>Main menu</button>
              </> : dialog.kind === 'exit' ? <>
                <button className="dialog-button dialog-primary" onClick={() => setDialog(null)}>Stay here</button>
                <button className="dialog-button" onClick={closeTab}>Close tab</button>
              </> : (
                <button className="dialog-button dialog-primary" onClick={() => setDialog(null)}>Got it</button>
              )}
            </div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

