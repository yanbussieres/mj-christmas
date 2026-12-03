import { ai } from "void/ai";
import { getSudoku } from "sudoku-gen";
import { solveString } from "sudoku-dlx";
import { z } from "zod";

export const sudokuPlanSchema = z
  .object({
    title: z.string().trim().min(1).max(70),
    encouragement: z.string().trim().min(1).max(180),
    digits: z.array(z.number().int().min(1).max(9)).length(9),
  })
  .strict()
  .refine((plan) => new Set(plan.digits).size === 9, "Les neuf chiffres doivent être différents.");

export function createValidatedPuzzle(
  difficulty: "easy" | "medium",
  plan: z.infer<typeof sudokuPlanSchema>,
) {
  const validPlan = sudokuPlanSchema.parse(plan);
  const generated = getSudoku(difficulty);
  const remap = (grid: string) =>
    grid
      .split("")
      .map((value) => (value === "-" ? "-" : String(validPlan.digits[Number(value) - 1])))
      .join("");
  const puzzle = remap(generated.puzzle);
  const solution = remap(generated.solution);
  // The model chooses a digit permutation, never the arithmetic. A separate
  // existing solver verifies the library-generated puzzle before persistence.
  const solutions = solveString(puzzle.replaceAll("-", "."), true);
  if (
    solutions.length !== 1 ||
    solutions[0].some((cell) => solution[cell.row * 9 + cell.col] !== String(cell.number))
  ) {
    throw new Error("SudokuValidationFailed");
  }
  return { puzzle, solution, title: validPlan.title, description: validPlan.encouragement };
}

export async function generateSudoku(difficulty: "easy" | "medium") {
  const result = await ai.run(
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    {
      messages: [
        {
          role: "system",
          content:
            "Tu prépares un sudoku festif pour le Noël du campeur. Réponds uniquement avec le JSON demandé, en français québécois chaleureux. Invente un court titre de Noël et une phrase encourageante. digits doit être une permutation des neuf chiffres de 1 à 9, chacun exactement une fois. Ne produis pas de grille, de liens ou de HTML.",
        },
        {
          role: "user",
          content: `Prépare une nouvelle ambiance pour une grille ${difficulty === "easy" ? "facile" : "moyenne"}.`,
        },
      ],
      max_tokens: 220,
      temperature: 0.8,
      response_format: {
        type: "json_schema",
        json_schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            title: { type: "string" },
            encouragement: { type: "string" },
            digits: {
              type: "array",
              items: { type: "integer", minimum: 1, maximum: 9 },
              minItems: 9,
              maxItems: 9,
            },
          },
          required: ["title", "encouragement", "digits"],
        },
      },
    },
    { gateway: { id: "mj-christmas", skipCache: true }, signal: AbortSignal.timeout(25000) },
  );
  const response = z
    .object({ response: z.union([z.string(), z.object({}).passthrough()]) })
    .parse(result).response;
  const plan = sudokuPlanSchema.parse(
    typeof response === "string" ? JSON.parse(response) : response,
  );
  return createValidatedPuzzle(difficulty, plan);
}
