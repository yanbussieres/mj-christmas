import "./style.css";
import "./etienne-video.css";
import { setupEtienneVideo } from "./etienne-video";
import "@hyperframes/player";
import type { HyperframesPlayer } from "@hyperframes/player";
import { setupSudokus } from "./sudoku";
import { setupAuthUI, openLogin, getCurrentUser } from "./auth-ui";
import { setupChat } from "./chat";
import { setupCheckers } from "./checkers";
import { setupMontageVoice } from "./montage-voice";
import { setupCampingGame } from "./camping-game";

const bookingUrl = "https://booking.libroreserve.com/3ac4e26121c2ae/QC017480123999/seat";

const photos = [
  {
    file: "ensemble",
    caption: "Nous, tout simplement.",
    alt: "Ensemble devant un paysage au coucher du soleil",
  },
  {
    file: "photobooth",
    caption: "Le bonheur en quatre poses.",
    alt: "Des sourires et des cœurs dans une photo de duo",
  },
  {
    file: "soleil-geante",
    caption: "Un p’tit air de vacances.",
    alt: "Montage IA : MJ géante sous le ciel bleu, avec Étienne en photobomb",
  },
  { file: "soiree", caption: "Les soirées qui font du bien.", alt: "Un souvenir de soirée à deux" },
  {
    file: "divan-complet",
    caption: "Zéro sérieux. Cent pour cent nous.",
    alt: "Une pose la tête en bas sur le divan",
  },
  {
    file: "bord-de-leau-claim",
    caption: "Juste un peu de magie.",
    alt: "MJ au bord de l’eau, avec l’autocollant CLAIM et une pioche près de ses jeans",
  },
  {
    file: "ailes",
    caption: "Des ailes pour la suite.",
    alt: "Une pose devant des ailes lumineuses",
  },
  {
    file: "quotidien",
    caption: "Les petits moments aussi.",
    alt: "Un moment tranquille à la maison",
  },
  { file: "balade", caption: "On prend le chemin long.", alt: "Une promenade en ville le soir" },
  {
    file: "improvise",
    caption: "Notre genre de pose.",
    alt: "Une pose spontanée et amusante à la maison",
  },
  {
    file: "invite-soir-melancolie",
    caption: "La virée de soir.",
    alt: "Montage IA mélancolique : une soirée pluvieuse devant le dépanneur",
  },
  { file: "baby-boy", caption: "Baby Boy", alt: "Baby Boy en chemise bleue à flamants roses" },
  { file: "invite-party", caption: "Le party continue.", alt: "Un portrait en soirée" },
];
const star =
  '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 1 2.8 7.5L23 12l-8.2 3.5L12 23l-2.8-7.5L1 12l8.2-3.5L12 1Z" fill="currentColor"/></svg>';
const lights = Array.from({ length: 24 }, (_, i) => `<i style="--i:${i}" class="bulb"></i>`).join(
  "",
);
const bikeScene = `<span class="bike-scene" role="img" aria-label="Animation IA de MJ qui pédale en ville"><img src="/photos/balade-rue.webp" alt="" /><span class="bike-rider"><span class="bike-frames"></span></span></span>`;
const photoButton = (index: number, extra = "") =>
  `<button class="polaroid ${extra}" data-photo="${index}" aria-label="Agrandir la photo : ${photos[index]!.caption}">${index === 8 ? bikeScene : `<img src="/photos/${photos[index]!.file}.webp" alt="${photos[index]!.alt}" loading="${index === 0 ? "eager" : "lazy"}" />`}${[0, 2, 7, 8].includes(index) ? `<img class="etienne-photobomb cameo-${index}" src="/animations/etienne-photo.webp" alt="Photomontage avec Étienne" loading="lazy" />` : ""}<span>${photos[index]!.caption}</span></button>`;
