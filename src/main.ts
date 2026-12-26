import "./style.css";
import { bookingPath } from "../shared/booking";
import "./etienne-video.css";
import { setupEtienneVideo } from "./etienne-video";
import "@hyperframes/player";
import type { HyperframesPlayer } from "@hyperframes/player";
import { setupSudokus } from "./sudoku";
import { setupAuthUI, openLogin, getCurrentUser } from "./auth-ui";
import { setupChat } from "./chat";
import { setupActivityNotifications } from "./activity-notifications";
import { setupCheckers } from "./checkers";
import { setupMontageVoice } from "./montage-voice";
import { setupCampingGame } from "./camping-game";
import { setupBirthdayGuest } from "./birthday-guest";
import { setupRestaurant } from "./restaurant";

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
const activitySettings = `<div class="activity-settings"><button type="button" class="activity-permission">🔔 Activer les alertes</button><small role="status"></small></div>`;
const photoButton = (index: number, extra = "") =>
  `<button class="polaroid ${extra}" data-photo="${index}" aria-label="Agrandir la photo : ${photos[index]!.caption}">${index === 8 ? bikeScene : `<img src="/photos/${photos[index]!.file}.webp" alt="${photos[index]!.alt}" loading="${index === 0 ? "eager" : "lazy"}" />`}${[0, 2, 7, 8].includes(index) ? `<img class="etienne-photobomb cameo-${index}" src="/animations/etienne-photo.webp" alt="Photomontage avec Étienne" loading="lazy" />` : ""}<span>${photos[index]!.caption}</span></button>`;
