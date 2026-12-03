// Official player API: https://developers.facebook.com/docs/plugins/embedded-video-player/api/
// No SDK declarations are installed in this project; this is its narrow, documented surface.
type PlayerEvent = "startedPlaying" | "paused" | "finishedPlaying" | "error";
interface FacebookVideo {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  unmute(): void;
  getCurrentPosition(): number;
  subscribe(event: PlayerEvent, listener: () => void): { release(event: PlayerEvent): void };
}
interface ReadyMessage {
  type: string;
  id: string;
  instance: FacebookVideo;
}
interface FacebookSdk {
  init(options: { xfbml: boolean; version: string }): void;
  Event: {
    subscribe(event: "xfbml.ready", listener: (message: ReadyMessage) => void): void;
    unsubscribe(event: "xfbml.ready", listener: (message: ReadyMessage) => void): void;
  };
  XFBML: { parse(element: HTMLElement): void };
}

const VIDEO_URL = "https://www.facebook.com/reel/1665157101760038/";
const START_SECONDS = 56.4;
// The sentence ends with the video itself at 57.833 s. Use finishedPlaying rather
// than a timer: the SDK's position updates are too coarse for a reliable end cut.
const SDK_URL = "https://connect.facebook.net/fr_CA/sdk.js";
let sdkPromise: Promise<FacebookSdk> | undefined;

function currentSdk(): FacebookSdk | undefined {
  return (window as Window & { FB?: FacebookSdk }).FB;
}

