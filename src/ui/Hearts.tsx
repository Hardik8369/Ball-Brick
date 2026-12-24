import { Icon } from './Icon';

const HEART_SLOTS = 5;

export function Hearts({ lives, slots = HEART_SLOTS }: { lives: number; slots?: number }) {
  return (
    <span className="hearts" role="img" aria-label={`${lives} ${lives === 1 ? 'life' : 'lives'}`}>
      {Array.from({ length: slots }, (_, index) => (
        <Icon key={index} name="heart" className={index < lives ? 'heart-full' : 'heart-empty'} />
      ))}
    </span>
  );
}