document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <a class="skip-link" href="#contenu">Aller au contenu</a>
  <div class="garland" aria-hidden="true">${lights}</div>
  <header class="site-header wrap">
    <a class="brand" href="/" aria-label="Le camping à MJ, accueil"><span class="brand-tree">♠</span><span>LE CAMPING À MJ<small>ÉDITION TRÈS, TRÈS FESTIVE</small></span></a>
    <nav aria-label="Navigation principale"><a href="/#montage">Les souvenirs</a><a href="/#cadeaux">Les cadeaux</a><a href="/#jeux">Les jeux</a><a href="#jasette">La jasette</a>
      <a href="${bookingPath}" data-booking hidden><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></svg>Rendez-vous</a>
    </nav>
    <button id="account-button" class="text-button">Se connecter</button>
    <details class="header-radio radio-player"><summary>♫ Radio du camping</summary><div class="header-radio-panel"><strong>Noël en continu 🎄</strong><p>Fréquence 3+ Xmas · Gratuit, sans compte.</p><audio id="camping-radio" controls preload="none" aria-label="Radio de Noël en direct" src="https://stream.frequence3.net/frequence3plus-19.aac"></audio><p id="radio-status" role="status">Appuie sur lecture pour lancer le direct.</p><a href="https://www.frequence3.com/les-radios-frequence-3/xmas/" target="_blank" rel="noopener noreferrer">Ouvrir la station ↗</a></div></details>
  </header>
  <main id="contenu">
    <section class="booking wrap" aria-labelledby="bk-title" hidden></section>
    <div id="home-page">
    <section class="hero wrap" aria-labelledby="hero-title">
      <div class="hero-copy"><p class="eyebrow">POUR TOI, MJ ${star} NOËL 2026</p><h1 id="hero-title">Joyeux Noël<br />du <em>campeur!</em></h1>
      <p class="birthday-note">… et joyeux anniv, MJ! <span aria-hidden="true">✶</span></p><div id="birthday-guest"></div>
      <p class="hero-description">On sort les guirlandes, les beaux souvenirs et les cadeaux. Le camping est ouvert. Le party, lui, ne fait que commencer.</p>
      <div class="hero-actions"><a class="button red" href="#cadeaux">Déballer mes cadeaux</a><a class="text-button" href="${bookingPath}" data-booking hidden>Prendre rendez-vous</a></div>
      <p class="handwritten">Un peu de Noël. Beaucoup de nous.</p></div>
      <div class="hero-collage"><div class="sunburst" aria-hidden="true">JOYEUX<br />TOUT! ${star}</div>${photoButton(0, "hero-main")}${photoButton(1, "hero-small")}<span class="camp-sticker" aria-hidden="true">⛺<small>LE BONHEUR<br />EST ICI</small></span><span class="sparkle sparkle-one" aria-hidden="true">✧</span><span class="sparkle sparkle-two" aria-hidden="true">✳</span></div>
    </section>
    <div class="ribbon" aria-hidden="true"><span>DES GUIRLANDES ${star} DES FOUS RIRES ${star} DES CADEAUX ${star} DU BEAU MONDE ${star} DES GUIRLANDES ${star} DES FOUS RIRES ${star}</span></div>
    <section id="montage" class="film-section section-pad" aria-labelledby="film-heading"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">LE GRAND MONTAGE DE NOËL</p><h2 id="film-heading">Attache ta tuque.<br /><em>On part le party.</em></h2></div><p>Nos photos, nos petites folies et quelques surprises.<br />21 secondes de pur esprit campeur.</p></div>
      <div class="film-shell"><hyperframes-player id="christmas-film" playback-rate="2" src="/montage/index.html" width="1920" height="1080" disable-click-to-play assets-loading-ui="none" aria-label="Montage animé de Noël du campeur"></hyperframes-player><p id="film-status" role="status">Préparation du montage…</p></div>
      <div class="film-controls"><button id="film-play" class="button cream" disabled>Faire jouer le montage</button><button id="film-restart" class="text-button light" disabled>Recommencer</button><label class="scrub-label" for="film-progress">Le montage<input id="film-progress" type="range" min="0" max="21" step="0.1" value="0" disabled /></label><output id="film-time" for="film-progress">0:00 / 0:21</output></div><div id="film-voice" class="film-voice"><label><input type="checkbox" checked /> Voix d’Étienne</label><audio src="/audio/etienne-original-montage.mp3" preload="metadata"></audio><span role="status"></span></div>
    </div></section>
    <section class="flight-section section-pad" aria-label="Le jeu des 27 ans de MJ"><div class="wrap"><div id="camping-game"></div></div></section>
    <section id="cadeaux" class="gifts-section section-pad" aria-labelledby="gifts-heading"><div class="wrap"><div class="section-heading"><div><p class="eyebrow">SOUS LE SAPIN DU CAMPEUR</p><h2 id="gifts-heading">Deux cadeaux.<br /><em>Du temps pour toi.</em></h2></div><span class="gift-doodle" aria-hidden="true">🎁</span></div>
      <article class="gift restaurant"><div class="gift-art saison-art"><div id="etienne-video" data-poster="/animations/etienne-degustation.webp"></div></div><div class="gift-copy"><p class="eyebrow">PREMIER CADEAU</p><h3>Je t’invite<br />chez <em>Saison.</em></h3><p>Un bon repas, du temps pour jaser et le plaisir de se retrouver. Choisis la date qui te fait plaisir. Yan recevra ta demande et s’occupera de la réservation et du paiement.</p><p class="location">1380, chemin Sainte-Foy, Québec</p><form class="restaurant-form" id="restaurant-form">
