import { isGrid, preservesClues } from "../shared/sudoku";

export const MOVE_LIMIT = 100;

/** Undo and redo snapshots of one puzzle. Kept in memory only, never persisted. */
export class MoveHistory {
  #past: string[] = [];
  #future: string[] = [];

  get canUndo() {
    return this.#past.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }

  /** Returns false, and keeps both stacks, when the move changes nothing. */
  record(previous: string, next: string) {
    if (previous === next) return false;
    this.#past.push(previous);
    if (this.#past.length > MOVE_LIMIT) this.#past.shift();
    this.#future = [];
    return true;
  }

  undo(current: string) {
    const previous = this.#past.pop();
    if (previous !== undefined) this.#future.push(current);
    return previous;
  }

  redo(current: string) {
    const next = this.#future.pop();
    if (next !== undefined) this.#past.push(current);
    return next;
  }

  clear() {
    this.#past = [];
    this.#future = [];
  }
}

/** True when stored values are a well-formed grid that keeps every given clue. */
export function isValidDraftValues(puzzle: string, values: unknown): values is string {
  return isGrid(values) && preservesClues(puzzle, values);
}
