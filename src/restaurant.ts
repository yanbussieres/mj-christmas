import { restaurantTimeError, restaurantWindow } from "../shared/restaurant";
import { getCurrentUser, openLogin } from "./auth-ui";

/** Wires the restaurant request form. Call reset() when the account changes. */
export function setupRestaurant(form: HTMLFormElement) {
  const dateInput = form.elements.namedItem("date") as HTMLInputElement;
  const timeInput = form.elements.namedItem("time") as HTMLInputElement;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const status = form.querySelector<HTMLParagraphElement>("#restaurant-status")!;
  const controls = form.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement
  >("input, textarea, button");
  const originalLabel = submit.textContent;
  let requestId = crypto.randomUUID();
  // The server may already hold this request: it can be checked again after its time has passed.
  let maybeReceived = false;
  // The server said so, but could not confirm the email.
  let unconfirmed = false;
  // Changes on reset, so that a late response for the previous account is ignored.
  let generation = 0;

  function refreshWindow() {
    // Native date limits must not block checking a request that was already sent.
    if (maybeReceived) {
      dateInput.removeAttribute("min");
      dateInput.removeAttribute("max");
      return;
    }
    const { today, latest } = restaurantWindow();
    dateInput.min = today;
    dateInput.max = latest;
  }

  function lock(locked: boolean) {
    controls.forEach((control) => {
      control.disabled = locked;
    });
  }

  function clearFeedback() {
    status.textContent = "";
    dateInput.removeAttribute("aria-invalid");
    timeInput.removeAttribute("aria-invalid");
  }

  function startNewRequest() {
    requestId = crypto.randomUUID();
    maybeReceived = false;
    unconfirmed = false;
    clearFeedback();
    submit.textContent = originalLabel;
    submit.disabled = false;
    refreshWindow();
  }

  form.addEventListener("input", startNewRequest);
  form.addEventListener("focusin", refreshWindow);
  form.addEventListener("pointerdown", refreshWindow);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Disabled while sending, and after success until the form is edited.
    if (submit.disabled) return;
    if (!getCurrentUser()) {
      openLogin();
      return;
    }
    clearFeedback();
    if (!maybeReceived) {
      const now = new Date();
      const error = restaurantTimeError(dateInput.value, timeInput.value, now);
      if (error) {
        const { today, latest } = restaurantWindow(now);
        const field = dateInput.value < today || dateInput.value > latest ? dateInput : timeInput;
        status.textContent = error;
        field.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
    }
    const data = new FormData(form);
    const version = generation;
    lock(true);
    submit.textContent = "Envoi en cours…";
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
      const result = ((await response.json().catch(() => null)) ?? {}) as {
        error?: string;
        status?: string;
        message?: string;
      };
      if (version !== generation) return;
      lock(false);
      if (
        response.status === 202 ||
        result.status === "delivery_unknown" ||
        (response.ok && result.status !== "sent")
      ) {
        maybeReceived = true;
        unconfirmed = true;
        status.textContent =
          result.message ||
          result.error ||
          "Ta demande est enregistrée, mais l’envoi du courriel n’est pas encore confirmé. Ne renvoie pas une nouvelle demande.";
      } else if (!response.ok) {
        if (response.status >= 500) maybeReceived = true;
        // A 400 means the server holds nothing for this request.
        if (response.status === 400) {
          maybeReceived = false;
          unconfirmed = false;
        }
        status.textContent =
          result.error || "L’envoi n’a pas fonctionné. Réessaie dans un instant.";
      } else {
        status.textContent =
          "Ta demande a été envoyée à Yan! Il te confirmera la réservation. Tu n’as rien à payer ici.";
        submit.textContent = "Demande envoyée";
        submit.disabled = true;
        return;
      }
    } catch {
      if (version !== generation) return;
      lock(false);
      maybeReceived = true;
      status.textContent =
        "La connexion au camping a coupé. Vérifie ton Internet, puis réessaie sans rien changer : on reprendra la même demande.";
    }
    submit.textContent = unconfirmed ? "Vérifier l’envoi" : "Réessayer l’envoi";
    refreshWindow();
  });
  refreshWindow();

  return {
    reset() {
      generation++;
      form.reset();
      lock(false);
      startNewRequest();
    },
  };
}
