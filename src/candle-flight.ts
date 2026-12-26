export const WIDTH = 960;
export const HEIGHT = 560;
export const HALO_Y = 356;
export const HALO_RADIUS = 38;
export const GOAL = 27;
export const LOSS = 38;

const SPEED = 490;
const INTERVAL = 0.5;
const LANES = 6;
const EDGE = 95;

export type Candle = {
  from: number;
  target: number;
  age: number;
  duration: number;
  caught?: boolean;
};

export function createFlight() {
  return {
    playerX: WIDTH / 2,
    candles: [] as Candle[],
    collected: 0,
    missed: 0,
    streak: 0,
    best: 0,
    lastLane: -1,
    spawnIn: 0.2,
  };
}

type Flight = ReturnType<typeof createFlight>;

function spawn(game: Flight, random: () => number) {
  // Skip the previous lane so waiting in place never earns two catches in a row.
  const previous = game.lastLane;
  let lane = Math.floor(random() * (previous < 0 ? LANES : LANES - 1));
  if (previous >= 0 && lane >= previous) lane++;
  game.lastLane = lane;
  const target = EDGE + (lane * (WIDTH - 2 * EDGE)) / (LANES - 1) + (random() - 0.5) * 36;
  const direction = lane === 0 ? 1 : lane === LANES - 1 ? -1 : random() < 0.5 ? -1 : 1;
  game.candles.push({
    from: target + direction * (65 + random() * 105),
    target,
    age: -game.spawnIn,
    duration: 0.9 + random() * 0.25,
  });
}

// The base of the candle meets the halo at t = 1. Use the same curve for the guide.
export function candlePosition(candle: Candle, t: number) {
  const drift = Math.max(0, 1 - t);
  return {
    x: candle.target + (candle.from - candle.target) * drift * drift,
    y: -20 + HALO_Y * t * (0.65 + 0.35 * t),
  };
}

// Advance to each crossing before using the remaining movement for this frame.
export function advanceFlight(game: Flight, dt: number, aim: number, random = Math.random) {
  const destination = Math.max(70, Math.min(WIDTH - 70, aim));
  function move(seconds: number) {
    const distance = SPEED * seconds;
    game.playerX += Math.max(-distance, Math.min(distance, destination - game.playerX));
  }

  let moved = 0;
  // Flight times vary by less than one interval, so crossings stay in spawn order.
  for (const candle of game.candles) {
    const until = candle.duration - candle.age;
    candle.age += dt;
    if (until <= 0 || candle.age < candle.duration) continue;
    move(until - moved);
    moved = until;
    candle.caught = Math.abs(candle.target - game.playerX) <= HALO_RADIUS;
    if (candle.caught) {
      game.collected++;
      game.streak++;
      game.best = Math.max(game.best, game.streak);
      if (game.collected === GOAL) return "won";
    } else {
      game.missed++;
      game.streak = 0;
      if (game.missed === LOSS) return "lost";
    }
  }
  move(dt - moved);
  game.candles = game.candles.filter((candle) => candle.age < candle.duration + 0.3);
  game.spawnIn -= dt;
  if (game.spawnIn <= 0) {
    spawn(game, random);
    game.spawnIn += INTERVAL;
  }
  return "playing";
}
