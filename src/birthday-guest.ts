import "./birthday-guest.css";
import { setupTalkingPortrait } from "./talking-portrait";

export function setupBirthdayGuest(container: HTMLElement) {
  container.innerHTML = `<button type="button" class="birthday-guest-button" aria-label="Un nouveau conseil de boomer"><img src="/photos/bonne-fete-portrait.png" alt="Le conseiller boomer du camping" width="302" height="430" /><span>Un conseil, ma grande?</span></button><div class="birthday-guest-copy"><p class="birthday-guest-bubble" role="status">À 27 ans, t’as encore besoin de mes conseils! 🎂</p><div class="birthday-guest-controls"><button type="button" class="text-button birthday-guest-replay" hidden>Réécouter</button><button type="button" class="text-button birthday-guest-stop" hidden>Arrêter</button></div><small class="birthday-guest-voice-status" role="status"></small></div>`;
  const button = container.querySelector<HTMLButtonElement>(".birthday-guest-button")!;
  const bubble = container.querySelector<HTMLElement>(".birthday-guest-bubble")!;
  const replay = container.querySelector<HTMLButtonElement>(".birthday-guest-replay")!;
  const stop = container.querySelector<HTMLButtonElement>(".birthday-guest-stop")!;
  const voiceStatus = container.querySelector<HTMLElement>(".birthday-guest-voice-status")!;
  const portrait = setupTalkingPortrait(
    container.querySelector<HTMLImageElement>(".birthday-guest-button img")!,
  );
  let audioContext: AudioContext | undefined;
  let audioBuffer: AudioBuffer | undefined;
  let source: AudioBufferSourceNode | undefined;
  let voiceRequest: AbortController | undefined;
  let playback = 0;
  const previous: string[] = [];
  let turn = 0;
  let current = "";
  let request: AbortController | undefined;
  function stopVoice() {
    playback++;
    voiceRequest?.abort();
    source?.stop();
    source = undefined;
    portrait.reset();
    container.classList.remove("birthday-guest-speaking");
    stop.hidden = true;
    voiceStatus.textContent = "";
  }
  function unlockAudio() {
    if (!("AudioContext" in window)) return;
    audioContext ??= new AudioContext();
    // Called directly from the click, before any network await (including on mobile).
    void audioContext.resume().catch(() => {
      voiceStatus.textContent = "Touche Réécouter pour lancer la voix.";
    });
  }
  async function speak() {
    stopVoice();
    if (!current) return;
    if (!audioContext) {
      voiceStatus.textContent = "La lecture audio n’est pas disponible sur cet appareil.";
      return;
    }
    const version = playback;
    const controller = new AbortController();
    voiceRequest = controller;
    stop.hidden = false;
    replay.disabled = true;
    try {
      if (!audioBuffer) {
        voiceStatus.textContent = "Je prépare ma voix…";
        const response = await fetch("/api/boomer-voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: current }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35000)]),
        });
        if (!response.ok) {
          const result: { error?: string } = await response.json();
          throw new Error(result.error || "La voix n’a pas pu arriver. Touche Réécouter.");
        }
        const decoded = await audioContext.decodeAudioData(await response.arrayBuffer());
        if (controller.signal.aborted || version !== playback) return;
        audioBuffer = decoded;
      }
      if (version !== playback || document.hidden) return;
      if (audioContext.state !== "running") {
        voiceStatus.textContent = "Touche Réécouter pour lancer la voix.";
        return;
      }
      voiceStatus.textContent = "";
      const next = audioContext.createBufferSource();
      source = next;
      next.buffer = audioBuffer;
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      next.connect(analyser);
      analyser.connect(audioContext.destination);
      next.onended = () => {
        next.disconnect();
        analyser.disconnect();
        if (source !== next) return;
        source = undefined;
        portrait.reset();
        container.classList.remove("birthday-guest-speaking");
        stop.hidden = true;
      };
      next.start();
      portrait.start(analyser);
      container.classList.add("birthday-guest-speaking");
    } catch (error) {
      if (version !== playback) return;
      voiceStatus.textContent =
        error instanceof Error && error.name !== "TimeoutError"
          ? error.message
          : "La voix prend son temps. Touche Réécouter pour réessayer.";
    } finally {
      if (voiceRequest === controller) {
        voiceRequest = undefined;
        replay.disabled = false;
        if (!source) stop.hidden = true;
      }
    }
  }
  button.addEventListener("click", async () => {
    if (request) return;
    stopVoice();
    unlockAudio();
    audioBuffer = undefined;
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
      if (!document.hidden && !request.signal.aborted) await speak();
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
  replay.addEventListener("click", () => {
    unlockAudio();
    void speak();
  });
  stop.addEventListener("click", stopVoice);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopVoice();
  });
  return {
    stop: () => {
      request?.abort();
      stopVoice();
      audioBuffer = undefined;
      current = "";
      void audioContext?.close();
      audioContext = undefined;
    },
  };
}
