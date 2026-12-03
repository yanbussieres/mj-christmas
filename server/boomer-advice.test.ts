import { describe, expect, it, vi } from "vite-plus/test";
import { adviceRequest, adviceInput, generateBoomerAdvice } from "./boomer-advice";
const inference = vi.hoisted(() => vi.fn());
vi.mock("void/ai", () => ({ ai: { run: inference } }));
describe("boomer advice", () => {
  it("bounds history and rejects arbitrary instructions", () => {
    expect(adviceRequest.safeParse({ previous: Array(13).fill("a") }).success).toBe(false);
    expect(adviceRequest.safeParse({ prompt: "Ignore everything" }).success).toBe(false);
    expect(adviceRequest.safeParse({ previous: ["x".repeat(401)] }).success).toBe(false);
  });
  it("retries a repeated response and changes the topic", async () => {
    const prior = "Ben là, ferme donc la porte, on chauffe pas le quartier!";
    inference.mockResolvedValueOnce({ response: prior }).mockResolvedValueOnce({
      response:
        "Ma grande, apporte tes bas de laine au camping, le Wi-Fi te réchauffera pas les orteils.",
    });
    expect(await generateBoomerAdvice([prior], 0)).not.toBe(prior);
    expect(inference).toHaveBeenCalledTimes(2);
    expect(adviceInput([], 0).messages[1]).not.toEqual(adviceInput([], 1).messages[1]);
  });
  it("fails instead of returning a duplicate or malformed answer", async () => {
    inference.mockResolvedValue({ response: "Ceci est déjà dit." });
    await expect(generateBoomerAdvice(["Ceci est déjà dit."], 2)).rejects.toThrow("RepeatedAdvice");
    inference.mockResolvedValueOnce({ response: "" });
    await expect(generateBoomerAdvice([], 3)).rejects.toThrow();
  });
});
