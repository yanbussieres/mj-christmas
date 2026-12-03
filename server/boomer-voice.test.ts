import { describe, expect, it, vi } from "vite-plus/test";
import { WaveFile } from "wavefile";
import { fatherVoiceInput, generateFatherVoice, voiceRequest, voiceWav } from "./boomer-voice";

const inference = vi.hoisted(() => vi.fn());
vi.mock("void/ai", () => ({ ai: { run: inference } }));

describe("father voice", () => {
  it("restricts the text and fixes the voice server-side", () => {
    expect(voiceRequest.safeParse({ text: "x".repeat(401) }).success).toBe(false);
    expect(voiceRequest.safeParse({ text: "Bonne fête Marie!", voice: "other" }).success).toBe(
      false,
    );
    expect(fatherVoiceInput("Bonne fête Marie!")).toMatchObject({ voice: "Orus" });
  });
  it("preserves PCM samples in a browser-readable mono 24kHz WAV", async () => {
    inference.mockResolvedValueOnce({
      state: "Completed",
      result: { audio: "data:audio/l16;base64,AAD/f/8/" },
    });
    const bytes = await generateFatherVoice("Bonne fête Marie!");
    const wav = new WaveFile(bytes);
    expect(wav.fmt).toMatchObject({ sampleRate: 24000, numChannels: 1, bitsPerSample: 16 });
    expect(Array.from(wav.getSamples() as Float64Array)).toEqual([0, 32767, 16383]);
    expect(inference).toHaveBeenCalledWith(
      "google/gemini-3.1-flash-tts",
      expect.any(Object),
      expect.objectContaining({ gateway: { id: "mj-christmas", skipCache: true } }),
    );
  });
  it("rejects empty, oversized, wrong-format and malformed audio", () => {
    expect(() =>
      voiceWav({ state: "Pending", result: { audio: "data:audio/l16;base64,AAD/" } }),
    ).toThrow();
    for (const audio of [
      "",
      "data:audio/l16;base64,",
      "data:audio/l16;base64,AA==",
      "data:audio/l16;base64,!!",
      "https://example.com/voice",
      "x".repeat(4_000_001),
    ])
      expect(() => voiceWav({ audio })).toThrow();
  });
});
