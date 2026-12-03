import { describe, it, expect } from "vite-plus/test";
import { mentionsChef, chefMessages, chefSystemPrompt } from "./chef-context";
describe("fictional shared chef context", () => {
  it("requires an explicit mention token", () => {
    expect(mentionsChef("Salut @etienne, une idée?")).toBe(true);
    expect(mentionsChef("@Étienne!")).toBe(true);
    expect(mentionsChef("Salut @Et-IA-nne, ça va?")).toBe(true);
    for (const text of ["Étienne pourrait aimer", "foo@etienne.com", "@etiennette", "sans mention"])
      expect(mentionsChef(text)).toBe(false);
  });
  it("keeps system identity first, bounds context, and derives roles from server identity", () => {
    const history = Array.from({ length: 15 }, (_, i) => ({
      userId: i === 14 ? "chef-etienne-ai" : "human",
      name: "MJ",
      text: `message ${i}`,
    }));
    const messages = chefMessages(history);
    expect(messages).toHaveLength(11);
    expect(messages[0]).toEqual({ role: "system", content: chefSystemPrompt });
    expect(messages[1]).toEqual({ role: "user", content: "MJ : message 5" });
    expect(messages.at(-1)?.role).toBe("assistant");
    expect(chefSystemPrompt).toContain("personnage IA fictif");
    expect(chefSystemPrompt).toContain("Tu n’es PAS Étienne Nadeau");
  });
});
