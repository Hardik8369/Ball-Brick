/** A repeatable random source for looks only. Separate from Math.random, so it never influences the game itself. */
export function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}
