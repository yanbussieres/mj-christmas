import "./birthday-guest.css";

export function setupBirthdayGuest(container: HTMLElement) {
  container.innerHTML = `<button type="button" class="birthday-guest-button" aria-label="Écouter : Bonne fête Marie" aria-describedby="birthday-guest-note"><img src="/photos/bonne-fete-portrait.png" alt="Un invité souriant" width="302" height="430" /><span>Clique sur moi! 🎉</span></button><div><p class="birthday-guest-bubble" role="status" hidden>Bonne fête Marie! 🎂</p><small id="birthday-guest-note">Voix de synthèse</small></div><audio src="/audio/bonne-fete-marie.mp3" preload="none"></audio>`;
  const button = container.querySelector("button")!;
  const audio = container.querySelector("audio")!;
  const bubble = container.querySelector<HTMLElement>(".birthday-guest-bubble")!;
  button.addEventListener("click", () => {
    bubble.hidden = false;
    bubble.textContent = "Bonne fête Marie! 🎂";
    audio.currentTime = 0;
    void audio.play().catch(() => {
      bubble.textContent = "Bonne fête Marie! 🎂 Clique encore pour écouter.";
    });
  });
  audio.addEventListener("play", () => container.classList.add("birthday-guest-speaking"));
  for (const event of ["ended", "pause", "error"])
    audio.addEventListener(event, () => container.classList.remove("birthday-guest-speaking"));
}