<label class="full">Ton prénom<input name="name" autocomplete="given-name" value="MJ" maxlength="80" required /></label>
<label>La date souhaitée<input name="date" type="date" required /></label><label>L’heure souhaitée<input name="time" type="time" value="18:30" required /><small>Heure de Québec</small></label>
<label class="full">Un petit mot? <span class="small-note">(facultatif)</span><textarea name="message" rows="2" maxlength="1000" placeholder="Une préférence, une occasion à souligner…"></textarea></label>
<button class="button green full" type="submit">Envoyer ma date à Yan</button><p class="form-status" id="restaurant-status" role="status" aria-live="polite"></p></form>
<p class="small-note">Aucun paiement à faire ici. Yan te confirmera la réservation; l’envoi de la demande ne réserve pas encore de table.</p><a class="secondary-booking" href="${bookingUrl}" target="_blank" rel="noopener noreferrer">Voir les disponibilités chez Saison</a></div></article>
      <article class="gift revanche"><div class="gift-copy"><p class="eyebrow">DEUXIÈME CADEAU</p><h3>On se prend<br />une <em>revanche?</em></h3><p>Un cadeau de <strong>60 $ chez La Revanche Resto-pub Ludique</strong> pour manger, boire et prolonger le plaisir entre deux parties.</p><p class="handwritten">De la part du baby-poverty-boy 😢</p><a class="button revanche-button" href="https://www.larevanche.ca/" target="_blank" rel="noopener noreferrer">Découvrir La Revanche</a></div><div class="gift-art revanche-art" aria-hidden="true"><img class="revanche-logo" src="/branding/la-revanche.svg" alt="" loading="lazy" /><div class="dice"><span>⚄</span><span>⚂</span></div><span class="voucher-value">60<span>$</span></span><span class="art-note">À ton tour de te gâter.</span></div></article>
    </div></section>
    <section id="jeux" class="games-section section-pad" aria-labelledby="games-heading"><div class="wrap games-layout"><div class="games-copy"><p class="eyebrow">LA PAUSE SUR LA CHAISE DE CAMPING</p><h2 id="games-heading">Un p’tit sudoku<br /><em>entre deux fêtes?</em></h2></div><div id="sudoku-container"></div></div></section>
    <footer class="footer"><div class="garland footer-garland" aria-hidden="true">${lights}</div><p class="handwritten">Le meilleur reste à venir.</p><p>Joyeux Noël du campeur, MJ. Et bonne fête!</p><a href="#">Retour au sapin</a><span aria-hidden="true">⛺ ♥ 🎄</span></footer>
    </div>
    <aside id="dames" class="checkers-dock" hidden><button class="chat-bubble" popovertarget="checkers-panel" aria-label="Ouvrir notre partie de dames">♛ Les dames</button><div id="checkers-panel" popover role="dialog" aria-label="Notre partie de dames"><div class="chat-panel-bar"><strong>♛ MJ contre Yan</strong><button popovertarget="checkers-panel" popovertargetaction="hide" aria-label="Réduire les dames">✕</button></div>${activitySettings}<div id="checkers-container"></div></div></aside>
    <aside id="jasette" class="chat-dock" aria-label="La jasette à trois" hidden>
      <button id="chat-toggle" class="chat-bubble" aria-controls="chat-panel" aria-expanded="false" aria-describedby="chat-people">
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21.5 11.25c0 4.8-4.25 8.5-9.5 8.5a11 11 0 0 1-4-.75l-5 2 1.45-4.6A7.8 7.8 0 0 1 2.5 11.25c0-4.8 4.25-8.5 9.5-8.5s9.5 3.7 9.5 8.5Z"/>
          <path d="M8 11.25h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.6"/>
        </svg>
        <span>La jasette<span id="chat-people"></span></span>
      </button>
      <div id="chat-panel" class="chat-panel" role="dialog" aria-labelledby="chat-title" hidden>
        <div class="chat-panel-bar">
          <div>
            <strong id="chat-title">La jasette</strong>
            <p class="chat-connection" role="status"></p>
          </div>
          <details class="chat-settings">
            <summary>
              <span>Réglages</span>
              <span>Retour</span>
            </summary>
            <div class="chat-options">
              ${activitySettings}
              <div class="chat-voice"></div>
              <details class="chat-chef-sources"><summary>À propos d’Et-IA-nne</summary><p>Et-IA-nne est un personnage fictif inspiré de contenus culinaires publics. Il ne représente ni Étienne Nadeau ni ses restaurants. Une IA peut se tromper. Ses idées ne sont pas des recettes ou des propos officiels. <a href="https://linktr.ee/etienne.nadeauu" target="_blank" rel="noopener noreferrer">Profil public</a> · <a href="https://etiennenadeau.gronda.com/" target="_blank" rel="noopener noreferrer">cuisine et publications</a> · <a href="https://asginfluence.com/etiennenadeau" target="_blank" rel="noopener noreferrer">présentation publique</a>.</p></details>
            </div>
          </details>
          <button id="chat-minimize" aria-label="Réduire la jasette">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div id="chat-container"></div>
      </div>
    </aside>
  </main>
  <dialog id="photo-dialog" aria-label="Album photo"><button id="photo-close" class="dialog-close" aria-label="Fermer la photo">✕</button><figure><div class="photo-stage"><img id="photo-large" alt="" /><div id="photo-bike" hidden>${bikeScene}</div><img id="photo-etienne" src="/animations/etienne-photo.webp" alt="Photomontage avec Étienne" hidden /><div class="romance-decor" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<span style="--heart-x:${i % 2 ? 85 + (i % 9) : 3 + (i % 9)}%;--heart-y:${8 + ((i * 19) % 78)}%;--heart-delay:${-i * 0.6}s">${["♥", "💕", "✧", "💘"][i % 4]}</span>`).join("")}<b class="romance-label">Baby Boy, grand romantique ♥</b></div></div><figcaption id="photo-caption"></figcaption><button type="button" id="bike-motion" class="text-button" hidden>Mettre le vélo sur pause</button></figure><div class="photo-controls"><button id="photo-prev">Photo précédente</button><span id="photo-count"></span><button id="photo-next">Photo suivante</button></div></dialog>
`;

