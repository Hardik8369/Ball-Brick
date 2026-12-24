import { useState, type CSSProperties } from 'react';
import type { Difficulty } from '../game/ArcadeScene';
import type { GraphicsQuality } from '../game/graphics';
import { DIFFICULTY_SETTINGS } from '../game/rules';
import type { SoundSettings } from '../game/SoundEffects';
import { Hearts } from './Hearts';
import { Icon, type IconName } from './Icon';
import { Panel } from './Panel';

const DIFFICULTIES = [
  { value: 'casual', title: 'Casual', description: 'Wider bat, calmer ball' },
  { value: 'standard', title: 'Standard', description: 'A fair challenge' },
  { value: 'expert', title: 'Expert', description: 'Fast ball, armoured bricks' },
] as const;

const GRAPHICS = [
  { value: 'low', title: 'Low', description: 'Fastest. No shadows or glow.' },
  { value: 'medium', title: 'Medium', description: 'Soft shadows and a gentle glow.' },
  { value: 'high', title: 'High', description: 'Sharpest, with extra glow. For fast computers.' },
] as const;

function Toggle({ icon, label, checked, onChange }: { icon: IconName; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button className="option-row toggle" role="switch" aria-checked={checked} data-own-sound onClick={() => onChange(!checked)}>
      <Icon name={icon} />
      <span className="option-label">{label}</span>
      <span className="toggle-track" aria-hidden="true"><i>{checked ? 'On' : 'Off'}</i><b /></span>
    </button>
  );
}

interface OptionsPanelProps {
  sound: SoundSettings;
  screenShake: boolean;
  graphics: GraphicsQuality;
  difficulty: Difficulty;
  /** During a game, a new difficulty waits for the next one. */
  duringGame: boolean;
  onSoundChange: (settings: SoundSettings) => void;
  onScreenShakeChange: (enabled: boolean) => void;
  onGraphicsChange: (quality: GraphicsQuality) => void;
  onDifficultyChange: (difficulty: Difficulty) => void;
  onEditProfile: () => void;
  onClose: () => void;
}

export function OptionsPanel(props: OptionsPanelProps) {
  const { sound, screenShake, graphics, difficulty, duringGame, onSoundChange, onScreenShakeChange, onGraphicsChange, onDifficultyChange, onEditProfile, onClose } = props;
  const [showHelp, setShowHelp] = useState(false);
  const volume = sound.muted ? 0 : sound.volume;
  return (
    <Panel
      title="Options"
      ribbon="mint"
      className="panel-options"
      onBack={onClose}
      onDismiss={onClose}
      footer={<button className="toy-button toy-sunny" onClick={onClose}><Icon name="check" />Done</button>}
    >
      <Toggle icon="sound" label="Sound effects" checked={!sound.muted} onChange={on => onSoundChange({ ...sound, muted: !on })} />
      <label className="option-row option-volume">
        <span className="option-label">Volume</span>
        <output>{Math.round(volume * 100)}%</output>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={volume}
          aria-label="Sound effect volume"
          style={{ '--fill': `${volume * 100}%` } as CSSProperties}
          onChange={event => {
            // Moving the slider also turns the sound back on.
            onSoundChange({ volume: Number(event.target.value), muted: false });
          }}
        />
      </label>
      <Toggle icon="shake" label="Screen shake" checked={screenShake} onChange={onScreenShakeChange} />

      <fieldset className="graphics" aria-describedby="graphics-note">
        <legend>Graphics</legend>
        <div className="graphics-choices">
          {GRAPHICS.map(({ value, title }) => (
            <label key={value}>
              <input type="radio" name="graphics" value={value} checked={graphics === value} onChange={() => onGraphicsChange(value)} />
              <span>{title}</span>
            </label>
          ))}
        </div>
        <p className="option-note" id="graphics-note">{GRAPHICS.find(({ value }) => value === graphics)?.description}</p>
      </fieldset>

      <fieldset className="difficulty">
        <legend>Difficulty</legend>
        <div className="difficulty-cards">
          {DIFFICULTIES.map(({ value, title, description }) => (
            <label className={`difficulty-card difficulty-${value}`} key={value}>
              <input type="radio" name="difficulty" value={value} checked={difficulty === value} onChange={() => onDifficultyChange(value)} />
              <strong>{title}</strong>
              <Hearts lives={DIFFICULTY_SETTINGS[value].lives} slots={DIFFICULTY_SETTINGS[value].lives} />
              <small>{description}</small>
              <span className="difficulty-check" aria-hidden="true"><Icon name="check" /></span>
            </label>
          ))}
        </div>
        {duringGame && <p className="option-note">A new difficulty starts with your next game.</p>}
      </fieldset>

      <button className="option-row" aria-expanded={showHelp} onClick={() => setShowHelp(shown => !shown)}>
        <Icon name="help" /><span className="option-label">How to play</span><Icon name="right" className={showHelp ? 'turned' : ''} />
      </button>
      {showHelp && (
        <ul className="help">
          <li>Tap, click or press any key to launch the ball.</li>
          <li>Move the bat with your mouse or finger, the arrow buttons, or the left and right keys.</li>
          <li>Catch falling symbols for power-ups.</li>
          <li>Clear all five levels, then beat the Brick Boss.</li>
        </ul>
      )}
      {!duringGame && (
        <button className="option-row" onClick={onEditProfile}>
          <Icon name="edit" /><span className="option-label">Change player details</span><Icon name="right" />
        </button>
      )}
    </Panel>
  );
}