function loadSdk(): Promise<FacebookSdk> {
  if (!document.getElementById("fb-root")) {
    const root = document.createElement("div");
    root.id = "fb-root";
    document.body.appendChild(root);
  }
  const existing = currentSdk();
  if (existing) return Promise.resolve(existing);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<FacebookSdk>((resolve, reject) => {
    const previous = document.querySelector<HTMLScriptElement>(
      'script[src*="connect.facebook.net/"][src$="sdk.js"]',
    );
    const script = previous ?? document.createElement("script");
    let timer = 0;
    const clear = () => {
      window.clearTimeout(timer);
      script.removeEventListener("load", loaded);
      script.removeEventListener("error", failed);
    };
    const failed = () => {
      clear();
      if (!previous) script.remove();
      reject(new Error("Le lecteur Facebook n’a pas pu être chargé."));
    };
    const loaded = () => {
      const sdk = currentSdk();
      if (!sdk) return failed();
      clear();
      try {
        // Do not reinitialize a SDK owned by another component.
        if (!previous) sdk.init({ xfbml: false, version: "v24.0" });
        resolve(sdk);
      } catch {
        failed();
      }
    };
    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", failed, { once: true });
    timer = window.setTimeout(failed, 15_000);
    if (!previous) {
      script.src = SDK_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  }).catch((error: unknown) => {
    sdkPromise = undefined;
    throw error;
  });
  return sdkPromise;
}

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
    <div class="etienne-video__player" hidden></div>
    <div class="etienne-video__actions">
      <button class="etienne-video__play" type="button">Charger sa phrase</button>
      <button class="etienne-video__pause" type="button" hidden>Pause</button>
      <label class="etienne-video__loop"><input type="checkbox"> Encore en boucle</label>
    </div>
    <p class="etienne-video__status" role="status" aria-live="polite">La vidéo et le son attendent ton clic.</p>
    <a class="etienne-video__source" href="${VIDEO_URL}" target="_blank" rel="noopener noreferrer">Voir la vidéo originale sur Facebook ↗</a>
  `;
  const play = section.querySelector<HTMLButtonElement>(".etienne-video__play")!;
  const pause = section.querySelector<HTMLButtonElement>(".etienne-video__pause")!;
  const loop = section.querySelector<HTMLInputElement>("input")!;
  const status = section.querySelector<HTMLElement>(".etienne-video__status")!;
  const poster = section.querySelector<HTMLElement>(".etienne-video__poster")!;
  const mount = section.querySelector<HTMLElement>(".etienne-video__player")!;
  const source = section.querySelector<HTMLAnchorElement>(".etienne-video__source")!;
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

  const id = `mj-chef-${crypto.randomUUID()}`;
  const controller = new AbortController();
  const subscriptions: Array<() => void> = [];
  let player: FacebookVideo | undefined;
  let sdk: FacebookSdk | undefined;
  let disposed = false;
  let loading = false;
  let played = false;
  let pendingPlay = false;
  let readyTimer = 0;
  let playTimer = 0;

  function reportFailure() {
    if (disposed) return;
    loading = false;
    pendingPlay = false;
    window.clearTimeout(readyTimer);
    window.clearTimeout(playTimer);
    play.disabled = false;
    play.textContent = player ? "Réessayer la phrase" : "Réessayer le lecteur";
    status.textContent =
      "Le lecteur est bloqué ou indisponible. Tu peux ouvrir la vidéo originale sur Facebook.";
    source.classList.add("etienne-video__source--fallback");
  }

  function stop() {
    pendingPlay = false;
    window.clearTimeout(playTimer);
    player?.pause();
    pause.hidden = true;
    play.textContent = "Réécouter sa phrase";
    status.textContent = "La réplique est en pause.";
  }

  function playPhrase() {
    if (!player || disposed) return;
    pendingPlay = true;
    window.clearTimeout(playTimer);
    try {
      player.seek(START_SECONDS);
      player.unmute();
      player.play();
      pause.hidden = false;
      status.textContent = "Si rien ne démarre, touche le bouton de lecture dans la vidéo.";
      // A browser may require a gesture inside the cross-origin player itself.
      playTimer = window.setTimeout(() => {
        if (!disposed && pendingPlay) {
          status.textContent =
            "Touche directement la vidéo pour lancer sa phrase avec le son. Sinon, ouvre le lien Facebook juste en dessous.";
        }
      }, 2_000);
    } catch {
      reportFailure();
    }
  }

  function onReady(message: ReadyMessage) {
    if (disposed || message.type !== "video" || message.id !== id || player) return;
    window.clearTimeout(readyTimer);
    loading = false;
    player = message.instance;
    const subscribe = (event: PlayerEvent, listener: () => void) => {
      const subscription = message.instance.subscribe(event, listener);
      subscriptions.push(() => subscription.release(event));
    };
    subscribe("startedPlaying", () => {
      if (disposed) return;
      if (document.hidden) return stop();
      played = true;
      pendingPlay = false;
      window.clearTimeout(playTimer);
      // This also catches the user's first click on Facebook's own play control.
      if (message.instance.getCurrentPosition() < START_SECONDS - 0.3) {
        message.instance.seek(START_SECONDS);
      }
      pause.hidden = false;
      play.textContent = "Repartir la phrase";
      status.textContent = "La vraie réplique du chef, dans sa vidéo originale.";
    });
    subscribe("paused", () => {
      pause.hidden = true;
    });
    subscribe("finishedPlaying", () => {
      if (disposed) return;
      if (loop.checked && played && !document.hidden) {
        playPhrase();
      } else {
        pause.hidden = true;
        play.textContent = "Réécouter sa phrase";
        status.textContent = "Voilà. Le chef a dit ce qu’il avait à dire!";
      }
    });
    subscribe("error", reportFailure);
    play.disabled = false;
    play.textContent = "Écouter sa phrase";
    status.textContent =
      "Prêt! Clique sur « Écouter sa phrase ». Si ton navigateur le demande, touche ensuite la vidéo.";
    try {
      player.seek(START_SECONDS);
    } catch {
      reportFailure();
    }
  }

  async function loadPlayer() {
    if (loading || disposed) return;
    loading = true;
    play.disabled = true;
    status.textContent = "Le chef entre en scène…";
    source.classList.remove("etienne-video__source--fallback");
    try {
      sdk = await loadSdk();
      if (disposed) return;
      sdk.Event.unsubscribe("xfbml.ready", onReady);
      sdk.Event.subscribe("xfbml.ready", onReady);
      const video = document.createElement("div");
      video.id = id;
      video.className = "fb-video";
      video.dataset.href = VIDEO_URL;
      video.dataset.width = "400";
      video.dataset.showText = "false";
      video.dataset.autoplay = "false";
      mount.replaceChildren(video);
      mount.hidden = false;
      poster.hidden = true;
      readyTimer = window.setTimeout(reportFailure, 15_000);
      sdk.XFBML.parse(mount);
    } catch {
      reportFailure();
    }
  }

  play.addEventListener(
    "click",
    () => {
      if (player) playPhrase();
      else void loadPlayer();
    },
    { signal: controller.signal },
  );
  pause.addEventListener("click", stop, { signal: controller.signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && player) stop();
    },
    { signal: controller.signal },
  );

  return () => {
    disposed = true;
    controller.abort();
    window.clearTimeout(readyTimer);
    window.clearTimeout(playTimer);
    sdk?.Event.unsubscribe("xfbml.ready", onReady);
    for (const release of subscriptions) release();
    try {
      player?.pause();
    } catch {
      /* The provider may already have removed its frame. */
    }
    section.remove();
  };
}
