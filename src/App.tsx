import { useCallback, useEffect, useRef, useState } from 'react';
import { createSession, finishSession, getHighScores, updateSessionScore } from './api';
import type { GameScreen, HighScore, SessionResult } from './types';
import type { ArcadeScene } from './game/ArcadeScene';

interface DialogState {
  kind: 'help' | 'exit' | 'result';
  title: string;
  message: string;
  score?: number;
  result?: SessionResult;
}

export function App() {
  const sceneHost = useRef<HTMLDivElement>(null);
  const scene = useRef<ArcadeScene | null>(null);
  const sessionId = useRef<string | null>(null);
  const currentScore = useRef(0);
  const scoreQueue = useRef<Promise<void>>(Promise.resolve());
  const [screen, setScreen] = useState<GameScreen>('loading');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [scores, setScores] = useState<HighScore[]>([]);
  const [scoresUnavailable, setScoresUnavailable] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toast, setToast] = useState('');

  const notify = useCallback((message: string) => setToast(message), []);

  const refreshScores = useCallback(async () => {
    try {
      const response = await getHighScores();
      setScores(response.scores.slice(0, 3));
      setScoresUnavailable(false);
    } catch {
      setScoresUnavailable(true);
    }
  }, []);

  const closeSession = useCallback(async (result: SessionResult) => {
    const id = sessionId.current;
    if (!id) return;
    try {
      await scoreQueue.current;
      await finishSession(id, currentScore.current, result);
    } catch (error) {
      notify(`Could not save this session: ${error instanceof Error ? error.message : 'Server error'}`);
    } finally {
      sessionId.current = null;
    }
    await refreshScores();
  }, [notify, refreshScores]);

  const onScoreChange = useCallback((nextScore: number) => {
    currentScore.current = nextScore;
    setScore(nextScore);
    const id = sessionId.current;
    if (!id) return;
    scoreQueue.current = scoreQueue.current
      .then(async () => { await updateSessionScore(id, nextScore); })
      .catch(() => { notify('Score sync failed. The game is still running.'); });
  }, [notify]);

  const onGameOver = useCallback(async (result: SessionResult) => {
    setScreen('over');
    await closeSession(result);
    setDialog({
      kind: 'result',
      result,
      score: currentScore.current,
      title: result === 'won' ? 'Beautiful smash!' : 'Good run!',
      message: result === 'won'
        ? 'Every brick is down. Your score has been saved to the arcade board.'
        : 'Your session score has been saved to the arcade board.',
    });
  }, [closeSession]);

  useEffect(() => {
    const loadingTimer = window.setTimeout(() => setScreen('menu'), 550);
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

  const startGame = useCallback(async () => {
    if (screen === 'playing' || screen === 'starting') return;
    setDialog(null);
    setScreen('starting');
    try {
      if (!scene.current && sceneHost.current) {
        const { ArcadeScene: Scene } = await import('./game/ArcadeScene');
        scene.current = new Scene(sceneHost.current, {
          onScoreChange,
          onLivesChange: setLives,
          onGameOver: result => { void onGameOver(result); },
        });
      }
      const session = await createSession('Player');
      sessionId.current = session.id;
      scoreQueue.current = Promise.resolve();
      currentScore.current = 0;
      setScore(0);
      setLives(3);
      scene.current?.start();
      setScreen('playing');
    } catch (error) {
      setScreen('menu');
      notify(`Could not start a game. Start the local server first. ${error instanceof Error ? error.message : ''}`);
    }
  }, [notify, onGameOver, onScoreChange, screen]);

  const quitToMenu = useCallback(async () => {
    if (screen === 'playing') {
      scene.current?.hide();
      setScreen('menu');
      await closeSession('abandoned');
      notify('Session saved. Back at the main menu.');
      return;
    }
    if (screen === 'over') {
      scene.current?.hide();
      setDialog(null);
      setScreen('menu');
    }
  }, [closeSession, notify, screen]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dialog) {
        setDialog(null);
      } else if (screen === 'playing' || screen === 'over') {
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
  }, [dialog, quitToMenu, screen]);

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
    <div className="app-shell">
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

      <header className={`brand ${screen === 'playing' || screen === 'starting' ? 'brand-hidden' : ''}`}>
        <div className="brand-mark">B</div>
        <div className="brand-copy">
          <p>SMASH YOUR WAY THROUGH</p>
          <h1>BALL <span>&amp; BRICK</span></h1>
        </div>
      </header>

      {screen === 'menu' && (
        <main className="menu-card">
          <div className="eyebrow"><span className="status-dot" /> ARCADE MODE</div>
          <h2 className="menu-title">Ready to<br /><span>make a smash?</span></h2>
          <p className="menu-description">Move your paddle, keep the ball in play, and clear every brick.</p>

          <div className="menu-actions">
            <button className="menu-button play-button" onClick={() => void startGame()}>
              <span className="button-icon">▶</span><span>Play game</span><span className="button-arrow">↗</span>
            </button>
            <button className="menu-button secondary-button" onClick={() => setDialog({
              kind: 'help',
              title: 'Keep it bouncing',
              message: 'Move your paddle with the mouse, touch, or the left and right arrow keys. Break every brick and try to beat the high score.',
            })}>
              <span className="button-icon">⚙</span><span>How to play</span>
            </button>
            <button className="menu-button secondary-button exit-button" onClick={requestExit}>
              <span className="button-icon">⏻</span><span>Exit game</span>
            </button>
          </div>

          <section className="leaderboard" aria-label="Top scores">
            <div className="leaderboard-heading"><span>TOP SCORES</span><span>LOCAL ARCADE</span></div>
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
          </section>
          <div className="menu-footer"><span>✦</span> Mouse or ← → to move <i /> Esc to exit</div>
        </main>
      )}

      {(screen === 'playing' || screen === 'starting') && (
        <section className="game-hud" aria-label="Game status">
          <div className="hud-stat"><span className="hud-label">SCORE</span><strong>{String(score).padStart(5, '0')}</strong></div>
          <div className="hud-stat lives-stat"><span className="hud-label">LIVES</span><strong>{'♥ '.repeat(lives).trim()}{lives < 3 ? ` ${'♡ '.repeat(3 - lives).trim()}` : ''}</strong></div>
          <button className="hud-exit" onClick={() => void quitToMenu()}>← <span>Quit to menu</span></button>
        </section>
      )}

      {dialog && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setDialog(null);
        }}>
          <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
            <p className="dialog-kicker">{dialog.kind === 'exit' ? 'SEE YOU NEXT TIME' : dialog.kind === 'help' ? 'HOW TO PLAY' : dialog.result === 'won' ? 'WALL CLEARED' : 'GAME OVER'}</p>
            <h2 id="dialog-title">{dialog.title}</h2>
            <p className="dialog-message">{dialog.message}</p>
            {dialog.score !== undefined && <div className="dialog-score">{dialog.score.toLocaleString()} points</div>}
            <div className="dialog-actions">
              {dialog.kind === 'result' ? <>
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
