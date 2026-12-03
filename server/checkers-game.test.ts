import { describe, expect, it } from "vite-plus/test";
import { DraughtsPlayer, DraughtsStatus } from "rapid-draughts";
import { EnglishDraughts } from "rapid-draughts/english";
import { applyCommand, newGame, snapshot } from "./checkers-game";
import { checkersClientSchema, type SavedGame } from "../shared/checkers";

// Ask the engine for its own bit-square mapping; no duplicate board rules.
const bits = new Map<number, number>();
for (let index = 0; index < 32; index++) {
  const bit = 2 ** index;
  const square = EnglishDraughts.setup({ board: { dark: bit, light: 0, king: 0 } }).board.find(
    (square) => square.piece,
  );
  if (square?.dark) bits.set(square.position, bit);
}
function position(dark: number[], light: number[], kings: number[] = []): SavedGame {
  const mask = (squares: number[]) => squares.reduce((acc, square) => acc | bits.get(square)!, 0);
  return {
    ...newGame(),
    engine: {
      board: { dark: mask(dark), light: mask(light), king: mask(kings) },
      player: DraughtsPlayer.DARK,
      stats: { sinceCapture: 0, sinceNonKingAdvance: 0 },
    },
  };
}
const moveCommand = (saved: SavedGame, move = snapshot(saved).moves[0]) => ({
  type: "checkers.move" as const,
  gameId: saved.id,
  revision: saved.revision,
  move,
});

describe("persistent English checkers", () => {
  it("validates the actor and rejects replayed/out-of-date moves", () => {
    const game = newGame();
    const command = moveCommand(game);
    expect(() => applyCommand(game, DraughtsPlayer.LIGHT, command)).toThrow("tour");
    const played = applyCommand(game, DraughtsPlayer.DARK, command);
    expect(played.revision).toBe(1);
    expect(played.history).toHaveLength(1);
    expect(() => applyCommand(played, DraughtsPlayer.DARK, command)).toThrow("avancé");
  });
  it("resumes the identical board, turn and full history after JSON persistence", () => {
    let game = newGame();
    for (let i = 0; i < 8; i++) game = applyCommand(game, snapshot(game).player, moveCommand(game));
    expect(snapshot(JSON.parse(JSON.stringify(game)))).toEqual(snapshot(game));
  });
  it("forces captures, requires the whole multi-jump, and permits a shorter capture choice", () => {
    const game = position([9], [13, 14, 21]);
    const moves = snapshot(game).moves;
    expect(moves.every((move) => move.captures.length > 0)).toBe(true);
    expect(moves.map((move) => move.captures.length).sort((a, b) => a - b)).toEqual([1, 2]);
    const long = moves.find((move) => move.captures.length === 2)!;
    expect(() =>
      applyCommand(
        game,
        DraughtsPlayer.DARK,
        moveCommand(game, { ...long, captures: long.captures.slice(0, 1) }),
      ),
    ).toThrow();
    expect(
      applyCommand(
        game,
        DraughtsPlayer.DARK,
        moveCommand(
          game,
          moves.find((move) => move.captures.length === 1)!,
        ),
      ).revision,
    ).toBe(1);
  });
  it("ends the turn when a capture crowns a man instead of immediately jumping backwards", () => {
    const game = position([21], [25, 26]);
    const moves = snapshot(game).moves;
    expect(moves).toEqual([{ origin: 21, destination: 30, captures: [25] }]);
    const played = snapshot(applyCommand(game, DraughtsPlayer.DARK, moveCommand(game, moves[0])));
    expect(played.player).toBe(DraughtsPlayer.LIGHT);
    expect(played.board.find((square) => square.dark && square.position === 30)?.piece?.king).toBe(
      true,
    );
  });
  it("lets kings move only one diagonal square and men never move backwards", () => {
    expect(
      snapshot(position([13], [31], [13]))
        .moves.map((move) => move.destination)
        .sort((a, b) => a - b),
    ).toEqual([8, 9, 16, 17]);
    expect(
      snapshot(position([13], [31]))
        .moves.map((move) => move.destination)
        .sort((a, b) => a - b),
    ).toEqual([16, 17]);
  });
  it("detects a finished game and requires both players for a new round", () => {
    const live = newGame();
    expect(() =>
      applyCommand(live, DraughtsPlayer.DARK, {
        type: "checkers.rematch",
        gameId: live.id,
        revision: 0,
      }),
    ).toThrow("Terminez");
    const finished = position([28], []);
    expect(snapshot(finished).status).not.toBe(DraughtsStatus.PLAYING);
    const first = applyCommand(finished, DraughtsPlayer.DARK, {
      type: "checkers.rematch",
      gameId: finished.id,
      revision: 0,
    });
    expect(first.id).toBe(finished.id);
    const next = applyCommand(first, DraughtsPlayer.LIGHT, {
      type: "checkers.rematch",
      gameId: first.id,
      revision: first.revision,
    });
    expect(next.id).not.toBe(first.id);
    expect(next.round).toBe(2);
    expect(next.history).toEqual([]);
  });
  it("rejects malformed commands before the room handler", () => {
    const game = newGame();
    expect(
      checkersClientSchema.safeParse({
        ...moveCommand(game),
        move: { origin: 33, destination: 0, captures: [] },
      }).success,
    ).toBe(false);
  });
});
