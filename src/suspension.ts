import "./style.css";
import "./suspension.css";
import { setupAuthUI } from "./auth-ui";

const root = document.querySelector<HTMLElement>("#app")!;
const endpoint = "/api/suspension";
let account: string | undefined;
let cleanup: (() => void) | undefined;

setupAuthUI({
  standalone: true,
  onSessionChange(user) {
    if (account === user?.id) return;
    cleanup?.();
    account = user?.id;
    if (!account) return;
    const controller = new AbortController();
    const { signal } = controller;
    let release: (() => void) | undefined;
    cleanup = () => {
      controller.abort();
      release?.();
      root.replaceChildren();
    };
    void fetch(endpoint, { cache: "no-store", signal })
      .then(async (response) => {
        if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "video/mp4")
          throw new Error();
        const blob = await response.blob();
        if (!signal.aborted) release = showVideo(URL.createObjectURL(blob));
      })
      .catch(() => {
        if (signal.aborted) return;
        root.innerHTML =
          '<main class="suspension"><p>Vidéo indisponible. <a href="/rendez-vous">Réessayer</a></p></main>';
      });
  },
});

function showVideo(url: string) {
  document.title = "Suspendu jusqu’à nouvel ordre";
  root.innerHTML = `
    <main class="suspension">
      <h1>${document.title}</h1>
      <div class="suspension-player">
        <button type="button" class="playback" aria-label="Reprendre la lecture">
          <video src="${url}" autoplay loop muted playsinline
            width="816" height="412" aria-hidden="true"></video>
        </button>
        <button type="button" class="sound" aria-label="Activer le son">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 9h4l5-4v14l-5-4H3z" />
            <path class="muted" d="m16 10 5 5m0-5-5 5" />
            <path class="audible" d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
          </svg>
        </button>
      </div>
      <small>Les lectures sont enregistrées. Yan reçoit un texto à la première lecture du compte de Marie-Jade.</small>
    </main>`;
  const player = document.querySelector(".suspension-player")!;
  const playback = player.querySelector<HTMLButtonElement>(".playback")!;
  const sound = player.querySelector<HTMLButtonElement>(".sound")!;
  const video = player.querySelector("video")!;
  playback.onclick = () => {
    if (video.paused) void video.play();
    else video.pause();
  };
  video.onplay = () => playback.setAttribute("aria-label", "Mettre en pause");
  video.onpause = () => playback.setAttribute("aria-label", "Reprendre la lecture");
  sound.onclick = () => {
    video.muted = !video.muted;
    if (!video.muted && video.paused) void video.play();
  };
  video.onvolumechange = () => {
    sound.classList.toggle("enabled", !video.muted);
    sound.setAttribute("aria-label", video.muted ? "Activer le son" : "Couper le son");
  };

  const playbackId = crypto.randomUUID();
  async function report(event: "start" | "complete") {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playback: playbackId, event }),
      keepalive: true,
    });
    if (response.status === 403) location.reload();
    if (!response.ok) throw new Error("Lecture non enregistrée.");
  }
  let started: Promise<void> | undefined;
  let complete = false;
  let previous = 0;
  let visibleSeconds = 0;
  // Only advancing, visible frames count. Ignore seeks and gaps while backgrounded.
  function resetPosition() {
    previous = video.currentTime;
  }
  document.addEventListener("visibilitychange", resetPosition);
  video.ontimeupdate = () => {
    const position = video.currentTime;
    const delta = position >= previous ? position - previous : video.duration - previous + position;
    previous = position;
    if (complete || document.hidden || video.paused || video.seeking || !(delta > 0 && delta < 1.5))
      return;
    visibleSeconds += delta;
    if (!started) {
      started = report("start");
      void started.catch(() => {
        started = undefined;
      });
    }
    if (visibleSeconds >= video.duration) {
      complete = true;
      void started
        .then(() => report("complete"))
        .catch(() => {
          complete = false;
        });
    }
  };
  return () => {
    document.removeEventListener("visibilitychange", resetPosition);
    video.ontimeupdate = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  };
}
