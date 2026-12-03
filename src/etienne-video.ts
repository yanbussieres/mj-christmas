/** Owns the supplied empty container. Returns cleanup for navigation/unmount. */
export function setupEtienneVideo(container: HTMLElement): () => void {
  const section = document.createElement("section");
  section.className = "etienne-video";
  section.setAttribute("aria-label", "La petite réplique d’Étienne");
  section.innerHTML = `
    <div class="etienne-video__heading">
      <span class="etienne-video__eyebrow">LE CHEF A UN P’TIT MOT À DIRE</span>
      <h3>Une bouchée. Une réplique.</h3>
      <p class="etienne-video__caption">« C’est du bon manger, ça, man. »</p>
      <p class="etienne-video__credit">Étienne Nadeau · Extrait de sa vidéo de pain doré</p>
    </div>
    <div class="etienne-video__poster" aria-hidden="true"><span>👨‍🍳</span><span>LE CHEF S’INVITE AU CAMPING</span></div>
    <div class="etienne-video__actions">
      <button class="etienne-video__play" type="button">Écouter sa phrase</button>
      <button class="etienne-video__pause" type="button" hidden>Pause</button>
      <label class="etienne-video__loop"><input type="checkbox"> Encore en boucle</label>
    </div>
    <p class="etienne-video__status" role="status" aria-live="polite">Clique pour entendre sa vraie réplique.</p>
  `;
  const play = section.querySelector<HTMLButtonElement>(".etienne-video__play")!;
  const pause = section.querySelector<HTMLButtonElement>(".etienne-video__pause")!;
  const loop = section.querySelector<HTMLInputElement>("input")!;
  const status = section.querySelector<HTMLElement>(".etienne-video__status")!;
  const poster = section.querySelector<HTMLElement>(".etienne-video__poster")!;
  const posterUrl = container.dataset.poster;
  if (posterUrl) {
    const image = document.createElement("img");
    image.src = posterUrl;
    image.alt = "";
    image.loading = "lazy";
    poster.insertBefore(image, poster.firstChild);
    poster.classList.add("etienne-video__poster--image");
  }
  container.replaceChildren(section);

  const audio = document.createElement("audio");
  audio.src = "/audio/etienne-bon-manger.mp3";
  audio.preload = "auto";
  section.appendChild(audio);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let disposed = false;
  function stop() {
    audio.pause();
    pause.hidden = true;
    play.textContent = "Réécouter sa phrase";
    status.textContent = "La réplique est en pause.";
  }
  play.addEventListener(
    "click",
    () => {
      audio.currentTime = 0;
      audio.loop = loop.checked;
      status.textContent = "Le chef entre en scène…";
      // Call play during the user's click, without waiting for a third-party SDK.
      void audio.play().catch(() => {
        if (disposed) return;
        pause.hidden = true;
        play.textContent = "Réessayer la phrase";
        status.textContent = "Le son n’a pas pu démarrer. Clique pour réessayer.";
      });
    },
    options,
  );
  audio.addEventListener(
    "playing",
    () => {
      pause.hidden = false;
      play.textContent = "Repartir la phrase";
      status.textContent = "";
    },
    options,
  );
  audio.addEventListener(
    "ended",
    () => {
      pause.hidden = true;
      play.textContent = "Réécouter sa phrase";
      status.textContent = "Voilà. Le chef a dit ce qu’il avait à dire!";
    },
    options,
  );
  loop.addEventListener(
    "change",
    () => {
      audio.loop = loop.checked;
    },
    options,
  );
  pause.addEventListener("click", stop, options);
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && !audio.paused) stop();
    },
    options,
  );
  return () => {
    disposed = true;
    controller.abort();
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    section.remove();
  };
}