document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <div class="garland" aria-hidden="true">${lights}</div>
  <header class="site-header wrap">
    <a class="brand" href="#" aria-label="Le camping à MJ, accueil"><span class="brand-tree">♠</span><span>LE CAMPING À MJ<small>ÉDITION TRÈS, TRÈS FESTIVE</small></span></a>
    <nav aria-label="Navigation principale"><a href="#souvenirs">Les souvenirs</a><a href="#cadeaux">Les cadeaux</a><a href="#jeux">Les jeux</a><a href="#jasette">La jasette</a></nav>
    <button id="account-button" class="text-button">Se connecter</button>
    <details class="header-radio radio-player"><summary>♫ Radio du camping</summary><div class="header-radio-panel"><iframe class="spotify" title="Noël, Noël, Noël" data-src="https://open.spotify.com/embed/playlist/37i9dQZF1DWTEyr4JYwSa7?utm_source=generator&theme=0&locale=fr-CA" height="152" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe><a href="https://open.spotify.com/playlist/37i9dQZF1DWTEyr4JYwSa7" target="_blank" rel="noopener noreferrer">Ouvrir dans Spotify ↗</a></div></details>
  </header>
  <main id="contenu">
    <section class="hero wrap" aria-labelledby="hero-title">
      <div class="hero-copy"><p class="eyebrow">POUR TOI, MJ ${star} NOËL 2026</p><h1 id="hero-title">Joyeux Noël<br />du <em>campeur!</em></h1>
      <p class="birthday-note">… et joyeux anniv, MJ! <span aria-hidden="true">✶</span></p>
      <p class="hero-description">On sort les guirlandes, les beaux souvenirs et les cadeaux. Le camping est ouvert. Le party, lui, ne fait que commencer.</p>
      <div class="hero-actions"><a class="button red" href="#cadeaux">Déballer mes cadeaux</a><button class="text-button" id="launch-film"><span aria-hidden="true">▶</span> Faire jouer la magie</button></div>
      <p class="handwritten">Un peu de Noël. Beaucoup de nous.</p></div>
      <div class="hero-collage"><div class="sunburst" aria-hidden="true">JOYEUX<br />TOUT! ${star}</div>${photoButton(0, "hero-main")}${photoButton(1, "hero-small")}<span class="camp-sticker" aria-hidden="true">⛺<small>LE BONHEUR<br />EST ICI</small></span><span class="sparkle sparkle-one" aria-hidden="true">✧</span><span class="sparkle sparkle-two" aria-hidden="true">✳</span></div>
    </section>
    <div class="ribbon" aria-hidden="true"><span>DES GUIRLANDES ${star} DES FOUS RIRES ${star} DES CADEAUX ${star} DU BEAU MONDE ${star} DES GUIRLANDES ${star} DES FOUS RIRES ${star}</span></div>
    <section id="montage" class="film-section section-pad" aria-labelledby="film-heading"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">LE GRAND MONTAGE DE NOËL</p><h2 id="film-heading">Attache ta tuque.<br /><em>On part le party.</em></h2></div><p>Nos photos, nos petites folies et quelques surprises.<br />21 secondes de pur esprit campeur.</p></div>
      <div class="film-shell"><hyperframes-player id="christmas-film" playback-rate="2" src="/montage/index.html" width="1920" height="1080" disable-click-to-play assets-loading-ui="none" aria-label="Montage animé de Noël du campeur"></hyperframes-player><p id="film-status" role="status">Préparation du montage…</p></div>
      <div class="film-controls"><button id="film-play" class="button cream" disabled>Faire jouer le montage</button><button id="film-restart" class="text-button light" disabled>Recommencer</button><label class="scrub-label" for="film-progress">Le montage<input id="film-progress" type="range" min="0" max="21" step="0.1" value="0" disabled /></label><output id="film-time" for="film-progress">0:00 / 0:21</output></div><div id="film-voice" class="film-voice"><label><input type="checkbox" checked /> Voix d’Étienne</label><audio src="/audio/etienne-original-montage.mp3" preload="metadata"></audio><span role="status"></span></div>
    </div></section>
    <section id="souvenirs" class="memories-section wrap section-pad" aria-labelledby="memories-heading"><div class="section-heading"><div><p class="eyebrow">L’ALBUM DU CAMPING</p><h2 id="memories-heading">Notre petit <em>best of.</em></h2></div><p>Des moments ordinaires.<br />Des souvenirs pas ordinaires.</p></div><div class="photo-grid">${[
      2, 7, 8,
    ]
      .map((i) => photoButton(i))
      .join("")}</div>
      <p class="small-note cameo-note">Étienne s’invite dans nos photomontages.</p>
    </section>
    <section class="flight-section section-pad" aria-label="Le jeu des 27 ans de MJ"><div class="wrap"><div id="camping-game"></div></div></section>
    <section id="cadeaux" class="gifts-section section-pad" aria-labelledby="gifts-heading"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">SOUS LE SAPIN DU CAMPEUR</p><h2 id="gifts-heading">Deux cadeaux.<br /><em>Du temps pour toi.</em></h2></div><span class="gift-doodle" aria-hidden="true">🎁</span></div>
      <article class="gift restaurant"><div class="gift-art saison-art"><div id="etienne-video" data-poster="/animations/etienne-degustation.webp"></div></div><div class="gift-copy"><p class="eyebrow">PREMIER CADEAU</p><h3>Je t’invite<br />chez <em>Saison.</em></h3><p>Un bon repas, du temps pour jaser et le plaisir de se retrouver. Choisis la date qui te fait plaisir. Yan recevra ta demande et s’occupera de la réservation et du paiement.</p><p class="location">1380, chemin Sainte-Foy, Québec</p><form class="restaurant-form" id="restaurant-form">
