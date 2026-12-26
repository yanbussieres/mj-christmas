import { describe, expect, it } from "vite-plus/test";
import { advanceFlight, candlePosition, createFlight, HALO_Y } from "../src/candle-flight";

const incoming = (target: number) => ({ from: 420, target, age: 0.96, duration: 1 });

describe("birthday candle flight", () => {
  it("shows the actual catch point and checks it only once, even across a slow frame", () => {
    const game = createFlight();
    game.candles.push(incoming(540));
    expect(candlePosition(game.candles[0], 1)).toEqual({ x: 540, y: HALO_Y - 20 });
    advanceFlight(game, 0.08, 540);
    // MJ finishes within the halo radius but arrived too late.
    expect(game.playerX).toBeCloseTo(519.2);
    advanceFlight(game, 0.08, 540);
    expect(game).toMatchObject({ missed: 1, collected: 0, playerX: 540 });
  });

  it.each([15, 30, 60, 120])("keeps movement and spawn cadence stable at %i fps", (fps) => {
    const game = createFlight();
    for (let frame = 0; frame < fps; frame++) advanceFlight(game, 1 / fps, 960, () => 0);
    expect(game.playerX).toBe(890);
    expect(game.candles).toHaveLength(2);
    const [first, second] = game.candles;
    expect(first.age).toBeCloseTo(0.8);
    expect(second.age).toBeCloseTo(0.3);
    expect(second.target - first.target).toBeGreaterThan(100);
    expect(first.from).not.toBe(first.target);
  });

  it("resets the streak on a miss and finishes at exactly 27 catches or 38 misses", () => {
    const game = createFlight();
    game.collected = 24;
    game.missed = 36;
    function cross(target: number) {
      game.candles = [incoming(target)];
      return advanceFlight(game, 0.05, 480);
    }
    expect(cross(518)).toBe("playing");
    expect(cross(442)).toBe("playing");
    expect(cross(519)).toBe("playing");
    expect(game).toMatchObject({ streak: 0, best: 2, collected: 26, missed: 37 });
    const other = { ...game, candles: [incoming(441)] };
    expect(advanceFlight(other, 0.05, 480)).toBe("lost");
    expect(cross(480)).toBe("won");
  });

  it("lets a player win by following neighboring lanes while standing still loses", () => {
    for (const follow of [true, false]) {
      const game = createFlight();
      let phase = "playing";
      for (let i = 0; i < 40 * 60 && phase === "playing"; i++) {
        const next = game.candles.find((c) => c.caught === undefined);
        phase = advanceFlight(game, 1 / 60, follow && next ? next.target : 480, () => 0);
      }
      expect(phase).toBe(follow ? "won" : "lost");
    }
  });
});
