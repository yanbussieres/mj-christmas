import { expect, it } from "vite-plus/test";
import { maleCanadianVoices } from "./canadian-voices";
it("keeps only Eddy, Reed and Rocko Canadian variants with emoji titles", () => {
  const voice = (name: string, lang: string): SpeechSynthesisVoice => ({
    name,
    lang,
    voiceURI: name + lang,
    localService: true,
    default: false,
  });
  const voices = [
    voice("Amélie", "fr-CA"),
    voice("Grandpa (French (Canada))", "fr-CA"),
    voice("Eddy (French (France))", "fr-FR"),
    voice("Rocko (French (Canada))", "fr-CA"),
    voice("Eddy (French (Canada))", "fr-CA"),
    voice("Flo", "fr-CA"),
    voice("Reed", "fr_CA"),
  ];
  expect(maleCanadianVoices(voices).map((item) => item.emoji)).toEqual(["🧢", "🎙️", "🤘"]);
  expect(maleCanadianVoices([])).toEqual([]);
});
