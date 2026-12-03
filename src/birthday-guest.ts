import "./birthday-guest.css";
import { maleCanadianVoices } from "./canadian-voices";

export function setupBirthdayGuest(container: HTMLElement) {
  container.innerHTML = `<button type="button" class="birthday-guest-button" aria-label="Un nouveau conseil de boomer" aria-describedby="birthday-guest-note"><img src="/photos/bonne-fete-portrait.png" alt="Le conseiller boomer du camping" width="302" height="430" /><span>Un conseil, ma grande?</span></button><div class="birthday-guest-copy"><p class="birthday-guest-bubble" role="status">À 27 ans, t’as encore besoin de mes conseils! 🎂</p><div class="birthday-guest-controls"><button type="button" class="text-button birthday-guest-replay" hidden>Réécouter</button><button type="button" class="text-button birthday-guest-stop" hidden>Arrêter</button></div><small id="birthday-guest-note">Personnage IA · voix de synthèse fr-CA</small><small class="birthday-guest-voice-status" role="status"></small></div>`;
  const button = container.querySelector<HTMLButtonElement>(".birthday-guest-button")!;
  const bubble = container.querySelector<HTMLElement>(".birthday-guest-bubble")!;
  const replay = container.querySelector<HTMLButtonElement>(".birthday-guest-replay")!;
  const stop = container.querySelector<HTMLButtonElement>(".birthday-guest-stop")!;
  const voiceStatus = container.querySelector<HTMLElement>(".birthday-guest-voice-status")!;
  const speech = "speechSynthesis" in window ? window.speechSynthesis : undefined;
  const previous: string[] = [];
  let turn = 0;
  let current = "";
  let request: AbortController | undefined;
  let utterance: SpeechSynthesisUtterance | undefined;
  function stopVoice() {
    utterance = undefined;
    speech?.cancel();
    container.classList.remove("birthday-guest-speaking");
    stop.hidden = true;
  }
  function speak() {
    stopVoice();
    const voice = maleCanadianVoices(speech?.getVoices() ?? [])[0]?.voice;
    if (!speech || !voice) {
      voiceStatus.textContent =
        "La voix fr-CA n’est pas disponible sur cet appareil. Le conseil reste affiché.";
      return;
    }
    voiceStatus.textContent = "";
    const line = new SpeechSynthesisUtterance(current);
    utterance = line;
    line.voice = voice;
    line.lang = "fr-CA";
    line.rate = 0.96;
    line.pitch = 0.9;
    line.onstart = () => {
      if (utterance === line) {
        container.classList.add("birthday-guest-speaking");
        stop.hidden = false;
      }
    };
    line.onend = () => {
      if (utterance === line) {
        container.classList.remove("birthday-guest-speaking");
        stop.hidden = true;
      }
    };
    line.onerror = () => {
      if (utterance !== line) return;
      container.classList.remove("birthday-guest-speaking");
      stop.hidden = true;
      voiceStatus.textContent = "Touche Réécouter pour lancer la voix.";
    };
    speech.speak(line);
  }
  // Ask the browser to load its voices before the first response arrives.
  speech?.getVoices();
  button.addEventListener("click", async () => {
    if (request) return;
    stopVoice();
    request = new AbortController();
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    replay.hidden = true;
    bubble.textContent = "Attends un peu, j’en ai une bonne…";
    voiceStatus.textContent = "";
    try {
      const response = await fetch("/api/boomer-advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previous: previous.slice(-12), turn }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(35000)]),
      });
      const result: { text?: string; error?: string } = await response.json();
      if (!response.ok || !result.text)
        throw new Error(result.error || "Le conseil n’a pas pu arriver. Réessaie!");
      current = result.text;
      previous.push(current);
      turn++;
      bubble.textContent = current;
      replay.hidden = false;
      if (!document.hidden) speak();
    } catch (error) {
      bubble.textContent =
        error instanceof Error && error.name === "AbortError"
          ? "Le conseil a été interrompu."
          : error instanceof Error
            ? error.message
            : "Réessaie dans un instant.";
    } finally {
      request = undefined;
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });
  replay.addEventListener("click", speak);
  stop.addEventListener("click", stopVoice);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopVoice();
  });
  return {
    stop: () => {
      request?.abort();
      stopVoice();
    },
  };
}