const birthdayGuest = setupBirthdayGuest(document.querySelector<HTMLElement>("#birthday-guest")!);

const radio = document.querySelector<HTMLAudioElement>("#camping-radio")!;
radio.addEventListener("error", () => {
  document.querySelector("#radio-status")!.textContent =
    "Le direct est indisponible. Réessaie ou ouvre la station.";
});
radio.addEventListener("playing", () => {
  document.querySelector("#radio-status")!.textContent = "En direct · Fréquence 3+ Xmas";
});
const chatDock = document.querySelector<HTMLElement>("#jasette")!;
const chatPanel = document.querySelector<HTMLElement>("#chat-panel")!;
const chatSettings = chatPanel.querySelector<HTMLDetailsElement>(".chat-settings")!;
const chatToggle = document.querySelector<HTMLButtonElement>("#chat-toggle")!;
const checkersPanel = document.querySelector<HTMLElement>("#checkers-panel")!;
const smallTouchScreen = window.matchMedia(
  "(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 600px)",
);
let stopChatViewport: (() => void) | undefined;
let chatScroll: { list: HTMLOListElement; top: number; atBottom: boolean } | undefined;
const isAtBottom = (list: HTMLElement) =>
  list.scrollHeight - list.scrollTop - list.clientHeight < 100;
