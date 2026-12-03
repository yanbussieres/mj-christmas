import { DraughtsPlayer, DraughtsStatus } from "rapid-draughts";
import { EnglishDraughts } from "rapid-draughts/english";
import type { CheckersCommand, CheckersSnapshot, SavedGame } from "../shared/checkers";

export function newGame(round = 1): SavedGame {
  const game = EnglishDraughts.setup(undefined, { moves: [], boards: [] });
  return {
    id: crypto.randomUUID(),
    round,
    revision: 0,
    engine: game.engine.serialize(),
    history: [],
    rematch: [],
    updatedAt: new Date().toISOString(),
  };
}
export function snapshot(saved: SavedGame): CheckersSnapshot {
  const game = EnglishDraughts.setup(saved.engine, { moves: [], boards: [] });
  const { engine: _, ...state } = saved;
  return {
    ...state,
    board: game.board,
    moves: game.status === DraughtsStatus.PLAYING ? game.moves : [],
    player: game.player,
    status: game.status,
  };
}
// Only application policy lives here. The WCDF engine owns every board rule.
export function applyCommand(
  saved: SavedGame,
  actor: DraughtsPlayer,
  event: Exclude<CheckersCommand, { type: "checkers.sync" }>,
): SavedGame {
  if (event.gameId !== saved.id || event.revision !== saved.revision)
    throw new Error("La partie a avancé. Le damier vient de se mettre à jour.");
  const game = EnglishDraughts.setup(saved.engine, { moves: [], boards: [] });
  if (event.type === "checkers.rematch") {
    if (game.status === DraughtsStatus.PLAYING)
      throw new Error("Terminez cette partie avant de prendre votre revanche.");
    if (saved.rematch.includes(actor)) return saved;
    const rematch = [...saved.rematch, actor];
    return rematch.length === 2
      ? newGame(saved.round + 1)
      : { ...saved, rematch, revision: saved.revision + 1, updatedAt: new Date().toISOString() };
  }
  if (game.status !== DraughtsStatus.PLAYING)
    throw new Error("La partie est terminée. Une revanche?");
  if (game.player !== actor) throw new Error("C’est au tour de l’autre joueur.");
  if (!game.isValidMove(event.move))
    throw new Error("Ce coup n’est pas permis. Choisis une destination indiquée.");
  // Select the canonical engine move, including the entire mandatory capture.
  const move = game.moves.find(
    (candidate) =>
      candidate.origin === event.move.origin &&
      candidate.destination === event.move.destination &&
      candidate.captures.length === event.move.captures.length &&
      candidate.captures.every((square) => event.move.captures.includes(square)),
  );
  if (!move) throw new Error("La rafle doit être jouée au complet.");
  game.move(move);
  const at = new Date().toISOString();
  return {
    ...saved,
    revision: saved.revision + 1,
    engine: game.engine.serialize(),
    history: [...saved.history, { move, player: actor, at }],
    updatedAt: at,
  };
}