<label class="full">Ton prénom<input name="name" autocomplete="given-name" value="MJ" maxlength="80" required /></label>
<label>La date souhaitée<input name="date" type="date" required /></label><label>L’heure souhaitée<input name="time" type="time" value="18:30" required /></label>
<label class="full">Un petit mot? <span class="small-note">(facultatif)</span><textarea name="message" rows="2" maxlength="1000" placeholder="Une préférence, une occasion à souligner…"></textarea></label>
<button class="button green full" type="submit">Envoyer ma date à Yan</button><p class="form-status" id="restaurant-status" role="status" aria-live="polite"></p></form>
<p class="small-note">Aucun paiement à faire ici. Yan te confirmera la réservation; l’envoi de la demande ne réserve pas encore de table.</p><a class="secondary-booking" href="${bookingUrl}" target="_blank" rel="noopener noreferrer">Voir les disponibilités chez Saison</a></div></article>
      <article class="gift revanche"><div class="gift-copy"><p class="eyebrow">DEUXIÈME CADEAU</p><h3>On se prend<br />une <em>revanche?</em></h3><p>Un cadeau de <strong>60 $ chez La Revanche Resto-pub Ludique</strong> pour manger, boire et prolonger le plaisir entre deux parties.</p><p class="gift-terms-short">Nourriture et boissons · Accès-jeux en sus<br />Sous-total minimum de 60 $</p><p class="handwritten">De la part du baby-poverty-boy 😢</p><a class="button revanche-button" href="https://www.larevanche.ca/" target="_blank" rel="noopener noreferrer">Découvrir La Revanche</a><details class="gift-details"><summary>Les détails du certificat-cadeau</summary><div><p><strong>Valeur : 60 $.</strong> Promotion valide jusqu’au 2 décembre 2027 à 20 h 14. Après cette date, le certificat conserve sa valeur d’achat de 30 $.</p><ul><li>Valide uniquement sur la nourriture et les boissons; les accès-jeux et l’achat de jeux sont exclus.</li><li>Sous-total de 60 $ ou plus, taxes en sus.</li><li>Maximum d’un code QR par personne, par visite et par facture; maximum de quatre codes QR par personne à l’achat.</li><li>Non monnayable, non transférable et non cumulable. Ne peut être jumelé à une autre offre ou promotion.</li><li>Offre exclusive à L’Antidote Mobile; le marchand ne peut pas l’offrir directement.</li><li>Présenter le certificat original sur téléphone ou sur papier à la succursale participante.</li><li>Le certificat se récupère dans le compte L’Antidote Mobile : « Mes achats », « Certificats actifs », puis « Utiliser l’offre ».</li></ul></div></details></div><div class="gift-art revanche-art" aria-hidden="true"><img class="revanche-logo" src="/branding/la-revanche.svg" alt="" loading="lazy" /><div class="dice"><span>⚄</span><span>⚂</span></div><span class="voucher-value">60<span>$</span></span><span class="art-note">À ton tour de te gâter.</span></div></article>
    </div></section>
    <section id="jeux" class="games-section section-pad" aria-labelledby="games-heading"><div class="wrap games-layout"><div class="games-copy"><p class="eyebrow">LA PAUSE SUR LA CHAISE DE CAMPING</p><h2 id="games-heading">Un p’tit sudoku<br /><em>entre deux fêtes?</em></h2></div><div id="sudoku-container"></div></div></section>
    <footer class="footer"><div class="garland footer-garland" aria-hidden="true">${lights}</div><p class="handwritten">Le meilleur reste à venir.</p><p>Joyeux Noël du campeur, MJ. Et bonne fête!</p><a href="#">Retour au sapin</a><span aria-hidden="true">⛺ ♥ 🎄</span></footer>
    <aside id="dames" class="checkers-dock" hidden><button class="chat-bubble" popovertarget="checkers-panel" aria-label="Ouvrir notre partie de dames">♛ Les dames</button><div id="checkers-panel" popover role="dialog" aria-label="Notre partie de dames"><div class="chat-panel-bar"><strong>♛ MJ contre Yan</strong><button popovertarget="checkers-panel" popovertargetaction="hide" aria-label="Réduire les dames">✕</button></div><div id="checkers-container"></div></div></aside>
    <aside id="jasette" class="chat-dock" aria-label="La jasette à trois" hidden><button id="chat-toggle" class="chat-bubble" aria-controls="chat-panel" aria-expanded="false"><span aria-hidden="true">☏</span> La jasette</button><div id="chat-panel" class="chat-panel" hidden><div class="chat-panel-bar"><strong>MJ · Yan · Et-IA-nne</strong><button id="chat-minimize" aria-label="Réduire la jasette">✕</button></div><div id="chat-container"></div></div></aside>
  </main>
  <dialog id="photo-dialog" aria-label="Album photo"><button id="photo-close" class="dialog-close" aria-label="Fermer la photo">✕</button><figure><div class="photo-stage"><img id="photo-large" alt="" /><div id="photo-bike" hidden>${bikeScene}</div><img id="photo-etienne" src="/animations/etienne-photo.webp" alt="Photomontage avec Étienne" hidden /><div class="romance-decor" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<span style="--heart-x:${i % 2 ? 85 + (i % 9) : 3 + (i % 9)}%;--heart-y:${8 + ((i * 19) % 78)}%;--heart-delay:${-i * 0.6}s">${["♥", "💕", "✧", "💘"][i % 4]}</span>`).join("")}<b class="romance-label">Baby Boy, grand romantique ♥</b></div></div><figcaption id="photo-caption"></figcaption><button type="button" id="bike-motion" class="text-button" hidden>Mettre le vélo sur pause</button><button type="button" id="romance-motion" class="text-button" hidden aria-pressed="false">Mettre les cœurs sur pause</button></figure><div class="photo-controls"><button id="photo-prev">Photo précédente</button><span id="photo-count"></span><button id="photo-next">Photo suivante</button></div></dialog>
`;

