import "./camping-game.css";

type GamePhase = "ready" | "playing" | "paused" | "won" | "lost";
type Candle = { x: number; y: number; speed: number };
const WIDTH = 960;
const HEIGHT = 560;
const GOAL = 27;
const MAX_MISSED = 37;
const BEST_KEY = "camping-mj-27-hard-best-seconds-v2";
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** A dependency-free birthday game. Session changes should call setActive(). */
export function setupCampingGame(container: HTMLElement, options: { active?: boolean } = {}) {
  container.innerHTML = `<div class="camping-game"><div class="camping-game-heading"><div><p class="camping-game-eyebrow">3 décembre · c’est ta fête!</p><h3>MJ s’envole vers ses 27 ans!</h3><p>Attrape <strong>27 bougies</strong> pour faire un vœu. Trois vagues : les bougies accélèrent après chaque série de 9. À la <strong>38e bougie échappée</strong>, la partie est terminée!</p></div><span class="camping-game-birthday" aria-hidden="true">27<span>ans!</span></span></div><div class="camping-game-hud"><span><strong class="camping-game-score">0</strong> / 27 bougies</span><span class="camping-game-misses">Échappées : <strong class="camping-game-missed">0</strong> / 37</span><span class="camping-game-wave">Vague 1 / 3</span><span>Temps <b class="camping-game-clock">0:00</b></span><span class="camping-game-best">Ton premier record t’attend.</span></div><progress class="camping-game-progress" max="27" value="0" aria-label="Bougies ramassées sur 27"></progress><div class="camping-game-stage"><canvas tabindex="0" width="960" height="560" aria-label="Déplace MJ avec les flèches gauche et droite, ou glisse ton doigt sur le jeu pour attraper les bougies."></canvas><div class="camping-game-overlay"><p class="camping-game-overlay-title">Un vœu à la fois.</p><p class="camping-game-overlay-copy">27 bougies. Un petit vol. Une grande fête.</p></div></div><div class="camping-game-controls"><div class="camping-game-main-controls"><button class="camping-game-start" type="button" disabled>Chargement du camping…</button><button class="camping-game-pause" type="button" disabled>Pause</button><button class="camping-game-replay" type="button" hidden>Recommencer</button></div><div class="camping-game-steering" aria-label="Déplacer MJ"><button class="camping-game-left" type="button" aria-label="Déplacer MJ vers la gauche" disabled>←</button><button class="camping-game-right" type="button" aria-label="Déplacer MJ vers la droite" disabled>→</button></div></div><p class="camping-game-help">Clavier : ← → · Écran tactile : glisse ton doigt ou tiens une flèche.</p><p class="camping-game-announcement" role="status" aria-live="polite">Le camping se prépare…</p><small class="camping-game-local">Record conservé sur cet appareil. La partie se met sur pause si tu quittes le jeu.</small></div>`;
  const find = <T extends HTMLElement>(selector: string) => {
    const element = container.querySelector<T>(selector);
    if (!element) throw new Error("Le jeu de fête n’a pas pu être préparé.");
    return element;
  };
  const canvas = find<HTMLCanvasElement>("canvas");
  const context = canvas.getContext("2d");
  const start = find<HTMLButtonElement>(".camping-game-start");
  const pauseButton = find<HTMLButtonElement>(".camping-game-pause");
  const replay = find<HTMLButtonElement>(".camping-game-replay");
  const left = find<HTMLButtonElement>(".camping-game-left");
  const right = find<HTMLButtonElement>(".camping-game-right");
  const score = find<HTMLElement>(".camping-game-score");
  const waveLabel = find<HTMLElement>(".camping-game-wave");
  const missedLabel = find<HTMLElement>(".camping-game-missed");
  const missesLabel = find<HTMLElement>(".camping-game-misses");
  const elapsedLabel = find<HTMLElement>(".camping-game-clock");
  const bestLabel = find<HTMLElement>(".camping-game-best");
  const progress = find<HTMLProgressElement>("progress");
  const overlay = find<HTMLDivElement>(".camping-game-overlay");
  const title = find<HTMLElement>(".camping-game-overlay-title");
  const copy = find<HTMLElement>(".camping-game-overlay-copy");
  const announcement = find<HTMLElement>(".camping-game-announcement");
  const abort = new AbortController();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const portrait = new Image();
  const tent = new Image();
  let phase: GamePhase = "ready";
  let active = options.active ?? true;
  let visible = true;
  let loaded = false;
  let disposed = false;
  let playerX = WIDTH / 2;
  let candles: Candle[] = [];
  let collected = 0;
  let missed = 0;
  let elapsed = 0;
  let spawnIn = 0.2;
  let lastFrame = 0;
  let frame = 0;
  let catchGlow = 0;
  let best = 0;
  let pointer: number | undefined;
  const pressed = new Set<string>();
  const touchDirections = new Map<number, number>();
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    if (Number.isFinite(saved) && saved > 0) best = saved;
  } catch {
    /* Local storage is optional. */
  }

  function update() {
    score.textContent = String(collected);
    missedLabel.textContent = String(missed);
    waveLabel.textContent = `Vague ${Math.min(3, Math.floor(collected / 9) + 1)} / 3`;
    missesLabel.classList.toggle("camping-game-danger", missed >= 30);
    progress.value = collected;
    elapsedLabel.textContent = clock(elapsed);
    bestLabel.textContent = best ? `Record : ${clock(best)}` : "Ton premier record t’attend.";
    start.disabled =
      !loaded || !active || phase === "playing" || phase === "won" || phase === "lost";
    start.textContent = !loaded
      ? "Chargement du camping…"
      : phase === "paused"
        ? "Reprendre le vol"
        : "Commencer la fête";
    pauseButton.disabled = phase !== "playing";
    replay.hidden = phase === "ready";
    replay.disabled = !loaded || !active;
    left.disabled = right.disabled = phase !== "playing";
    overlay.hidden = phase === "playing";
    if (phase === "ready") {
      title.textContent = "Un vœu à la fois.";
      copy.textContent = "27 bougies. Un petit vol. Une grande fête.";
    }
    if (phase === "paused") {
      title.textContent = "On garde ta place!";
      copy.textContent = active
        ? "Reprends ton vol quand tu veux."
        : "Reconnecte-toi pour continuer.";
    }
    if (phase === "lost") {
      title.textContent = "Oups! Les bougies ont filé!";
      copy.textContent = `38 bougies échappées · ${collected} sur 27 attrapées. On se reprend?`;
    }
    if (phase === "won") {
      title.textContent = "27 ans! Bonne fête, MJ!";
      copy.textContent = "3 décembre · Fais un vœu, notre ange du camping!";
    }
  }

  function pine(x: number, y: number, size: number) {
    if (!context) return;
    context.fillStyle = "#173e3b";
    for (let level = 0; level < 3; level++) {
      context.beginPath();
      context.moveTo(x, y - size + level * size * 0.2);
      context.lineTo(x - size * (0.24 + level * 0.04), y - size * 0.3 + level * size * 0.23);
      context.lineTo(x + size * (0.24 + level * 0.04), y - size * 0.3 + level * size * 0.23);
      context.fill();
    }
  }

  function draw() {
    if (!context || disposed) return;
    context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    const sky = context.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#15263e");
    sky.addColorStop(0.65, "#557080");
    sky.addColorStop(1, "#d49a7b");
    context.fillStyle = sky;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = "#f7e8b7";
    context.beginPath();
    context.arc(810, 85, 42, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#20354b";
    context.beginPath();
    context.arc(795, 74, 39, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < 32; i++) {
      context.globalAlpha = 0.35 + (i % 3) * 0.18;
      context.fillStyle = "#fff5d3";
      context.fillRect(30 + ((i * 137) % 900), 25 + ((i * 71) % 330), i % 4 ? 2 : 3, i % 4 ? 2 : 3);
    }
    context.globalAlpha = 1;
    context.fillStyle = "#315b52";
    context.beginPath();
    context.moveTo(0, 435);
    context.quadraticCurveTo(300, 350, 540, 440);
    context.quadraticCurveTo(730, 370, WIDTH, 415);
    context.lineTo(WIDTH, HEIGHT);
    context.lineTo(0, HEIGHT);
    context.fill();
    for (let i = 0; i < 9; i++) pine(25 + i * 119, 455, 60 + (i % 3) * 25);
    context.fillStyle = "#718d73";
    context.beginPath();
    context.moveTo(0, 500);
    context.quadraticCurveTo(490, 450, WIDTH, 510);
    context.lineTo(WIDTH, HEIGHT);
    context.lineTo(0, HEIGHT);
    context.fill();
    if (tent.complete && tent.naturalWidth) context.drawImage(tent, 18, 342, 235, 157);
    context.font = '17px "Comic Sans MS", "Comic Sans", cursive';
    context.fillStyle = "#fff0cf";
    context.fillText("Camping à MJ", 65, 520);
    for (const candle of candles) {
      context.save();
      context.translate(candle.x, candle.y);
      context.fillStyle = "#fff6c9";
      context.beginPath();
      context.ellipse(0, -23, 6, 10, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#f4b76b";
      context.beginPath();
      context.ellipse(0, -21, 3, 6, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#e47c9d";
      context.beginPath();
      context.roundRect(-8, -11, 16, 31, 4);
      context.fill();
      context.strokeStyle = "#fff4e1";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-6, -3);
      context.lineTo(6, 3);
      context.moveTo(-6, 8);
      context.lineTo(6, 14);
      context.stroke();
      context.restore();
    }
    if (catchGlow > 0 && !reducedMotion.matches) {
      context.globalAlpha = catchGlow;
      context.fillStyle = "#fff2aa";
      context.beginPath();
      context.ellipse(playerX, 440, 70, 80, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    if (portrait.complete && portrait.naturalWidth)
      context.drawImage(portrait, playerX - 67, 345, 134, 178);
    if (phase === "won") {
      context.font = '48px "Comic Sans MS", "Comic Sans", cursive';
      context.fillStyle = "#ffe5a3";
      context.textAlign = "center";
      context.fillText("♥  27  ♥", WIDTH / 2, 100);
      context.textAlign = "start";
    }
  }

  function stopFrame() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    pressed.clear();
    touchDirections.clear();
    pointer = undefined;
  }
  function pause() {
    if (phase !== "playing") return;
    phase = "paused";
    stopFrame();
    update();
    draw();
    announcement.textContent = "Partie en pause. Tes bougies sont conservées.";
  }
  function win() {
    phase = "won";
    candles = [];
    catchGlow = 0;
    stopFrame();
    if (!best || elapsed < best) {
      best = elapsed;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* Local storage is optional. */
      }
    }
    update();
    draw();
    announcement.textContent = "27 ans! Bonne fête, MJ! 3 décembre. Tes 27 bougies sont allumées!";
  }
  function lose() {
    phase = "lost";
    candles = [];
    catchGlow = 0;
    stopFrame();
    update();
    draw();
    announcement.textContent =
      "Partie terminée : 38 bougies échappées. Recommence pour atteindre 27!";
  }
  function animate(now: number) {
    if (disposed || phase !== "playing") return;
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.08) : 0;
    lastFrame = now;
    elapsed += dt;
    const keyboard = Number(pressed.has("ArrowRight")) - Number(pressed.has("ArrowLeft"));
    const touch = [...touchDirections.values()].reduce((sum, value) => sum + value, 0);
    playerX = Math.max(
      70,
      Math.min(WIDTH - 70, playerX + Math.max(-1, Math.min(1, keyboard + touch)) * 470 * dt),
    );
    spawnIn -= dt;
    if (spawnIn <= 0) {
      // Full-width drops and a capped ramp keep the challenge playable on touch screens.
      const difficulty = Math.min(2, Math.floor(collected / 9)) / 2;
      const x = 80 + Math.random() * (WIDTH - 160);
      candles.push({ x, y: -15, speed: 190 + difficulty * 100 + Math.random() * 35 });
      spawnIn = 0.68 - difficulty * 0.18;
    }
    const falling: Candle[] = [];
    for (const candle of candles) {
      candle.y += candle.speed * dt;
      if (candle.y >= 385 && candle.y <= 480 && Math.abs(candle.x - playerX) < 45) {
        collected++;
        catchGlow = 0.24;
        announcement.textContent = `${collected} bougie${collected > 1 ? "s" : ""} sur 27!`;
        if (collected === GOAL) {
          win();
          return;
        }
      } else if (candle.y >= HEIGHT + 30) {
        missed++;
        announcement.textContent = `${missed} bougie${missed > 1 ? "s" : ""} échappée${missed > 1 ? "s" : ""}. Maximum : 37!`;
        if (missed > MAX_MISSED) {
          lose();
          return;
        }
      } else falling.push(candle);
    }
    candles = falling;
    catchGlow = Math.max(0, catchGlow - dt);
    update();
    draw();
    frame = requestAnimationFrame(animate);
  }
  function begin() {
    const bounds = canvas.getBoundingClientRect();
    // A click can arrive before IntersectionObserver delivers the new scroll position.
    visible = bounds.bottom > 0 && bounds.top < innerHeight;
    if (
      !loaded ||
      !active ||
      disposed ||
      document.hidden ||
      !visible ||
      phase === "won" ||
      phase === "lost"
    )
      return;
    phase = "playing";
    lastFrame = 0;
    update();
    announcement.textContent = "Attrape 27 bougies avec MJ. À toi de jouer!";
    canvas.focus({ preventScroll: true });
    frame = requestAnimationFrame(animate);
  }
  function reset() {
    stopFrame();
    phase = "ready";
    collected = 0;
    missed = 0;
    elapsed = 0;
    playerX = WIDTH / 2;
    candles = [];
    spawnIn = 0.2;
    catchGlow = 0;
    update();
    draw();
    begin();
  }
  start.addEventListener("click", begin, { signal: abort.signal });
  pauseButton.addEventListener("click", pause, { signal: abort.signal });
  replay.addEventListener("click", reset, { signal: abort.signal });
  container.addEventListener(
    "keydown",
    (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key) || phase !== "playing") return;
      event.preventDefault();
      pressed.add(event.key);
    },
    { signal: abort.signal },
  );
  window.addEventListener("keyup", (event) => pressed.delete(event.key), { signal: abort.signal });
  window.addEventListener("blur", pause, { signal: abort.signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) pause();
    },
    { signal: abort.signal },
  );
  function movePointer(event: PointerEvent) {
    if (phase !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    playerX = Math.max(
      70,
      Math.min(WIDTH - 70, ((event.clientX - rect.left) / rect.width) * WIDTH),
    );
  }
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (phase !== "playing") return;
      pointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      movePointer(event);
    },
    { signal: abort.signal },
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId === pointer) movePointer(event);
    },
    { signal: abort.signal },
  );
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(
      name,
      () => {
        pointer = undefined;
      },
      { signal: abort.signal },
    );
  for (const [element, direction] of [
    [left, -1],
    [right, 1],
  ] as const) {
    element.addEventListener(
      "pointerdown",
      (event) => {
        if (phase === "playing") {
          element.setPointerCapture(event.pointerId);
          touchDirections.set(event.pointerId, direction);
        }
      },
      { signal: abort.signal },
    );
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      element.addEventListener(name, (event) => touchDirections.delete(event.pointerId), {
        signal: abort.signal,
      });
    // A keyboard or assistive-technology click moves one comfortable step.
    element.addEventListener(
      "click",
      (event) => {
        if (event.detail === 0 && phase === "playing") {
          playerX = Math.max(70, Math.min(WIDTH - 70, playerX + direction * 85));
          draw();
        }
      },
      { signal: abort.signal },
    );
  }
  const observer = new IntersectionObserver(
    (entries) => {
      visible = (entries[0]?.intersectionRatio ?? 0) >= 0.15;
      if (!visible) pause();
    },
    { threshold: 0.15 },
  );
  observer.observe(canvas);
  const resize = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.width = width;
    canvas.height = Math.round((width * HEIGHT) / WIDTH);
    draw();
  });
  resize.observe(canvas);
  function load(image: HTMLImageElement, src: string) {
    return new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("image"));
      image.src = src;
    });
  }
  if (context) {
    void Promise.all([
      load(portrait, "/animations/mj-game.webp"),
      load(tent, "/animations/camping-tent.webp"),
    ])
      .then(() => {
        if (disposed) return;
        loaded = true;
        update();
        draw();
        announcement.textContent = "Le camping est prêt. Commence quand tu veux!";
      })
      .catch(() => {
        if (!disposed) {
          start.textContent = "Images indisponibles";
          announcement.textContent =
            "Les images n’ont pas chargé. Actualise la page pour réessayer.";
        }
      });
  } else announcement.textContent = "Ce navigateur ne permet pas d’afficher le jeu.";
  update();
  draw();
  return {
    pause,
    setActive(value: boolean) {
      active = value;
      if (!value) pause();
      update();
    },
    destroy() {
      disposed = true;
      stopFrame();
      abort.abort();
      observer.disconnect();
      resize.disconnect();
      portrait.onload = tent.onload = null;
      portrait.onerror = tent.onerror = null;
      container.replaceChildren();
    },
  };
}
