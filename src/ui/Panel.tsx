import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface PanelProps {
  title: string;
  ribbon?: 'coral' | 'sunny' | 'mint' | 'grape';
  className?: string;
  /** Shows a Back button in the corner. */
  onBack?: () => void;
  /** Called when the player presses outside the panel. */
  onDismiss?: () => void;
  /** Buttons that stay in view while the rest of the panel scrolls. */
  footer?: ReactNode;
  children?: ReactNode;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [href]';

/** The pop-up panel every dialog uses. It keeps keyboard focus inside while open and gives it back afterwards. */
export function Panel({ title, ribbon = 'coral', className = '', onBack, onDismiss, footer, children }: PanelProps) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const previous = document.activeElement;
    // The panel itself takes focus, so a key held down during the game cannot press a button by accident.
    if (!panel.current?.contains(previous)) panel.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);

  const keepFocusInside = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement === edge || (event.shiftKey && document.activeElement === panel.current)) {
      event.preventDefault();
      (event.shiftKey ? items.at(-1) : items[0])?.focus();
    }
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) onDismiss?.();
    }}>
      <section className={`panel ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={panel} onKeyDown={keepFocusInside}>
        <h2 className={`ribbon ribbon-${ribbon}`} id={titleId}><span>{title}</span></h2>
        {onBack && <button className="toy-button toy-coral toy-square panel-back" aria-label="Back" onClick={onBack}><Icon name="back" /></button>}
        <div className="panel-body">{children}</div>
        {footer && <div className="panel-footer">{footer}</div>}
      </section>
    </div>
  );
}
