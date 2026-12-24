import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionStore } from '../sessionStore';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
let store: SessionStore;

beforeEach(() => {
  vi.useFakeTimers();
  store = new SessionStore();
});

afterEach(() => {
  store.close();
  vi.useRealTimers();
});

it('removes an abandoned session after a day without contact', () => {
  store.create('Gone');
  vi.advanceTimersByTime(23 * HOUR);
  expect(store.size).toBe(1);
  vi.advanceTimersByTime(2 * HOUR);
  expect(store.size).toBe(0);
});

it('keeps a game that runs or stays paused for days while the page checks in', () => {
  const { id } = store.create('Marathon');
  for (let elapsed = 0; elapsed < 72 * HOUR; elapsed += 5 * MINUTE) {
    vi.advanceTimersByTime(5 * MINUTE);
    expect(store.get(id)?.state).toBe('active');
  }
});

it('keeps a game whose computer slept overnight', () => {
  const { id } = store.create('Sleeper');
  vi.advanceTimersByTime(12 * HOUR);
  expect(store.get(id)?.state).toBe('active');
});

it('removes a finished session soon after it ends, without touching active ones', () => {
  const finished = store.create('Done');
  const active = store.create('Playing');
  vi.advanceTimersByTime(5 * MINUTE);
  finished.state = 'finished';
  expect(store.get(finished.id)).toBe(finished);
  vi.advanceTimersByTime(30 * MINUTE);
  expect(store.size).toBe(1);
  expect(store.get(finished.id)).toBeUndefined();
  expect(store.get(active.id)).toBe(active);
});
