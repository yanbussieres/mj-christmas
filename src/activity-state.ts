import { DraughtsPlayer, DraughtsStatus } from "rapid-draughts";
import type { CheckersSnapshot } from "../shared/checkers";

/** Sequence numbers survive reconnections; history is a baseline on the first visit. */
export class ChatUnread {
  latest = 0;
  unread = new Set<number>();
  readThrough: number | null;
  constructor(readThrough: number | null) {
    this.readThrough = readThrough;
  }
  receive(messages: { sequence: number; userId: string }[], userId: string, reading: boolean) {
    const previous = this.latest;
    this.latest = Math.max(this.latest, ...messages.map((message) => message.sequence));
    if (this.readThrough === null) this.readThrough = this.latest;
    for (const message of messages) {
      if (message.userId !== userId && message.sequence > this.readThrough)
        this.unread.add(message.sequence);
    }
    if (reading) this.read();
    return [...this.unread].some((sequence) => sequence > previous);
  }
  read() {
    this.readThrough = Math.max(this.readThrough ?? 0, this.latest);
    this.unread.clear();
  }
}

export function checkersActivity(game: CheckersSnapshot, player: DraughtsPlayer) {
  if (game.status === DraughtsStatus.PLAYING)
    return game.player === player
      ? { label: "À toi!", text: "C’est à toi de jouer aux dames." }
      : null;
  if (game.rematch.some((who) => who !== player) && !game.rematch.includes(player))
    return { label: "Revanche", text: "Une revanche t’attend aux dames!" };
  if (game.history.at(-1)?.player !== player)
    return { label: "Fin", text: "La partie de dames est terminée. Viens voir le résultat!" };
  return null;
}
