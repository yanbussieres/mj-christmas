import { connect, type VoidSocket } from "void/ws";
import type { AuthUser } from "void/client";
import { DraughtsPlayer, DraughtsStatus, type DraughtsMove1D } from "rapid-draughts";
import { playerName, type CheckersSnapshot } from "../shared/checkers";
import "./checkers.css";

/** Mount once; call setUser whenever native auth reports a session change. */
export function setupCheckers(container: HTMLElement) {
  container.innerHTML = `<div class="checkers-heading"><div><span class="checkers-kicker">Le coin des stratèges</span><h2>Notre partie de dames</h2><p>MJ contre Yan. Un petit coup entre deux biscuits.</p></div><span class="checkers-save" role="status">Connexion à la partie…</span></div>
 <div class="checkers-layout"><div><div class="checkers-players"><span><i class="checkers-dot dark"></i> MJ · rouges</span><span><i class="checkers-dot light"></i> Yan · crème</span></div><p class="checkers-turn" aria-live="polite"></p><div class="checkers-board" aria-label="Damier de dames anglaises"></div><p class="checkers-help">Choisis ton pion, puis une destination illuminée.</p><div class="checkers-options" aria-label="Coups possibles"></div><p class="checkers-error" role="alert"></p></div>
 <aside class="checkers-side"><div class="checkers-note"><span aria-hidden="true">♛</span><h3>On reprend quand on veut.</h3><p>Chaque coup est sauvegardé automatiquement. Retrouve la même partie sur ton téléphone ou ton ordinateur.</p></div><details><summary>Les règles du camping</summary><p>Dames anglaises sur un damier de 8 × 8. MJ commence. Les prises sont obligatoires : une rafle se joue au complet, mais tu choisis la rafle, même si une autre prend plus de pions. Un pion devenu dame termine son tour. Les dames avancent et reculent d’une case; elles ne volent pas.</p><p>Les destinations indiquées jouent la rafle complète d’un seul coup. La couronne ♛ indique une dame.</p></details><details class="checkers-history"><summary>Le carnet de la partie</summary><ol></ol></details><button class="checkers-rematch" type="button" hidden>Je veux une revanche!</button><p class="checkers-rematch-note"></p></aside></div>`;
  const find = <T extends HTMLElement>(selector: string) => {
    const element = container.querySelector<T>(selector);
    if (!element) throw new Error(`Élément du damier manquant : ${selector}`);
    return element;
  };
  const board = find<HTMLDivElement>(".checkers-board");
  const turn = find<HTMLParagraphElement>(".checkers-turn");
  const save = find<HTMLSpanElement>(".checkers-save");
  const help = find<HTMLParagraphElement>(".checkers-help");
  const error = find<HTMLParagraphElement>(".checkers-error");
  const options = find<HTMLDivElement>(".checkers-options");
  const history = find<HTMLOListElement>(".checkers-history ol");
  const rematch = find<HTMLButtonElement>(".checkers-rematch");
  const rematchNote = find<HTMLParagraphElement>(".checkers-rematch-note");
  let socket: VoidSocket<"/checkers"> | undefined;
  let userId: string | undefined;
  let game: CheckersSnapshot | undefined;
  let player: DraughtsPlayer | undefined;
  let selected: number | undefined;
  let connected = false;
  let pending = false;
  let generation = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  const canPlay = () =>
    connected && !pending && game?.status === DraughtsStatus.PLAYING && game.player === player;
  const describe = (move: DraughtsMove1D) =>
    `${move.origin + 1} ${move.captures.length ? "×" : "→"} ${move.destination + 1}${move.captures.length ? ` · prise${move.captures.length > 1 ? "s" : ""} : ${move.captures.map((n) => n + 1).join(", ")}` : ""}`;
  function markPending() {
    pending = true;
    save.textContent = "Sauvegarde du coup…";
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      if (connected) {
        save.textContent = "Vérification de la sauvegarde…";
        socket?.send({ type: "checkers.sync" });
      }
    }, 8000);
  }
  function play(move: DraughtsMove1D) {
    if (!canPlay() || !game) return;
    error.textContent = "";
    markPending();
    socket?.send({ type: "checkers.move", gameId: game.id, revision: game.revision, move });
    render();
  }
  function showMoves(moves: DraughtsMove1D[]) {
    options.replaceChildren();
    for (const move of moves) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = describe(move);
      button.disabled = !canPlay();
      button.addEventListener("click", () => play(move));
      options.appendChild(button);
    }
  }
  function render() {
    board.replaceChildren();
    options.replaceChildren();
    if (!game) {
      turn.textContent = userId
        ? "On retrouve votre partie…"
        : "Connecte-toi pour retrouver votre partie.";
      return;
    }
    const finished = game.status !== DraughtsStatus.PLAYING;
    turn.textContent = finished
      ? game.status === DraughtsStatus.DRAW
        ? "Partie nulle. Match parfait!"
        : `${playerName(game.status === DraughtsStatus.DARK_WON ? DraughtsPlayer.DARK : DraughtsPlayer.LIGHT)} remporte la partie!`
      : `Au tour de ${playerName(game.player)}${game.player === player ? " — à toi de jouer!" : " — prends ton temps."}`;
    const moves =
      selected === undefined ? [] : game.moves.filter((move) => move.origin === selected);
    const squares = player === DraughtsPlayer.DARK ? [...game.board].reverse() : game.board;
    for (const square of squares) {
      if (!square.dark) {
        const blank = document.createElement("span");
        blank.className = "checkers-square pale";
        blank.setAttribute("aria-hidden", "true");
        board.appendChild(blank);
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "checkers-square playable";
      const position = square.position;
      const isDestination = moves.some((move) => move.destination === position);
      const isOrigin = game.moves.some((move) => move.origin === position);
      button.dataset.position = String(position);
      button.classList.toggle("selected", selected === position);
      button.classList.toggle("destination", isDestination);
      button.disabled = !canPlay() || !(isOrigin || isDestination);
      button.setAttribute(
        "aria-label",
        `Case ${position + 1}${square.piece ? `, ${square.piece.king ? "dame" : "pion"} de ${playerName(square.piece.player)}` : ", libre"}${isDestination ? ", destination possible" : ""}`,
      );
      button.setAttribute("aria-pressed", String(selected === position));
      const number = document.createElement("span");
      number.className = "checkers-number";
      number.textContent = String(position + 1);
      button.appendChild(number);
      if (square.piece) {
        const piece = document.createElement("span");
        piece.className = `checkers-piece ${square.piece.player}`;
        piece.setAttribute("aria-hidden", "true");
        piece.textContent = square.piece.king ? "♛" : "";
        button.appendChild(piece);
      }
      button.addEventListener("click", () => {
        const targets = moves.filter((move) => move.destination === position);
        if (isDestination && targets.length === 1) {
          play(targets[0]);
          return;
        }
        if (isDestination && targets.length > 1) {
          help.textContent = "Plusieurs rafles arrivent ici. Choisis les prises ci-dessous.";
          showMoves(targets);
          return;
        }
        selected = selected === position ? undefined : position;
        render();
      });
      board.appendChild(button);
    }
    help.textContent = finished
      ? "La partie est conservée. Vous pouvez demander une revanche tous les deux."
      : !connected
        ? "Reconnexion en cours. Le damier reprendra à la dernière sauvegarde."
        : pending
          ? "On confirme le coup avant de poursuivre."
          : game.player !== player
            ? "Le damier se mettra à jour quand l’autre joueur aura joué."
            : game.moves.some((move) => move.captures.length)
              ? "Prise obligatoire! Choisis ton pion et la destination finale de ta rafle."
              : "Choisis ton pion, puis une destination illuminée.";
    showMoves(moves);
    history.replaceChildren();
    game.history.forEach((entry, index) => {
      const li = document.createElement("li");
      li.textContent = `${index + 1}. ${playerName(entry.player)} : ${describe(entry.move)}`;
      history.appendChild(li);
    });
    if (!game.history.length) {
      const li = document.createElement("li");
      li.textContent = "Le premier coup vous attend.";
      history.appendChild(li);
    }
    rematch.hidden = !finished;
    rematch.disabled = !connected || pending || !player || game.rematch.includes(player);
    rematchNote.textContent = game.rematch.length
      ? `${playerName(game.rematch[0])} veut une revanche. L’autre joueur doit accepter.`
      : `Partie no ${game.round} · MJ commence avec les rouges.`;
  }
  rematch.addEventListener("click", () => {
    if (!game || !connected || pending) return;
    markPending();
    socket?.send({ type: "checkers.rematch", gameId: game.id, revision: game.revision });
    render();
  });
  function setUser(user: AuthUser | null) {
    if (userId === user?.id && socket) return;
    generation++;
    const activeGeneration = generation;
    socket?.close();
    socket = undefined;
    userId = user?.id;
    game = undefined;
    player = undefined;
    selected = undefined;
    connected = false;
    pending = false;
    clearTimeout(pendingTimer);
    error.textContent = "";
    save.textContent = user ? "Connexion à la partie…" : "Partie privée";
    render();
    if (!user) return;
    socket = connect("/checkers");
    socket.on("open", () => {
      if (activeGeneration !== generation) return;
      connected = true;
      save.textContent = "Chargement de la sauvegarde…";
      render();
    });
    socket.on("message", (event) => {
      if (activeGeneration !== generation) return;
      if (event.type === "checkers.welcome") {
        player = event.player;
        render();
        return;
      }
      if (event.type === "checkers.error") {
        error.textContent = event.message;
        pending = false;
        clearTimeout(pendingTimer);
        render();
        return;
      }
      if (event.type === "checkers.state") {
        if (
          game &&
          (event.game.round < game.round ||
            (event.game.id === game.id && event.game.revision < game.revision))
        )
          return;
        game = event.game;
        pending = false;
        clearTimeout(pendingTimer);
        selected = undefined;
        save.textContent = "✓ Partie sauvegardée";
        render();
      }
    });
    socket.on("close", (event) => {
      if (activeGeneration !== generation) return;
      connected = false;
      pending = false;
      clearTimeout(pendingTimer);
      if (event.code === 4001) {
        socket?.close();
        save.textContent = "Session terminée";
        error.textContent = "Reconnecte-toi pour continuer la partie.";
      } else save.textContent = "Hors ligne · reconnexion…";
      render();
    });
    socket.on("error", () => {
      if (activeGeneration !== generation) return;
      save.textContent = "Connexion interrompue · nouvelle tentative…";
    });
  }
  render();
  return {
    setUser,
    destroy() {
      generation++;
      clearTimeout(pendingTimer);
      socket?.close();
      container.replaceChildren();
    },
  };
}
