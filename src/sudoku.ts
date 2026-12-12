import { isValidDraftValues, MoveHistory } from "./sudoku-history";

type Difficulty = "easy" | "medium";
type SavedPuzzle = {
  id: string;
  title: string;
  description: string;
  difficulty: Difficulty;
  puzzle: string;
  values: string;
  revision: number;
};
type HistoryEntry = { id: string; title: string; createdAt: string; complete: boolean };
type PuzzleState = SavedPuzzle & { dirty: boolean; saving: boolean };

export function setupSudokus(container: HTMLElement, userId: string) {
  const states = new Map<string, PuzzleState>();
  const selected = new Map<Difficulty, string>();
  const history = new Map<Difficulty, { puzzles: HistoryEntry[]; next: string | null }>();
  const pending = new Map<Difficulty, string>();
  const moves = new Map<string, MoveHistory>();
  const inFlight = new Map<string, Promise<void>>();
  // Puzzles whose last load or save failed: they keep their retry button.
  const failed = new Set<string>();
  const idleStatus = "Ta progression te suit sur tous tes appareils.";
  const key = (difficulty: Difficulty, id = selected.get(difficulty) ?? "original") =>
    `${difficulty}:${id}`;
  const getState = (difficulty: Difficulty) => states.get(key(difficulty));
  const url = (difficulty: Difficulty, id: string, action = "") =>
    `/api/sudoku/${difficulty}${action}?puzzle=${encodeURIComponent(id)}`;
  let generating = false;
  let disposed = false;
  const lifetime = new AbortController();
  let active: Difficulty = "easy";
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  container.innerHTML = `<div class="sudoku-card"><div class="sudoku-tabs" role="group" aria-label="Choisir une grille"><button data-puzzle="easy" aria-pressed="true">Au calme · Facile</button><button data-puzzle="medium" aria-pressed="false">Le défi · Moyen</button></div><div class="sudoku-library"><label for="sudoku-history">Mes grilles sauvegardées</label><select id="sudoku-history" aria-label="Reprendre une grille sauvegardée"></select><button class="button green" id="sudoku-new">Une nouvelle grille ✨</button></div><h3 id="sudoku-title">Au calme</h3><p class="sudoku-description"></p><p class="save-status" role="status">Chargement de ta grille…</p><div class="sudoku-grid" role="group" aria-labelledby="sudoku-title"></div><div class="sudoku-actions"><button class="text-button" id="sudoku-undo" disabled>Annuler</button><button class="text-button" id="sudoku-redo" disabled>Rétablir</button></div><div class="sudoku-actions"><button class="button green" id="sudoku-check" disabled>Vérifier ma grille</button><button class="text-button" id="sudoku-reset" disabled>Effacer mes réponses</button></div><p class="sudoku-status" role="status" aria-live="polite">Ta progression te suit sur tous tes appareils.</p><button class="text-button" id="sudoku-retry" hidden>Réessayer</button></div>`;
  const grid = container.querySelector<HTMLDivElement>(".sudoku-grid")!;
  const status = container.querySelector<HTMLParagraphElement>(".sudoku-status")!;
  const saveStatus = container.querySelector<HTMLParagraphElement>(".save-status")!;
  const checkButton = container.querySelector<HTMLButtonElement>("#sudoku-check")!;
  const resetButton = container.querySelector<HTMLButtonElement>("#sudoku-reset")!;
  const retryButton = container.querySelector<HTMLButtonElement>("#sudoku-retry")!;
  const undoButton = container.querySelector<HTMLButtonElement>("#sudoku-undo")!;
  const redoButton = container.querySelector<HTMLButtonElement>("#sudoku-redo")!;
  const historySelect = container.querySelector("select")!;
  const newButton = container.querySelector<HTMLButtonElement>("#sudoku-new")!;
  const description = container.querySelector<HTMLParagraphElement>(".sudoku-description")!;
  const headers = { "Content-Type": "application/json" };
  function renderHistory() {
    const current = selected.get(active) ?? "original";
    historySelect.replaceChildren();
    const original = document.createElement("option");
    original.value = "original";
    original.textContent = "Ma grille originale";
    historySelect.appendChild(original);
    for (const item of history.get(active)?.puzzles ?? []) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = `${item.title}${item.complete ? " · Réussie ✓" : ""}`;
      historySelect.appendChild(option);
    }
    if (history.get(active)?.next) {
      const more = document.createElement("option");
      more.value = "older";
      more.textContent = "Voir les grilles plus anciennes…";
      historySelect.appendChild(more);
    }
    historySelect.value = current;
  }
  /** Joins the request already running for `id`, and forgets it once it settles. */
  function once(id: string, run: () => Promise<void>) {
    let request = inFlight.get(id);
    if (!request) {
      request = run().finally(() => inFlight.delete(id));
      inFlight.set(id, request);
    }
    return request;
  }
  function loadHistory(difficulty: Difficulty, older = false) {
    return once(`history:${difficulty}:${older}`, async () => {
      const cursor = older ? history.get(difficulty)?.next : null;
      const response = await fetch(
        `/api/sudoku/${difficulty}/history${cursor ? `?before=${encodeURIComponent(cursor)}` : ""}`,
        { signal: lifetime.signal },
      );
      if (!response.ok) throw new Error("Ton historique n’a pas pu charger.");
      const page = (await response.json()) as { puzzles: HistoryEntry[]; next: string | null };
      // Keep grids added while the request was running.
      const known = history.get(difficulty)?.puzzles ?? [];
      history.set(difficulty, {
        puzzles: [
          ...known,
          ...page.puzzles.filter((item) => !known.some((other) => other.id === item.id)),
        ],
        next: page.next,
      });
      if (active === difficulty) renderHistory();
    });
  }
  async function openDifficulty(difficulty: Difficulty) {
    try {
      if (!history.has(difficulty)) await loadHistory(difficulty);
      if (!selected.has(difficulty))
        selected.set(difficulty, history.get(difficulty)?.puzzles[0]?.id ?? "original");
    } catch {
      if (active === difficulty && !disposed)
        status.textContent =
          "Historique indisponible pour le moment. Ta grille originale reste accessible.";
    }
    if (!disposed && active === difficulty) await load(difficulty);
  }
  historySelect.addEventListener("change", async () => {
    const difficulty = active;
    if (historySelect.value === "older") {
      try {
        await loadHistory(difficulty, true);
      } catch {
        if (active === difficulty)
          status.textContent = "Les anciennes grilles n’ont pas chargé. Réessaie.";
        renderHistory();
      }
      return;
    }
    void save(difficulty);
    selected.set(difficulty, historySelect.value);
    status.textContent = idleStatus;
    render();
    await load(difficulty);
  });
  newButton.addEventListener("click", async () => {
    if (generating) return;
    const difficulty = active;
    void save(difficulty);
    const requestId = pending.get(difficulty) ?? crypto.randomUUID();
    pending.set(difficulty, requestId);
    generating = true;
    render();
    status.textContent =
      "Une ambiance imaginée par l’IA, une grille vérifiée. Tes autres grilles restent sauvegardées.";
    try {
      const deadline = Date.now() + 40000;
      let created: SavedPuzzle | undefined;
      do {
        const response = await fetch(`/api/sudoku/${difficulty}/new`, {
          method: "POST",
          headers,
          body: JSON.stringify({ requestId }),
          signal: lifetime.signal,
        });
        const result = (await response.json()) as SavedPuzzle & {
          error?: string;
          retryable?: boolean;
        };
        if (response.status === 202) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          continue;
        }
        if (!response.ok) {
          if (result.retryable || response.status === 429) pending.delete(difficulty);
          throw new Error(result.error || "La nouvelle grille n’a pas pu être créée.");
        }
        created = result;
        break;
      } while (Date.now() < deadline && !disposed);
      if (!created)
        throw new Error(
          "La création prend un peu plus de temps. Reclique pour retrouver la même demande.",
        );
      pending.delete(difficulty);
      if (!states.has(key(difficulty, created.id)))
        states.set(key(difficulty, created.id), { ...created, dirty: false, saving: false });
      selected.set(difficulty, created.id);
      const previous = history.get(difficulty) ?? { puzzles: [], next: null };
      history.set(difficulty, {
        ...previous,
        puzzles: [
          {
            id: created.id,
            title: created.title,
            createdAt: new Date().toISOString(),
            complete: false,
          },
          ...previous.puzzles.filter((item) => item.id !== created!.id),
        ],
      });
      if (active === difficulty && !disposed) {
        render();
        status.textContent =
          "Ta nouvelle grille est prête! Retrouve les autres dans « Mes grilles sauvegardées ».";
      }
    } catch (error) {
      if (!disposed)
        status.textContent =
          error instanceof Error
            ? error.message
            : "La création est indisponible. Tes grilles sont intactes.";
    } finally {
      generating = false;
      if (!disposed) {
        newButton.disabled = false;
        newButton.textContent = "Une nouvelle grille ✨";
      }
    }
  });
  function draft(state: PuzzleState) {
    try {
      localStorage.setItem(
        `camping-sudoku-${userId}-${state.difficulty}${state.id === "original" ? "" : `-${state.id}`}`,
        JSON.stringify(state),
      );
    } catch {
      /* Server saving remains available when browser storage is disabled. */
    }
  }
  function updateActions() {
    const state = getState(active);
    const puzzleMoves = state && moves.get(key(active));
    const actions = [undoButton, redoButton, resetButton];
    const focused = actions.find((button) => button === document.activeElement);
    undoButton.disabled = !puzzleMoves?.canUndo;
    redoButton.disabled = !puzzleMoves?.canRedo;
    resetButton.disabled = !state || state.values === state.puzzle;
    // A disabled button drops keyboard focus: hand it to a neighbouring action.
    if (focused?.disabled) (undoButton.disabled ? redoButton : undoButton).focus();
  }
  function applyValues(state: PuzzleState, values: string) {
    grid.querySelectorAll<HTMLInputElement>("input").forEach((cell, index) => {
      if (values[index] === state.values[index]) return;
      cell.value = values[index] === "-" ? "" : values[index];
      cell.classList.remove("incorrect");
      cell.removeAttribute("aria-invalid");
    });
    state.values = values;
    state.dirty = true;
    draft(state);
    status.textContent = idleStatus;
    saveStatus.textContent = "Sauvegarde en attente…";
    updateActions();
    if (saveTimer) clearTimeout(saveTimer);
    const difficulty = active;
    const id = state.id;
    saveTimer = setTimeout(() => void save(difficulty, id), 350);
  }
  function edit(state: PuzzleState, values: string) {
    const puzzleMoves = moves.get(key(active)) ?? new MoveHistory();
    moves.set(key(active), puzzleMoves);
    if (puzzleMoves.record(state.values, values)) applyValues(state, values);
  }
  function travel(direction: "undo" | "redo") {
    const state = getState(active);
    if (!state) return;
    const values = moves.get(key(active))?.[direction](state.values);
    if (values !== undefined) applyValues(state, values);
  }
  /** Save status and retry button, always those of the puzzle on screen. */
  function renderSaveStatus() {
    const state = getState(active);
    const hasFailed = failed.has(key(active));
    retryButton.hidden = !hasFailed;
    if (hasFailed)
      saveStatus.textContent = state
        ? "Hors connexion : réponses conservées ici, sauvegarde serveur en attente."
        : "Ta grille n’a pas pu charger. Vérifie ta connexion et réessaie.";
    else if (!state) saveStatus.textContent = "Chargement de ta grille…";
    else if (state.saving) saveStatus.textContent = "Sauvegarde en cours…";
    else
      saveStatus.textContent = state.dirty ? "Sauvegarde en attente…" : "Progression sauvegardée";
  }
  function render() {
    const state = getState(active);
    const focusedCell = grid.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.cell
      : undefined;
    container.querySelector("#sudoku-title")!.textContent =
      state?.title ?? (active === "easy" ? "Au calme" : "Le défi");
    description.textContent = state?.description ?? "";
    newButton.disabled = generating;
    newButton.textContent = generating
      ? "Les lutins préparent ta grille…"
      : "Une nouvelle grille ✨";
    renderHistory();
    container
      .querySelectorAll<HTMLButtonElement>("[data-puzzle]")
      .forEach((button) =>
        button.setAttribute("aria-pressed", String(button.dataset.puzzle === active)),
      );
    checkButton.disabled = !state;
    updateActions();
    renderSaveStatus();
    if (!state) {
      grid.innerHTML = "";
      return;
    }
    grid.innerHTML = state.puzzle
      .split("")
      .map((clue, index) => {
        const row = Math.floor(index / 9);
        const column = index % 9;
        return `<input class="sudoku-cell ${clue !== "-" ? "given" : ""} ${column === 2 || column === 5 ? "box-right" : ""} ${row === 2 || row === 5 ? "box-bottom" : ""}" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="Ligne ${row + 1}, colonne ${column + 1}${clue !== "-" ? `, chiffre donné : ${clue}` : ""}" data-cell="${index}" value="${state.values[index] === "-" ? "" : state.values[index]}" ${clue !== "-" ? "readonly" : ""} />`;
      })
      .join("");
    if (focusedCell !== undefined)
      grid.querySelector<HTMLInputElement>(`[data-cell="${focusedCell}"]`)?.focus();
  }
  async function load(difficulty: Difficulty) {
    const id = selected.get(difficulty) ?? "original";
    if (states.has(key(difficulty, id))) {
      render();
      return;
    }
    return once(key(difficulty, id), () => fetchPuzzle(difficulty, id));
  }
  async function fetchPuzzle(difficulty: Difficulty, id: string) {
    failed.delete(key(difficulty, id));
    renderSaveStatus();
    try {
      const response = await fetch(url(difficulty, id), { headers, signal: lifetime.signal });
      if (!response.ok) throw new Error("Ta grille n’a pas pu charger. Réessaie dans un instant.");
      const result = (await response.json()) as SavedPuzzle;
      const state: PuzzleState = { ...result, difficulty, dirty: false, saving: false };
      try {
        const raw = localStorage.getItem(
          `camping-sudoku-${userId}-${difficulty}${id === "original" ? "" : `-${id}`}`,
        );
        const previous = raw ? (JSON.parse(raw) as PuzzleState) : null;
        if (
          previous?.dirty &&
          previous.puzzle === state.puzzle &&
          previous.revision === state.revision &&
          isValidDraftValues(state.puzzle, previous.values)
        ) {
          state.values = previous.values;
          state.dirty = true;
        }
      } catch {
        /* A stale local draft must not prevent loading the server copy. */
      }
      if (disposed || states.has(key(difficulty, id))) return;
      states.set(key(difficulty, id), state);
      if (active === difficulty && (selected.get(difficulty) ?? "original") === id) {
        render();
        status.textContent = idleStatus;
      }
      if (state.dirty) void save(difficulty, id);
    } catch {
      if (disposed || states.has(key(difficulty, id))) return;
      failed.add(key(difficulty, id));
      renderSaveStatus();
    }
  }
  async function save(difficulty: Difficulty, id = selected.get(difficulty) ?? "original") {
    const state = states.get(key(difficulty, id));
    if (disposed || !state || !state.dirty || state.saving) return;
    state.saving = true;
    failed.delete(key(difficulty, id));
    const sentValues = state.values;
    renderSaveStatus();
    try {
      const response = await fetch(url(difficulty, id), {
        method: "PUT",
        headers,
        body: JSON.stringify({ values: sentValues, revision: state.revision }),
        keepalive: true,
      });
      const result = (await response.json()) as {
        values: string;
        revision: number;
        error?: string;
      };
      if (response.status === 409) {
        state.values = result.values;
        state.revision = result.revision;
        state.dirty = false;
        draft(state);
        moves.get(key(difficulty, id))?.clear();
        if (active === difficulty && (selected.get(difficulty) ?? "original") === id) {
          render();
          status.textContent =
            "Une progression plus récente a été retrouvée dans un autre onglet. Elle est maintenant affichée.";
        }
      } else {
        if (!response.ok) throw new Error(result.error || "La sauvegarde n’a pas fonctionné.");
        state.revision = result.revision;
        state.dirty = state.values !== sentValues;
        draft(state);
      }
    } catch {
      failed.add(key(difficulty, id));
      state.saving = false;
      renderSaveStatus();
      return;
    }
    state.saving = false;
    renderSaveStatus();
    if (state.dirty) void save(difficulty, id);
  }
  grid.addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement;
    const state = getState(active)!;
    const index = Number(input.dataset.cell);
    const previous = state.values[index] === "-" ? "" : state.values[index];
    // `data` is what was just typed, so it replaces a filled digit wherever the caret is.
    const { data } = event as InputEvent;
    const digit = (data ?? input.value)
      .split("")
      .findLast((character) => "123456789".includes(character));
    const value = digit ?? (data ? previous : "");
    input.value = value;
    edit(state, state.values.slice(0, index) + (value || "-") + state.values.slice(index + 1));
  });
  grid.addEventListener("keydown", (event) => {
    const input = event.target as HTMLInputElement;
    const shortcut = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && shortcut === "z") {
      event.preventDefault();
      travel(event.shiftKey ? "redo" : "undo");
      return;
    }
    if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && shortcut === "y") {
      event.preventDefault();
      travel("redo");
      return;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const arrow = arrows[event.key];
    if (arrow) {
      event.preventDefault();
      const index = Number(input.dataset.cell);
      const row = Math.max(0, Math.min(8, Math.floor(index / 9) + arrow[0]));
      const column = Math.max(0, Math.min(8, (index % 9) + arrow[1]));
      grid.querySelector<HTMLInputElement>(`[data-cell="${row * 9 + column}"]`)?.focus();
    }
  });
  undoButton.addEventListener("click", () => travel("undo"));
  redoButton.addEventListener("click", () => travel("redo"));
  container.querySelectorAll<HTMLButtonElement>("[data-puzzle]").forEach((button) =>
    button.addEventListener("click", () => {
      void save(active);
      active = button.dataset.puzzle as Difficulty;
      status.textContent = idleStatus;
      render();
      void openDifficulty(active);
    }),
  );
  checkButton.addEventListener("click", async () => {
    const difficulty = active;
    const state = getState(difficulty)!;
    const id = state.id;
    const checkedValues = state.values;
    checkButton.disabled = true;
    const stale = () =>
      active !== difficulty || getState(active)?.id !== id || state.values !== checkedValues;
    try {
      const response = await fetch(url(difficulty, id, "/check"), {
        method: "POST",
        headers,
        body: JSON.stringify({ values: checkedValues }),
      });
      const result = (await response.json()) as {
        incorrect: number[];
        complete: boolean;
        remaining: number;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || "La vérification n’a pas fonctionné.");
      if (stale()) return;
      grid.querySelectorAll<HTMLInputElement>("input").forEach((input, index) => {
        const incorrect = (result.incorrect as number[]).includes(index);
        input.classList.toggle("incorrect", incorrect);
        if (incorrect) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      });
      const wrong = result.incorrect.length;
      status.textContent = wrong
        ? `${wrong} ${wrong === 1 ? "case à revoir" : "cases à revoir"}. Elles sont marquées en rouge.`
        : result.complete
          ? "Bravo, MJ! Grille réussie. Une petite victoire à célébrer! 🎉"
          : `Tout est bon jusqu’ici! Il reste ${result.remaining} cases.`;
    } catch {
      if (!stale())
        status.textContent =
          "La vérification est momentanément indisponible. Tes réponses sont conservées.";
    } finally {
      checkButton.disabled = !getState(active);
    }
  });
  resetButton.addEventListener("click", () => {
    const state = getState(active)!;
    if (!window.confirm("Effacer toutes tes réponses pour cette grille?")) return;
    edit(state, state.puzzle);
    status.textContent = "Tes réponses sont effacées. On repart du bon pied!";
    void save(active);
  });
  retryButton.addEventListener("click", () => {
    if (getState(active)) void save(active);
    else void load(active);
  });
  window.addEventListener(
    "online",
    () =>
      [...states.values()].forEach((state) => {
        if (state.dirty) void save(state.difficulty, state.id);
      }),
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "pagehide",
    () =>
      [...states.values()].forEach((state) => {
        if (state.dirty) void save(state.difficulty, state.id);
      }),
    { signal: lifetime.signal },
  );
  void openDifficulty(active);
  return () => {
    for (const state of states.values()) if (state.dirty) void save(state.difficulty, state.id);
    disposed = true;
    lifetime.abort();
    if (saveTimer) clearTimeout(saveTimer);
    container.replaceChildren();
  };
}
