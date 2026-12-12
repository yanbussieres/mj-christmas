export function isGrid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === 81 &&
    value.split("").every((character) => "-123456789".includes(character))
  );
}

export function preservesClues(puzzle: string, values: string) {
  return puzzle.split("").every((clue, index) => clue === "-" || values[index] === clue);
}