document.querySelectorAll<HTMLDetailsElement>(".radio-player").forEach((details) => {
  details.addEventListener("toggle", () => {
    const iframe = details.querySelector<HTMLIFrameElement>("iframe")!;
    if (details.open && !iframe.src) iframe.src = iframe.dataset.src!;
  });
});
const chatDock = document.querySelector<HTMLElement>("#jasette")!;
const chatPanel = document.querySelector<HTMLElement>("#chat-panel")!;
const chatToggle = document.querySelector<HTMLButtonElement>("#chat-toggle")!;
function showChat(open: boolean) {
  chatPanel.hidden = !open;
  chatToggle.setAttribute("aria-expanded", String(open));
  if (open) {
    const messages = document.querySelector<HTMLOListElement>(".chat-messages");
    if (messages) messages.scrollTop = messages.scrollHeight;
    document.querySelector<HTMLTextAreaElement>("#chat-text")?.focus();
  } else chatToggle.focus();
}
chatToggle.addEventListener("click", () => showChat(Boolean(chatPanel.hidden)));
document.querySelector("#chat-minimize")!.addEventListener("click", () => showChat(false));
chatDock.addEventListener("keydown", (event) => {
  if (event.key === "Escape") showChat(false);
});
document.querySelector('nav a[href="#jasette"]')!.addEventListener("click", (event) => {
  event.preventDefault();
  if (!getCurrentUser()) openLogin();
  else showChat(true);
});
const campingGame = setupCampingGame(document.querySelector<HTMLElement>("#camping-game")!, {
  active: false,
});
// Give the small-screen game its controls without floating launchers covering them.
new IntersectionObserver(
  ([entry]) => {
    document.documentElement.classList.toggle(
      "camping-game-in-view",
      (entry?.intersectionRatio ?? 0) > 0.5,
    );
  },
  { threshold: 0.5 },
).observe(document.querySelector("#camping-game canvas")!);
const film = document.querySelector<HyperframesPlayer>("#christmas-film")!;

