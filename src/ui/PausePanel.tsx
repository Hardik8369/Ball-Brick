import { Hearts } from './Hearts';
import { Icon } from './Icon';
import { Panel } from './Panel';

export type PauseQuestion = 'restart' | 'quit';

interface PausePanelProps {
  score: number;
  level: number;
  lives: number;
  /** The action waiting for the player to confirm it. */
  question: PauseQuestion | null;
  onAsk: (question: PauseQuestion | null) => void;
  onResume: () => void;
  onOptions: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

export function PausePanel({ score, level, lives, question, onAsk, onResume, onOptions, onRestart, onQuit }: PausePanelProps) {
  if (question) {
    const restarting = question === 'restart';
    return (
      <Panel key="question" title={restarting ? 'Restart?' : 'Quit?'} ribbon="sunny" className="panel-small">
        <p className="panel-text">
          This run ends here. Your score of <strong>{score.toLocaleString('en-US')}</strong> will be saved
          {restarting ? ', then a new game starts from level 1.' : ' before you go back to the menu.'}
        </p>
        <div className="panel-actions">
          <button className="toy-button toy-mint toy-large" onClick={() => onAsk(null)}><Icon name="play" />Keep playing</button>
          <button className="toy-button toy-coral" onClick={restarting ? onRestart : onQuit}>
            <Icon name={restarting ? 'restart' : 'home'} />{restarting ? 'Yes, restart' : 'Yes, quit'}
          </button>
        </div>
      </Panel>
    );
  }
  return (
    <Panel key="paused" title="Paused" className="panel-pause">
      <dl className="stats">
        <div><dt>Score</dt><dd className="stat-score">{score.toLocaleString('en-US')}</dd></div>
        <div><dt>Level</dt><dd>{level}<small>/5</small></dd></div>
        <div><dt>Lives</dt><dd><Hearts lives={lives} /></dd></div>
      </dl>
      <div className="panel-actions">
        <button className="toy-button toy-sunny toy-large" onClick={onResume}><Icon name="play" />Resume game</button>
        <button className="toy-button toy-mint" onClick={() => onAsk('restart')}><Icon name="restart" />Restart</button>
        <button className="toy-button toy-sky" onClick={onOptions}><Icon name="options" />Sound &amp; options</button>
        <button className="toy-button toy-coral" onClick={() => onAsk('quit')}><Icon name="home" />Quit to menu</button>
      </div>
    </Panel>
  );
}
