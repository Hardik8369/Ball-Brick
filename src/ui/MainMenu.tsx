import type { Difficulty } from '../game/ArcadeScene';
import { Icon } from './Icon';
import { Logo } from './Logo';

interface MainMenuProps {
  playerName: string;
  difficulty: Difficulty;
  /** Right after loading, the logo is already in place. */
  still: boolean;
  covered: boolean;
  onPlay: () => void;
  onOptions: () => void;
  onScores: () => void;
  onAwards: () => void;
  onExit: () => void;
}

export function MainMenu({ playerName, difficulty, still, covered, onPlay, onOptions, onScores, onAwards, onExit }: MainMenuProps) {
  return (
    <main className={`menu ${still ? 'menu-still' : ''}`} inert={covered}>
      <h1 className="menu-logo"><Logo /></h1>
      <div className="menu-actions">
        <p className="menu-status">
          <span className="chip"><Icon name="player" /><span className="chip-text">{playerName}</span></span>
          <span className="chip"><Icon name="flame" /><span className="chip-text">{difficulty} mode</span></span>
        </p>
        <button className="toy-button toy-sunny menu-play" onClick={onPlay}>
          <Icon name="play" />Play game
        </button>
        <div className="menu-tiles">
          <button className="toy-button toy-mint menu-tile" onClick={onOptions}><Icon name="options" />Options</button>
          <button className="toy-button toy-sky menu-tile" onClick={onScores}><Icon name="trophy" />Scores</button>
          <button className="toy-button toy-grape menu-tile" onClick={onAwards}><Icon name="medal" />Awards</button>
          <button className="toy-button toy-coral menu-tile" aria-label="Exit game" onClick={onExit}><Icon name="exit" />Exit</button>
        </div>
      </div>
    </main>
  );
}
