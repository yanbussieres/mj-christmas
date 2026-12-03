import type { HyperframesPlayer } from "@hyperframes/player";

/** Keep original speech at normal speed while the visual timeline plays at 2×. */
export function setupMontageVoice(film: HyperframesPlayer, root: HTMLElement) {
  const audio = root.querySelector<HTMLAudioElement>("audio")!;
  const enabled = root.querySelector<HTMLInputElement>("input")!;
  const status = root.querySelector<HTMLElement>("[role=status]")!;
  let request = 0;
  let ready = false;
  const time = () => film.currentTime / film.playbackRate;
  const seek = (seconds = time()) => {
    if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(seconds, audio.duration);
  };
  const pause = () => {
    request++;
    audio.pause();
  };
  const play = () => {
    const version = ++request;
    if (!ready) {
      if (enabled.checked) status.textContent = "Préparation de la voix…";
      return;
    }
    seek();
    if (!enabled.checked || document.hidden || time() >= audio.duration) return;
    audio.playbackRate = 1;
    void audio
      .play()
      .then(() => {
        if (version !== request) return;
        status.textContent = "";
      })
      .catch(() => {
        if (version !== request) return;
        status.textContent = "Clique sur la case Voix d’Étienne pour activer le son.";
      });
  };
  film.addEventListener("play", play);
  film.addEventListener("pause", pause);
  film.addEventListener("ended", pause);
  film.addEventListener("error", pause);
  film.addEventListener("timeupdate", () => {
    if (!audio.paused && Math.abs(audio.currentTime - time()) > 0.4) seek();
    if (time() >= audio.duration) pause();
  });
  audio.addEventListener("loadedmetadata", () => seek());
  audio.addEventListener("error", () => {
    status.textContent = "Le son n’a pas pu charger. Le montage reste disponible.";
  });
  enabled.addEventListener("change", () => {
    status.textContent = "";
    if (enabled.checked && !film.paused) play();
    else pause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  // Cloudflare serves this small asset without byte ranges. A local Blob gives
  // HTMLAudioElement a fully seekable source without implementing a media server.
  const source = audio.src;
  audio.removeAttribute("src");
  audio.load();
  void fetch(source)
    .then((response) => {
      if (!response.ok) throw new Error("Audio unavailable");
      return response.blob();
    })
    .then((blob) => {
      audio.src = URL.createObjectURL(blob);
      audio.addEventListener(
        "loadedmetadata",
        () => {
          ready = true;
          status.textContent = "";
          if (!film.paused) play();
        },
        { once: true },
      );
      audio.load();
    })
    .catch(() => {
      status.textContent = "Le son n’a pas pu charger. Actualise la page pour réessayer.";
    });
  return { play, pause, seek };
}
