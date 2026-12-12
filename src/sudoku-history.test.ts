import { describe, expect, it } from "vite-plus/test";
import { isValidDraftValues, MOVE_LIMIT, MoveHistory } from "./sudoku-history";

describe("sudoku move history", () => {
  it("undoes and redoes moves in order", () => {
    const moves = new MoveHistory();
    moves.record("a", "b");
    moves.record("b", "c");
    expect(moves.undo("c")).toBe("b");
    expect(moves.undo("b")).toBe("a");
    expect(moves.undo("a")).toBeUndefined();
    expect(moves.redo("a")).toBe("b");
    expect(moves.redo("b")).toBe("c");
    expect(moves.redo("c")).toBeUndefined();
  });

  it("ignores no-op moves without dropping redo", () => {
    const moves = new MoveHistory();
    expect(moves.record("a", "a")).toBe(false);
    expect(moves.canUndo).toBe(false);
    moves.record("a", "b");
    moves.undo("b");
    moves.record("a", "a");
    expect(moves.canRedo).toBe(true);
  });

  it("drops redo after a new move and empties on clear", () => {
    const moves = new MoveHistory();
    moves.record("a", "b");
    moves.undo("b");
    moves.record("a", "c");
    expect(moves.canRedo).toBe(false);
    moves.clear();
    expect(moves.canUndo).toBe(false);
    expect(moves.canRedo).toBe(false);
  });

  it("keeps only the most recent moves", () => {
    const moves = new MoveHistory();
    for (let move = 0; move <= MOVE_LIMIT; move++) moves.record(`${move}`, `${move + 1}`);
    let current = `${MOVE_LIMIT + 1}`;
    let undone = 0;
    for (let previous = moves.undo(current); previous; previous = moves.undo(current)) {
      current = previous;
      undone++;
    }
    expect(undone).toBe(MOVE_LIMIT);
    expect(current).toBe("1");
  });
});

describe("sudoku local drafts", () => {
  const puzzle = `5${"-".repeat(80)}`;

  it("accepts digits and empty cells that keep the clues", () => {
    expect(isValidDraftValues(puzzle, puzzle)).toBe(true);
    expect(isValidDraftValues(puzzle, `53${"-".repeat(79)}`)).toBe(true);
  });

  it("rejects changed clues, other characters and wrong shapes", () => {
    expect(isValidDraftValues(puzzle, "-".repeat(81))).toBe(false);
    expect(isValidDraftValues(puzzle, `6${"-".repeat(80)}`)).toBe(false);
    expect(isValidDraftValues(puzzle, `50${"-".repeat(79)}`)).toBe(false);
    expect(isValidDraftValues(puzzle, `5"${"-".repeat(79)}`)).toBe(false);
    expect(isValidDraftValues(puzzle, `5${"-".repeat(79)}`)).toBe(false);
    expect(isValidDraftValues(puzzle, null)).toBe(false);
  });
});