// Keeps the open chat inside the visible area, on-screen keyboard included (see chat.css).
function trackChatViewport(list: HTMLOListElement | null) {
  const viewport = window.visualViewport;
  const controller = new AbortController();
  const { signal } = controller;
  let frame = 0;
  let atBottom = !list || isAtBottom(list);
  // The list size last handled by the observer.
  let listWidth = list?.clientWidth;
  let listHeight = list?.clientHeight;
  // Keep the latest messages in view when the list is resized.
  const observer = new ResizeObserver(() => {
    if (!list) return;
    listWidth = list.clientWidth;
    listHeight = list.clientHeight;
    if (atBottom) list.scrollTop = list.scrollHeight;
  });
  if (list) {
    observer.observe(list);
    list.addEventListener(
      "scroll",
      () => {
        // WebKit can fire scroll during a resize, before the observer runs. That is not the user scrolling.
        if (list.clientWidth !== listWidth || list.clientHeight !== listHeight) return;
        atBottom = isAtBottom(list);
      },
      { signal, passive: true },
    );
  }
  const clear = () => {
    chatDock.style.removeProperty("--chat-vv-top");
    chatDock.style.removeProperty("--chat-vv-height");
    delete chatDock.dataset.keyboard;
  };
  const apply = () => {
    frame = 0;
    // Pinch zoom stays native: following a zoomed viewport would cancel it.
    if (!viewport || viewport.scale > 1.05) {
      clear();
      return;
    }
    chatDock.style.setProperty("--chat-vv-top", `${viewport.offsetTop}px`);
    chatDock.style.setProperty("--chat-vv-height", `${viewport.height}px`);
    chatDock.dataset.keyboard = String(
      viewport.height < 220 || document.documentElement.clientHeight - viewport.height > 150,
    );
  };
  const schedule = () => {
    frame ||= requestAnimationFrame(apply);
  };
  viewport?.addEventListener("resize", schedule, { signal });
  viewport?.addEventListener("scroll", schedule, { signal });
  apply();
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
    observer.disconnect();
    clear();
  };
}
const activity = setupActivityNotifications({
  chatButton: chatToggle,
  checkersButton: document.querySelector<HTMLButtonElement>("#dames > button")!,
  isOpen(channel) {
    if (channel === "checkers") return checkersPanel.matches(":popover-open");
    const list = document.querySelector<HTMLOListElement>(".chat-messages");
    return !chatPanel.hidden && !chatSettings.open && (!list || isAtBottom(list));
  },
  open(channel) {
    if (channel === "chat") showChat(true);
    else checkersPanel.showPopover();
  },
});
checkersPanel.addEventListener("toggle", () => {
  if (checkersPanel.matches(":popover-open")) {
    closeChatPanel();
    activity.markRead("checkers");
  }
});
function closeChatPanel() {
  const list = chatPanel.querySelector<HTMLOListElement>(".chat-messages");
  // A hidden list loses its scroll position, so remember it while it is still shown.
  if (list && !chatPanel.hidden)
    chatScroll = { list, top: list.scrollTop, atBottom: isAtBottom(list) };
  stopChatViewport?.();
  stopChatViewport = undefined;
  chatSettings.open = false;
  chatPanel.hidden = true;
  chatToggle.setAttribute("aria-expanded", "false");
}
function showChat(open: boolean) {
  if (!open) {
    closeChatPanel();
    chatToggle.focus();
    return;
  }
  chatSettings.open = false;
  const wasHidden = chatPanel.hidden;
  chatPanel.hidden = false;
  chatToggle.setAttribute("aria-expanded", "true");
  checkersPanel.hidePopover();
  const list = chatPanel.querySelector<HTMLOListElement>(".chat-messages");
  if (list) {
    const saved = wasHidden && chatScroll?.list === list ? chatScroll : undefined;
    list.scrollTop = saved && !saved.atBottom ? saved.top : list.scrollHeight;
  }
  stopChatViewport?.();
  stopChatViewport = trackChatViewport(list);
  // Focusing the message box on a small touch screen would pop the keyboard.
  const target = smallTouchScreen.matches ? "#chat-minimize" : "#chat-text";
  chatPanel.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  activity.markRead("chat");
}
chatToggle.addEventListener("click", () => showChat(Boolean(chatPanel.hidden)));
document.querySelector("#chat-minimize")!.addEventListener("click", () => showChat(false));
chatSettings.addEventListener("toggle", () => {
  if (!chatSettings.open && !chatPanel.hidden) activity.markRead("chat");
});
chatDock.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (chatSettings.open) {
    chatSettings.open = false;
    chatSettings.querySelector("summary")!.focus();
  } else showChat(false);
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
document.addEventListener("visibilitychange", () => {
  if (document.hidden && film.ready) film.pause();
});

const dialog = document.querySelector<HTMLDialogElement>("#photo-dialog")!;
let activePhoto = 0;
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
const checkers = setupCheckers(
  document.querySelector<HTMLElement>("#checkers-container")!,
  (game, player) => activity.checkersState(game, player),
);
let cleanupSudoku: (() => void) | undefined;
let cleanupChat: (() => void) | undefined;
let cleanupVideo: (() => void) | undefined;
let activeUserId: string | undefined;
const restaurant = setupRestaurant(document.querySelector<HTMLFormElement>("#restaurant-form")!);
setupAuthUI({
  onSessionChange(user) {
    if (activeUserId === user?.id) return;
    restaurant.reset();
    closeChatPanel();
    chatScroll = undefined;
    cleanupSudoku?.();
    cleanupChat?.();
    cleanupVideo?.();
    activeUserId = user?.id;
    activity.setUser(user?.id);
    chatDock.hidden = !user;
    document.querySelector<HTMLElement>("#dames")!.hidden = !user;
    if (!user) document.querySelector<HTMLElement>("#checkers-panel")!.hidePopover();
    checkers.setUser(user);
    campingGame.setActive(Boolean(user));
    if (user) {
      cleanupVideo = setupEtienneVideo(document.querySelector<HTMLElement>("#etienne-video")!);
      cleanupSudoku = setupSudokus(
        document.querySelector<HTMLDivElement>("#sudoku-container")!,
        user.id,
      );
      cleanupChat = setupChat(chatPanel, user.id, {
        messages: (messages, history) => activity.chatMessages(messages, history),
        read: () => activity.markRead("chat"),
      });
      if (location.hash === "#jasette") showChat(true);
      if (location.hash === "#dames") checkersPanel.showPopover();
    } else {
      birthdayGuest.stop();
      radio.pause();
      film.pause();
    }
  },
});
