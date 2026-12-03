type Difficulty = "easy" | "medium";
type SavedPuzzle = { difficulty: Difficulty; puzzle: string; values: string; revision: number };
type PuzzleState = SavedPuzzle & { dirty: boolean; saving: boolean };

export function setupSudokus(container: HTMLElement, userId: string) {
  const difficulties: Difficulty[] = ["easy", "medium"];
  const states = new Map<Difficulty, PuzzleState>();
  let disposed = false;
  const lifetime = new AbortController();
  let active: Difficulty = "easy";
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  container.innerHTML = `<div class="sudoku-card"><div class="sudoku-tabs" role="group" aria-label="Choisir une grille"><button data-puzzle="easy" aria-pressed="true">Au calme · Facile</button><button data-puzzle="medium" aria-pressed="false">Le défi · Moyen</button></div><h3 id="sudoku-title">Au calme</h3><p class="save-status" role="status">Chargement de ta grille…</p><div class="sudoku-grid" role="group" aria-labelledby="sudoku-title" aria-describedby="sudoku-instructions"></div><div class="sudoku-actions"><button class="button green" id="sudoku-check" disabled>Vérifier ma grille</button><button class="text-button" id="sudoku-reset" disabled>Effacer mes réponses</button></div><p class="sudoku-status" role="status" aria-live="polite">Ta progression te suit sur tous tes appareils.</p><button class="text-button" id="sudoku-retry" hidden>Réessayer</button></div>`;
  const grid = container.querySelector<HTMLDivElement>(".sudoku-grid")!;
  const status = container.querySelector<HTMLParagraphElement>(".sudoku-status")!;
  const saveStatus = container.querySelector<HTMLParagraphElement>(".save-status")!;
  const checkButton = container.querySelector<HTMLButtonElement>("#sudoku-check")!;
  const resetButton = container.querySelector<HTMLButtonElement>("#sudoku-reset")!;
  const retryButton = container.querySelector<HTMLButtonElement>("#sudoku-retry")!;
  const headers = { "Content-Type": "application/json" };
  function draft(state: PuzzleState) {
    try {
      localStorage.setItem(`camping-sudoku-${userId}-${state.difficulty}`, JSON.stringify(state));
    } catch {
      /* Server saving remains available when browser storage is disabled. */
    }
  }
  function render() {
    const state = states.get(active);
    container.querySelector("#sudoku-title")!.textContent =
      active === "easy" ? "Au calme" : "Le défi";
    container
      .querySelectorAll<HTMLButtonElement>("[data-puzzle]")
      .forEach((button) =>
        button.setAttribute("aria-pressed", String(button.dataset.puzzle === active)),
      );
    checkButton.disabled = !state;
    resetButton.disabled = !state;
    if (!state) {
      grid.innerHTML = "";
      return;
    }
    grid.innerHTML = state.puzzle
      .split("")
      .map((clue, index) => {
        const row = Math.floor(index / 9);
        const column = index % 9;
        return `<input class="sudoku-cell ${clue !== "-" ? "given" : ""} ${column === 2 || column === 5 ? "box-right" : ""} ${row === 2 || row === 5 ? "box-bottom" : ""}" type="text" inputmode="numeric" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Ligne ${row + 1}, colonne ${column + 1}${clue !== "-" ? `, chiffre donné : ${clue}` : ""}" data-cell="${index}" value="${state.values[index] === "-" ? "" : state.values[index]}" ${clue !== "-" ? "readonly" : ""} />`;
      })
      .join("");
    saveStatus.textContent = state.dirty ? "Sauvegarde en attente…" : "Progression sauvegardée";
  }
  async function load(difficulty: Difficulty) {
    if (states.has(difficulty)) {
      render();
      return;
    }
    if (active === difficulty) {
      saveStatus.textContent = "Chargement de ta grille…";
      retryButton.hidden = true;
    }
    try {
      const response = await fetch(`/api/sudoku/${difficulty}`, { headers });
      if (!response.ok) throw new Error("Ta grille n’a pas pu charger. Réessaie dans un instant.");
      const result = (await response.json()) as SavedPuzzle;
      const state: PuzzleState = { ...result, difficulty, dirty: false, saving: false };
      try {
        const raw = localStorage.getItem(`camping-sudoku-${userId}-${difficulty}`);
        const previous = raw ? (JSON.parse(raw) as PuzzleState) : null;
        if (
          previous?.dirty &&
          previous.puzzle === state.puzzle &&
          previous.revision === state.revision &&
          typeof previous.values === "string" &&
          previous.values.length === 81
        ) {
          state.values = previous.values;
          state.dirty = true;
        }
      } catch {
        /* A stale local draft must not prevent loading the server copy. */
      }
      if (disposed) return;
      states.set(difficulty, state);
      if (active === difficulty) {
        render();
        status.textContent = "Ta progression te suit sur tous tes appareils.";
      }
      if (state.dirty) void save(difficulty);
    } catch {
      if (active === difficulty && !disposed) {
        saveStatus.textContent = "Ta grille n’a pas pu charger. Vérifie ta connexion et réessaie.";
        retryButton.hidden = false;
      }
    }
  }
  async function save(difficulty: Difficulty) {
    const state = states.get(difficulty);
    if (disposed || !state || !state.dirty || state.saving) return;
    state.saving = true;
    const sentValues = state.values;
    if (active === difficulty) saveStatus.textContent = "Sauvegarde en cours…";
    try {
      const response = await fetch(`/api/sudoku/${difficulty}`, {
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
        if (active === difficulty) {
          render();
          status.textContent =
            "Une progression plus récente a été retrouvée dans un autre onglet. Elle est maintenant affichée.";
        }
      } else {
        if (!response.ok) throw new Error(result.error || "La sauvegarde n’a pas fonctionné.");
        state.revision = result.revision;
        state.dirty = state.values !== sentValues;
        draft(state);
        if (active === difficulty) {
          saveStatus.textContent = state.dirty ? "Sauvegarde en cours…" : "Progression sauvegardée";
          retryButton.hidden = true;
        }
      }
    } catch {
      if (active === difficulty) {
        saveStatus.textContent =
          "Hors connexion : réponses conservées ici, sauvegarde serveur en attente.";
        retryButton.hidden = false;
      }
      state.saving = false;
      return;
    }
    state.saving = false;
    if (state.dirty) void save(difficulty);
  }
  grid.addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement;
    const state = states.get(active)!;
    const value =
      input.value.split("").findLast((character) => "123456789".includes(character)) ?? "";
    input.value = value;
    const values = state.values.split("");
    values[Number(input.dataset.cell)] = value || "-";
    state.values = values.join("");
    state.dirty = true;
    draft(state);
    input.classList.remove("incorrect");
    input.removeAttribute("aria-invalid");
    saveStatus.textContent = "Sauvegarde en attente…";
    if (saveTimer) clearTimeout(saveTimer);
    const difficulty = active;
    saveTimer = setTimeout(() => void save(difficulty), 350);
  });
  grid.addEventListener("keydown", (event) => {
    const input = event.target as HTMLInputElement;
    const moves: Record<string, number> = {
      ArrowUp: -9,
      ArrowDown: 9,
      ArrowLeft: -1,
      ArrowRight: 1,
    };
    const move = moves[event.key];
    if (move !== undefined) {
      event.preventDefault();
      grid
        .querySelector<HTMLInputElement>(
          `[data-cell="${Math.max(0, Math.min(80, Number(input.dataset.cell) + move))}"]`,
        )
        ?.focus();
    }
  });
  container.querySelectorAll<HTMLButtonElement>("[data-puzzle]").forEach((button) =>
    button.addEventListener("click", () => {
      void save(active);
      active = button.dataset.puzzle as Difficulty;
      render();
      void load(active);
    }),
  );
  checkButton.addEventListener("click", async () => {
    const difficulty = active;
    const state = states.get(difficulty)!;
    const checkedValues = state.values;
    checkButton.disabled = true;
    try {
      const response = await fetch(`/api/sudoku/${difficulty}/check`, {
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
      if (active !== difficulty || state.values !== checkedValues) return;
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
      status.textContent =
        "La vérification est momentanément indisponible. Tes réponses sont conservées.";
    } finally {
      checkButton.disabled = !states.has(active);
    }
  });
  resetButton.addEventListener("click", () => {
    const state = states.get(active)!;
    state.values = state.puzzle;
    state.dirty = true;
    draft(state);
    render();
    status.textContent = "Tes réponses sont effacées. On repart du bon pied!";
    void save(active);
  });
  retryButton.addEventListener("click", () => {
    if (states.has(active)) void save(active);
    else void load(active);
  });
  window.addEventListener(
    "online",
    () =>
      difficulties.forEach((difficulty) => {
        if (states.get(difficulty)?.dirty) void save(difficulty);
      }),
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "pagehide",
    () =>
      difficulties.forEach((difficulty) => {
        if (states.get(difficulty)?.dirty) void save(difficulty);
      }),
    { signal: lifetime.signal },
  );
  void load(active);
  return () => {
    disposed = true;
    lifetime.abort();
    if (saveTimer) clearTimeout(saveTimer);
    container.replaceChildren();
  };
}
