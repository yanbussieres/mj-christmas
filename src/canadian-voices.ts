// SpeechSynthesisVoice has no gender field. Keep only these known male variants.
const characters = [
  { name: "Eddy", emoji: "🧢" },
  { name: "Reed", emoji: "🎙️" },
  { name: "Rocko", emoji: "🤘" },
];
export function maleCanadianVoices(voices: SpeechSynthesisVoice[]) {
  return characters.flatMap((character) =>
    voices
      .filter(
        (voice) =>
          voice.lang.toLowerCase().replace("_", "-") === "fr-ca" &&
          (voice.name === character.name || voice.name.startsWith(`${character.name} (`)),
      )
      .map((voice) => ({ voice, emoji: character.emoji })),
  );
}
