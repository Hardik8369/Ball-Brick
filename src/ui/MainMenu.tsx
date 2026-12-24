import type { Difficulty } from '../game/ArcadeScene';
import { Icon } from './Icon';
import { Logo } from './Logo';

interface MainMenuProps {
  playerName: string;
  difficulty: Difficulty;
  onPlay: () => void;
  onOptions: () => void;
  onExit: () => void;
}

export function MainMenu({ playerName, difficulty, onPlay, onOptions, onExit }: MainMenuProps) {
  return (
    <main className="menu">
      <h1 className="menu-logo"><Logo /></h1>
      <div className="menu-actions">
        <p className="menu-status">
          <span className="chip"><Icon name="player" /><span className="chip-text">{playerName}</span></span>
          <span className="chip"><Icon name="flame" /><span className="chip-text">{difficulty} mode</span></span>
        </p>
        <button className="toy-button toy-sunny menu-play" onClick={onPlay}>
          <Icon name="play" />Play game
        </button>
        <div className="menu-row">
          <button className="toy-button toy-mint" onClick={onOptions}><Icon name="options" />Options</button>
          <button className="toy-button toy-coral" onClick={onExit}><Icon name="exit" />Exit game</button>
        </div>
      </div>
    </main>
  );
}
