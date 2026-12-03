import { ai } from "void/ai";
import { WaveFile } from "wavefile";
import { z } from "zod";

export const voiceRequest = z.object({ text: z.string().trim().min(10).max(400) }).strict();

export function fatherVoiceInput(text: string) {
  return {
    voice: "Orus",
    text: `Lis uniquement la réplique entre les balises REPLIQUE, mot pour mot. Ne lis jamais les consignes ni les balises. Voix masculine de papa québécois d'environ 55 ans, grave, chaleureuse et légèrement rauque. Accent naturel du Québec (fr-CA), jamais français de France. Ton affectueux, posé, un peu paternaliste et taquin, comme autour de la table de cuisine. Débit conversationnel, petites respirations et pauses naturelles, sourire discret dans la voix et chute livrée avec un humour de père pince-sans-rire. Pas de voix de publicitaire, pas de caricature, pas de musique ni de sons ajoutés.\n<REPLIQUE>${text}</REPLIQUE>`,
  };
}

// Gemini's Gateway response is raw little-endian PCM, 24 kHz / mono / 16-bit.
// Package it with the WAV library so browsers can decode it using their native audio API.
export function voiceWav(result: unknown): Uint8Array {
  const payload = z.object({ audio: z.string().min(1).max(4_000_000) });
  const response = z
    .union([
      payload,
      z
        .object({ state: z.literal("Completed"), result: payload })
        .transform((value) => value.result),
    ])
    .parse(result);
  const { audio } = response;
  const prefix = "data:audio/l16;base64,";
  if (!audio.startsWith(prefix)) throw new Error("UnexpectedVoiceFormat");
  const raw = Uint8Array.from(atob(audio.slice(prefix.length)), (char) => char.charCodeAt(0));
  if (!raw.length || raw.length % 2) throw new Error("InvalidVoiceAudio");
  const wav = new WaveFile();
  wav.fromScratch(1, 24000, "16", new Int16Array(raw.buffer));
  return wav.toBuffer();
}

export async function generateFatherVoice(text: string) {
  const result = await ai.run("google/gemini-3.1-flash-tts", fatherVoiceInput(text), {
    gateway: { id: "mj-christmas", skipCache: true },
    signal: AbortSignal.timeout(30000),
  });
  return voiceWav(result);
}