const montageVoice = setupMontageVoice(film, document.querySelector<HTMLElement>("#film-voice")!);
const playButton = document.querySelector<HTMLButtonElement>("#film-play")!;
const restartButton = document.querySelector<HTMLButtonElement>("#film-restart")!;
const progress = document.querySelector<HTMLInputElement>("#film-progress")!;
const filmStatus = document.querySelector<HTMLParagraphElement>("#film-status")!;
const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
function updateFilmControls() {
  playButton.textContent = film.paused ? "Faire jouer le montage" : "Mettre sur pause";
  progress.max = String(film.duration / film.playbackRate);
  progress.value = String(film.currentTime / film.playbackRate);
  document.querySelector("#film-time")!.textContent =
    `${formatTime(film.currentTime / film.playbackRate)} / ${formatTime(film.duration / film.playbackRate)}`;
}
function filmReady() {
  // Send the rate after the composition runtime is ready to receive it.
  film.playbackRate = 2;
  playButton.disabled = false;
  restartButton.disabled = false;
  progress.disabled = false;
  filmStatus.hidden = true;
  updateFilmControls();
}
film.addEventListener("ready", filmReady);
if (film.ready) filmReady();
for (const event of ["play", "pause", "timeupdate", "ended"])
  film.addEventListener(event, updateFilmControls);
film.addEventListener("error", () => {
  filmStatus.hidden = false;
  filmStatus.textContent =
    "Le montage n’a pas pu charger. Les photos et les cadeaux sont juste en dessous.";
});
playButton.addEventListener("click", () => {
  if (film.paused) {
    if (film.currentTime >= film.duration - 0.1) film.seek(0);
    film.play();
    montageVoice.play();
  } else film.pause();
});
restartButton.addEventListener("click", () => {
  film.seek(0);
  film.play();
  montageVoice.play();
});
progress.addEventListener("input", () => {
  const wasPlaying = !film.paused;
  film.seek(Number(progress.value) * film.playbackRate);
  montageVoice.seek(Number(progress.value));
  if (wasPlaying) {
    film.play();
    montageVoice.play();
  }
  updateFilmControls();
});
document.querySelector("#launch-film")!.addEventListener("click", () => {
  document.querySelector("#montage")!.scrollIntoView({ behavior: "smooth" });
  if (film.ready) {
    film.seek(0);
    film.play();
    montageVoice.play();
  } else film.addEventListener("ready", () => film.play(), { once: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && film.ready) film.pause();
});

const dialog = document.querySelector<HTMLDialogElement>("#photo-dialog")!;
let activePhoto = 0;
const romanceMotion = document.querySelector<HTMLButtonElement>("#romance-motion")!;
romanceMotion.addEventListener("click", () => {
  const paused = dialog.classList.toggle("romance-paused");
  romanceMotion.setAttribute("aria-pressed", String(paused));
  romanceMotion.textContent = paused ? "Faire flotter les cœurs" : "Mettre les cœurs sur pause";
});
document.querySelector<HTMLButtonElement>("#bike-motion")!.addEventListener("click", (event) => {
  const paused = dialog.classList.toggle("bike-paused");
  (event.currentTarget as HTMLButtonElement).textContent = paused
    ? "Faire pédaler MJ"
    : "Mettre le vélo sur pause";
});
function showPhoto(index: number) {
  activePhoto = (index + photos.length) % photos.length;
  const photo = photos[activePhoto]!;
  const romantic = photo.file === "baby-boy";
  dialog.classList.toggle("photo-cycling", activePhoto === 8);
  document.querySelector<HTMLElement>("#photo-bike")!.hidden = activePhoto !== 8;
  document.querySelector<HTMLButtonElement>("#bike-motion")!.hidden = activePhoto !== 8;
  dialog.classList.toggle("photo-giant", activePhoto === 2);
  document.querySelector<HTMLImageElement>("#photo-etienne")!.hidden = activePhoto !== 2;
  dialog.classList.toggle("photo-romance", romantic);
  document.querySelector<HTMLButtonElement>("#romance-motion")!.hidden = !romantic;
  const image = document.querySelector<HTMLImageElement>("#photo-large")!;
  image.src = `/photos/${photo.file}.webp`;
  image.alt = photo.alt;
  image.hidden = activePhoto === 8;
  document.querySelector("#photo-caption")!.textContent = photo.caption;
  document.querySelector("#photo-count")!.textContent = `${activePhoto + 1} / ${photos.length}`;
}
document.querySelectorAll<HTMLButtonElement>("[data-photo]").forEach((button) =>
  button.addEventListener("click", () => {
    showPhoto(Number(button.dataset.photo));
    dialog.showModal();
  }),
);
document.querySelector("#photo-close")!.addEventListener("click", () => dialog.close());
document.querySelector("#photo-prev")!.addEventListener("click", () => showPhoto(activePhoto - 1));
document.querySelector("#photo-next")!.addEventListener("click", () => showPhoto(activePhoto + 1));
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") showPhoto(activePhoto - 1);
  if (event.key === "ArrowRight") showPhoto(activePhoto + 1);
});
const checkers = setupCheckers(document.querySelector<HTMLElement>("#checkers-container")!);
let cleanupSudoku: (() => void) | undefined;
let cleanupChat: (() => void) | undefined;
let cleanupVideo: (() => void) | undefined;
let activeUserId: string | undefined;
setupAuthUI({
  onSessionChange(user) {
    if (activeUserId === user?.id) return;
    cleanupSudoku?.();
    cleanupChat?.();
    cleanupVideo?.();
    activeUserId = user?.id;
    chatDock.hidden = !user;
    document.querySelector<HTMLElement>("#dames")!.hidden = !user;
    if (!user) document.querySelector<HTMLElement>("#checkers-panel")!.hidePopover();
    if (!user) {
      chatPanel.hidden = true;
      chatToggle.setAttribute("aria-expanded", "false");
    }
    checkers.setUser(user);
    campingGame.setActive(Boolean(user));
    if (user) {
      cleanupVideo = setupEtienneVideo(document.querySelector<HTMLElement>("#etienne-video")!);
      cleanupSudoku = setupSudokus(
        document.querySelector<HTMLDivElement>("#sudoku-container")!,
        user.id,
      );
      cleanupChat = setupChat(document.querySelector<HTMLDivElement>("#chat-container")!, user.id);
    } else {
      film.pause();
    }
  },
});

