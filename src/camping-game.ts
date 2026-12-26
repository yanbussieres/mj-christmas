import "./camping-game.css";
import {
  advanceFlight,
  candlePosition,
  createFlight,
  GOAL,
  LOSS,
  HEIGHT,
  WIDTH,
  HALO_RADIUS,
  HALO_Y,
  type Candle,
} from "./candle-flight";

type GamePhase = "ready" | "playing" | "paused" | "won" | "lost";
function drawGuide(context: CanvasRenderingContext2D, candle: Candle, next: boolean) {
  context.save();
  context.globalAlpha = next ? 1 : 0.45;
  context.fillStyle = "#ffda78";
  for (let t = 0.95; t > candle.age / candle.duration + 0.06; t -= 0.06) {
    const point = candlePosition(candle, t);
    context.beginPath();
    context.arc(point.x, point.y + 20, 2.5, 0, Math.PI * 2);
    context.fill();
  }
  context.translate(candle.target, HALO_Y);
  context.rotate(Math.PI / 4);
  context.lineWidth = 4;
  context.strokeStyle = "#46331f";
  context.strokeRect(-9, -9, 18, 18);
  context.fillRect(-9, -9, 18, 18);
  context.restore();
}

/** A dependency-free birthday game. Session changes should call setActive(). */
export function setupCampingGame(container: HTMLElement, options: { active?: boolean } = {}) {
  container.innerHTML = `<div class="camping-game"><div class="camping-game-heading"><div><p class="camping-game-eyebrow">3 décembre · c’est ta fête!</p><h3>MJ s’envole vers ses 27 ans!</h3></div><span class="camping-game-birthday" aria-hidden="true">27<span>ans!</span></span></div><div class="camping-game-rules" aria-label="Les deux règles du jeu"><div class="camping-game-rule camping-game-rule-goal"><span class="camping-game-rule-icon" aria-hidden="true">🕯️ 🎂</span><div><strong class="camping-game-rule-number">27</strong><span>attrapées = gagné!</span></div><span class="camping-game-counter"><strong class="camping-game-score">0</strong> / 27 attrapées</span><progress class="camping-game-progress" max="27" value="0" aria-label="Bougies ramassées sur 27"></progress></div><div class="camping-game-rule camping-game-rule-fail"><span class="camping-game-rule-icon" aria-hidden="true">🕯️ ↓ ✕</span><div><strong class="camping-game-rule-number">38e</strong><span>échappée = partie terminée</span></div><span class="camping-game-counter camping-game-misses"><strong class="camping-game-missed">0</strong> / 38 échappées</span><progress class="camping-game-miss-progress" max="38" value="0" aria-label="Bougies échappées, défaite à 38"></progress></div></div><div class="camping-game-stage"><canvas tabindex="0" width="960" height="560" aria-label="Déplace MJ avec les flèches gauche et droite, ou touche le jeu pour placer ton auréole sur le losange doré."></canvas><div class="camping-game-streak" hidden></div><div class="camping-game-overlay"><p class="camping-game-overlay-title">Vise avec ton auréole!</p><p class="camping-game-overlay-copy">Attrape la bougie au losange doré.</p></div></div><div class="camping-game-controls"><div class="camping-game-main-controls"><button class="camping-game-start" type="button" disabled>Chargement du camping…</button><button class="camping-game-pause" type="button" disabled>Pause</button><button class="camping-game-replay" type="button" hidden>Recommencer</button></div><div class="camping-game-steering" aria-label="Déplacer MJ"><button class="camping-game-left" type="button" aria-label="Déplacer MJ vers la gauche" disabled>←</button><button class="camping-game-right" type="button" aria-label="Déplacer MJ vers la droite" disabled>→</button></div></div><p class="camping-game-help">← → pour voler · Touche le jeu, glisse ton doigt ou tiens une flèche.</p><p class="camping-game-announcement" role="status" aria-live="polite">Le camping se prépare…</p><small class="camping-game-local">La partie se met sur pause si tu quittes le jeu.</small></div>`;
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
  const missedLabel = find<HTMLElement>(".camping-game-missed");
  const missesLabel = find<HTMLElement>(".camping-game-misses");
  const progress = find<HTMLProgressElement>(".camping-game-progress");
  const missProgress = find<HTMLProgressElement>(".camping-game-miss-progress");
  const streak = find<HTMLElement>(".camping-game-streak");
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
  let game = createFlight();
  let targetX: number | undefined;
  let lastFrame = 0;
  let frame = 0;
  let pointer: number | undefined;
  const pressed = new Set<string>();
  const touchDirections = new Map<number, number>();

  function update() {
    const { collected, missed, best } = game;
    streak.hidden = phase !== "playing" || game.streak < 2;
    streak.textContent = `${game.streak} de suite!`;
    score.textContent = String(collected);
    missedLabel.textContent = String(missed);
    missesLabel.classList.toggle("camping-game-danger", missed >= 30);
    progress.value = collected;
    missProgress.value = missed;
    start.hidden = phase === "playing" || phase === "won" || phase === "lost";
    pauseButton.hidden = phase !== "playing";
    start.disabled = !loaded || !active;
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
    if (phase === "paused") {
      title.textContent = "On garde ta place!";
      copy.textContent = active
        ? "Reprends ton vol quand tu veux."
        : "Reconnecte-toi pour continuer.";
    }
    if (phase === "lost") {
      title.textContent = "Oups! Les bougies ont filé!";
      copy.textContent = `${collected} sur ${GOAL} attrapées · Meilleure série de ${best}.`;
    }
    if (phase === "won") {
      title.textContent = "27 ans! Bonne fête, MJ!";
      copy.textContent = `Fais un vœu! · ${missed} échappée${missed === 1 ? "" : "s"} · Meilleure série de ${best}.`;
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
    const { playerX, candles } = game;
    if (portrait.complete && portrait.naturalWidth)
      context.drawImage(portrait, playerX - 67, 345, 134, 178);
    if (phase === "playing" || phase === "paused") {
      const next = candles.find((candle) => candle.caught === undefined);
      for (const candle of candles) {
        if (candle.caught === undefined) drawGuide(context, candle, candle === next);
      }
      const aligned = next && Math.abs(next.target - playerX) <= HALO_RADIUS;
      context.beginPath();
      context.ellipse(playerX, HALO_Y, HALO_RADIUS, 10, 0, 0, Math.PI * 2);
      context.strokeStyle = "#153745";
      context.lineWidth = 9;
      context.stroke();
      context.strokeStyle = aligned ? "#95ffbf" : "#fff6cd";
      context.lineWidth = 5;
      context.stroke();
    }
    for (const candle of candles) {
      const t = candle.age / candle.duration;
      const { x, y } = candlePosition(candle, t);
      context.save();
      if (candle.caught !== undefined) {
        const elapsed = (candle.age - candle.duration) / 0.3;
        context.globalAlpha = 1 - elapsed;
        context.translate(x, HALO_Y - 32);
        context.fillStyle = candle.caught ? "#fff493" : "#ffafa1";
        context.strokeStyle = "#1a3040";
        context.lineWidth = 5;
        context.font = "bold 42px sans-serif";
        context.textAlign = "center";
        const mark = candle.caught ? "+1" : "×";
        const offset = reducedMotion.matches ? 0 : elapsed * (candle.caught ? -50 : 60);
        context.strokeText(mark, 0, offset);
        context.fillText(mark, 0, offset);
        context.restore();
        continue;
      }
      context.translate(x, y);
      context.shadowColor = "#ffcd71";
      context.shadowBlur = 12;
      context.fillStyle = "#fff6c9";
      context.beginPath();
      context.ellipse(0, -23, 6, 10, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#f4b76b";
      context.beginPath();
      context.ellipse(0, -21, 3, 6, 0, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
      context.fillStyle = "#e47c9d";
      context.beginPath();
      context.roundRect(-9, -11, 18, 31, 4);
      context.strokeStyle = "#fff4e1";
      context.lineWidth = 4;
      context.stroke();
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
    targetX = undefined;
  }
  function pause() {
    if (phase !== "playing") return;
    phase = "paused";
    stopFrame();
    update();
    draw();
    announcement.textContent = "Partie en pause. Tes bougies sont conservées.";
  }
  function animate(now: number) {
    if (disposed || phase !== "playing") return;
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.08) : 0;
    lastFrame = now;
    const keyboard = Number(pressed.has("ArrowRight")) - Number(pressed.has("ArrowLeft"));
    const touch = [...touchDirections.values()].reduce((sum, value) => sum + value, 0);
    const direction = Math.sign(keyboard + touch);
    if (direction) targetX = undefined;
    const aim = direction ? (direction > 0 ? WIDTH : 0) : (targetX ?? game.playerX);
    const { collected, missed } = game;
    phase = advanceFlight(game, dt, aim);
    if (phase !== "playing") {
      stopFrame();
      game.candles = [];
      update();
      draw();
      announcement.textContent =
        phase === "won"
          ? "Bonne fête, MJ! Tes 27 bougies sont allumées!"
          : "Partie terminée à la 38e bougie échappée. On se reprend?";
      return;
    }
    if (collected !== game.collected || missed !== game.missed) {
      update();
      announcement.textContent =
        collected !== game.collected
          ? `${game.collected} sur ${GOAL} attrapées!${game.streak >= 2 ? " " + streak.textContent : ""}`
          : `${game.missed} sur ${LOSS} échappées. La 38e termine la partie!`;
    }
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
    announcement.textContent =
      "Suis le losange doré. Quand ton auréole devient verte, reste en place!";
    canvas.focus({ preventScroll: true });
    frame = requestAnimationFrame(animate);
  }
  function reset() {
    stopFrame();
    phase = "ready";
    game = createFlight();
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
    targetX = ((event.clientX - rect.left) / rect.width) * WIDTH;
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
      (event) => {
        if (pointer !== event.pointerId) return;
        if (event.type === "pointercancel") targetX = undefined;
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
          targetX = game.playerX + direction * 65;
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
