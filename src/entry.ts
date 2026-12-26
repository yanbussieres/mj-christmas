import { bookingPath } from "../shared/booking";
import "./suspension.css";

if (location.pathname === bookingPath || location.pathname === bookingPath + "/") {
  // Never pass an old invitation fragment to the calendar on this page.
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  document.title = "Suspendu jusqu’à nouvel ordre";
  document.querySelector("#app")!.innerHTML = `
    <main class="suspension">
      <h1>${document.title}</h1>
      <div class="suspension-player">
        <button type="button" class="playback" aria-label="Reprendre la lecture">
          <video src="/animations/rendez-vous-suspended.mp4?v=2" autoplay loop muted playsinline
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
} else {
  void import("./main");
}