const restaurantForm = document.querySelector<HTMLFormElement>("#restaurant-form")!;
const dateInput = restaurantForm.elements.namedItem("date") as HTMLInputElement;
const todayInQuebec = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
dateInput.min = todayInQuebec;
let requestId = crypto.randomUUID();
restaurantForm.addEventListener("input", () => {
  requestId = crypto.randomUUID();
});
restaurantForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!getCurrentUser()) {
    openLogin();
    return;
  }
  const submit = restaurantForm.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const status = document.querySelector<HTMLParagraphElement>("#restaurant-status")!;
  const data = new FormData(restaurantForm);
  submit.disabled = true;
  submit.textContent = "Envoi en cours…";
  status.textContent = "";
  try {
    const response = await fetch("/api/restaurant-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.get("name"),
        date: data.get("date"),
        time: data.get("time"),
        message: data.get("message"),
        requestId,
      }),
    });
    const result = (await response.json()) as { error?: string; status?: string; message?: string };
    if (!response.ok)
      throw new Error(result.error || "L’envoi n’a pas fonctionné. Réessaie dans un instant.");
    if (result.status !== "sent") {
      status.textContent =
        result.message ||
        "Ta demande est enregistrée, mais l’envoi du courriel n’est pas encore confirmé. Ne renvoie pas une nouvelle demande.";
      submit.textContent = "Vérifier l’envoi";
      return;
    }
    status.textContent =
      "Ta demande a été envoyée à Yan! Il te confirmera la réservation. Tu n’as rien à payer ici.";
    submit.textContent = "Demande envoyée";
  } catch (error) {
    status.textContent =
      error instanceof Error
        ? error.message
        : "L’envoi n’a pas fonctionné. Réessaie dans un instant.";
    submit.textContent = "Réessayer l’envoi";
  } finally {
    submit.disabled = false;
  }
});
