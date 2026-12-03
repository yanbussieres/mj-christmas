import { z } from "zod";
import {
  DraughtsPlayer,
  DraughtsStatus,
  type DraughtsBoard1D,
  type DraughtsMove1D,
} from "rapid-draughts";
import type { EnglishDraughtsEngineData } from "rapid-draughts/english";

const square = z.number().int().min(0).max(31);
export const moveSchema = z
  .object({ origin: square, destination: square, captures: z.array(square).max(12) })
  .strict();
export const checkersClientSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("checkers.move"),
      gameId: z.string().uuid(),
      revision: z.number().int().nonnegative(),
      move: moveSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("checkers.rematch"),
      gameId: z.string().uuid(),
      revision: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ type: z.literal("checkers.sync") }).strict(),
]);
export type CheckersCommand = z.infer<typeof checkersClientSchema>;
export type SavedGame = {
  id: string;
  revision: number;
  round: number;
  engine: EnglishDraughtsEngineData;
  history: { move: DraughtsMove1D; player: DraughtsPlayer; at: string }[];
  rematch: DraughtsPlayer[];
  updatedAt: string;
};
export type CheckersSnapshot = Omit<SavedGame, "engine"> & {
  board: DraughtsBoard1D;
  moves: DraughtsMove1D[];
  player: DraughtsPlayer;
  status: DraughtsStatus;
};
export const checkersServerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("checkers.welcome"), player: z.enum(DraughtsPlayer) }),
  z.object({ type: z.literal("checkers.state"), game: z.custom<CheckersSnapshot>() }),
  z.object({ type: z.literal("checkers.error"), message: z.string() }),
]);
export type CheckersEvent = z.infer<typeof checkersServerSchema>;
export const playerName = (player: DraughtsPlayer) =>
  player === DraughtsPlayer.DARK ? "MJ" : "Yan";
