import { describe, expect, it } from "vite-plus/test";
import { DraughtsPlayer, DraughtsStatus } from "rapid-draughts";
import { ChatUnread, checkersActivity } from "./activity-state";
import { newGame, snapshot } from "../server/checkers-game";

describe("chat unread across history, reconnection and reading", () => {
  it("starts quietly, ignores own messages, and deduplicates replays", () => {
    const state = new ChatUnread(null);
    expect(state.receive([{ sequence: 10, userId: "mj" }], "yan", false)).toBe(false);
    expect(state.receive([{ sequence: 11, userId: "yan" }], "yan", false)).toBe(false);
    expect(state.receive([{ sequence: 12, userId: "mj" }], "yan", false)).toBe(true);
    expect(state.receive([{ sequence: 12, userId: "mj" }], "yan", false)).toBe(false);
    expect([...state.unread]).toEqual([12]);
  });
  it("restores messages received since last reading and clears them on reading", () => {
    const state = new ChatUnread(9);
    state.receive(
      [
        { sequence: 8, userId: "mj" },
        { sequence: 10, userId: "mj" },
      ],
      "yan",
      false,
    );
    expect([...state.unread]).toEqual([10]);
    state.read();
    expect(state.readThrough).toBe(10);
    expect(state.unread.size).toBe(0);
    expect(state.receive([{ sequence: 11, userId: "mj" }], "yan", true)).toBe(false);
    expect(state.readThrough).toBe(11);
  });
  it("never moves the read cursor backwards before history has arrived", () => {
    const state = new ChatUnread(99);
    state.read();
    expect(state.readThrough).toBe(99);
    state.receive([{ sequence: 50, userId: "mj" }], "yan", false);
    expect(state.unread.size).toBe(0);
  });
});
describe("checkers activity", () => {
  it("alerts only the player whose turn it is", () => {
    const game = snapshot(newGame());
    expect(checkersActivity(game, DraughtsPlayer.DARK)?.label).toBe("À toi!");
    expect(checkersActivity(game, DraughtsPlayer.LIGHT)).toBeNull();
  });
  it("announces an opponent's rematch request without announcing one's own", () => {
    const game = {
      ...snapshot(newGame()),
      status: DraughtsStatus.DARK_WON,
      rematch: [DraughtsPlayer.DARK],
    };
    expect(checkersActivity(game, DraughtsPlayer.LIGHT)?.label).toBe("Revanche");
    game.history = [
      {
        player: DraughtsPlayer.DARK,
        move: { origin: 1, destination: 5, captures: [] },
        at: new Date().toISOString(),
      },
    ];
    expect(checkersActivity(game, DraughtsPlayer.DARK)).toBeNull();
    game.rematch = [];
    expect(checkersActivity(game, DraughtsPlayer.LIGHT)?.label).toBe("Fin");
  });
});
