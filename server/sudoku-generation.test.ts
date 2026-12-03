import { describe, expect, it, vi } from "vite-plus/test";
import { createValidatedPuzzle, generateSudoku, sudokuPlanSchema } from "./sudoku-generation";

const inference = vi.hoisted(() => vi.fn());
vi.mock("void/ai", () => ({ ai: { run: inference } }));
const plan = {
  title: "Les flocons du camping",
  encouragement: "Un chiffre à la fois, bien au chaud!",
  digits: [9, 2, 7, 1, 5, 3, 8, 6, 4],
};

describe("AI-assisted sudoku generation", () => {
  it("rejects duplicate digits and oversized text from the model", () => {
    expect(
      sudokuPlanSchema.safeParse({ ...plan, digits: [1, 1, 2, 3, 4, 5, 6, 7, 8] }).success,
    ).toBe(false);
    expect(sudokuPlanSchema.safeParse({ ...plan, title: "x".repeat(71) }).success).toBe(false);
  });
  it("generates uniquely solvable puzzles at both levels with compatible givens", () => {
    const puzzles = new Set<string>();
    for (const difficulty of ["easy", "medium"] as const) {
      for (let index = 0; index < 10; index++) {
        // createValidatedPuzzle runs the independent DLX solver and rejects
        // anything without exactly one solution matching the stored answer.
        const generated = createValidatedPuzzle(difficulty, plan);
        expect(generated.puzzle).toHaveLength(81);
        expect(generated.solution).toHaveLength(81);
        generated.puzzle.split("").forEach((digit, cell) => {
          if (digit !== "-") expect(digit).toBe(generated.solution[cell]);
        });
        puzzles.add(generated.puzzle);
      }
    }
    expect(puzzles.size).toBe(20);
  });
  it("sends a structured, bounded request through the explicit Gateway without identity", async () => {
    inference.mockResolvedValueOnce({ response: JSON.stringify(plan) });
    const generated = await generateSudoku("easy");
    expect(generated.title).toBe(plan.title);
    expect(inference).toHaveBeenLastCalledWith(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      expect.objectContaining({
        max_tokens: 220,
        response_format: expect.objectContaining({ type: "json_schema" }),
      }),
      expect.objectContaining({
        gateway: { id: "mj-christmas", skipCache: true },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(JSON.stringify(inference.mock.calls.at(-1))).not.toContain("@hotmail");
  });
  it("fails closed for invalid model output and provider failures", async () => {
    inference.mockResolvedValueOnce({
      response: JSON.stringify({ ...plan, digits: [1, 1, 1] }),
    });
    await expect(generateSudoku("medium")).rejects.toThrow();
    inference.mockRejectedValueOnce(new Error("GatewayUnavailable"));
    await expect(generateSudoku("easy")).rejects.toThrow("GatewayUnavailable");
  });
});
