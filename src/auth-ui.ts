import { auth, type AuthUser } from "void/client";
import "@hyperframes/player";
import type { HyperframesPlayer } from "@hyperframes/player";
import "./auth-ui.css";

type AuthView = "login" | "request-reset" | "reset-password" | "account";
type AuthUIOptions = {
  onSessionChange?: (user: AuthUser | null) => void;
  appRoot?: HTMLElement;
};

let currentUser: AuthUser | null = null;
let showLogin: () => void = () => {};

/** Open the account dialog after setupAuthUI has mounted it. */
export function openLogin() {
  showLogin();
}

export function getCurrentUser() {
  return currentUser;
}

export function setupAuthUI({
  onSessionChange,
  appRoot = document.querySelector<HTMLElement>("#app") ?? undefined,
}: AuthUIOptions = {}) {
  const accountButton = document.querySelector<HTMLButtonElement>("#account-button");
  if (!accountButton) throw new Error("Le bouton de compte est introuvable.");
  if (document.querySelector("#auth-dialog")) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let welcomeMotion = !reducedMotion.matches;
  const welcome = document.createElement("section");
  welcome.id = "auth-welcome";
  welcome.setAttribute("aria-labelledby", "auth-welcome-title");
  welcome.innerHTML = `
    <div class="auth-welcome-backdrop" aria-hidden="true"><img src="/photos/improvise.webp" alt="" /><div class="auth-welcome-snow">✦<span>✧</span><span>✶</span><span>✧</span><span>✦</span></div></div>
    <div class="auth-welcome-top"><span class="auth-welcome-brand">⛺ LE CAMPING À MJ<small>NOËL + ANNIVERSAIRE</small></span><button type="button" id="auth-welcome-motion" aria-pressed="false">Calmer le party</button></div>
    <div class="auth-welcome-layout"><div class="auth-welcome-copy"><p class="auth-welcome-eyebrow">LA RÉCEPTION EST OUVERTE</p><h1 id="auth-welcome-title">Ho! Ho!<br />Bienvenue au<br /><em>camping.</em></h1><p>Le sapin est prêt. Les lumières aussi.<br />Il manque juste ta connexion.</p><button type="button" class="auth-welcome-enter">Entrer au camping</button><span class="auth-welcome-note">Un petit coin rien que pour MJ et Yan.</span></div>
    <div class="auth-welcome-movie"><div class="auth-welcome-sticker" aria-hidden="true">BONNE FÊTE<br />ET JOYEUX<br />TOUT! ✹</div><hyperframes-player id="auth-welcome-film" src="/montage/index.html" width="1920" height="1080" range-start="0" range-end="6" muted audio-locked loop disable-click-to-play assets-loading-ui="none" aria-hidden="true" tabindex="-1"></hyperframes-player><div class="auth-welcome-guests"><figure><img src="/photos/baby-boy.webp" alt="Baby Boy en chemise à flamants roses" /><figcaption>Baby Boy</figcaption></figure><figure><img src="/photos/etienne-accueil.webp" alt="Étienne au comptoir du restaurant" /><figcaption>Et-IA-nne s’invite</figcaption></figure><figure><img src="/photos/invite-party.webp" alt="Un invité en soirée" /><figcaption>Le party continue.</figcaption></figure></div><p>Tout le monde est prêt. Il manque juste toi.</p></div></div>
    <p class="auth-welcome-footer">Guirlandes allumées. Souvenirs bien au chaud.</p>`;
  document.body.appendChild(welcome);
  const welcomeFilm = welcome.querySelector<HyperframesPlayer>("#auth-welcome-film")!;
  const welcomeMotionButton = welcome.querySelector<HTMLButtonElement>("#auth-welcome-motion")!;
  const syncWelcomeMotion = () => {
    welcome.classList.toggle("auth-welcome-still", !welcomeMotion);
    welcomeMotionButton.textContent = welcomeMotion ? "Calmer le party" : "Animer le camping";
    welcomeMotionButton.setAttribute("aria-pressed", String(!welcomeMotion));
    if (welcomeFilm.ready) {
      if (welcomeMotion && !currentUser && !document.hidden) welcomeFilm.play();
      else welcomeFilm.pause();
    }
  };
  welcomeMotionButton.addEventListener("click", () => {
    welcomeMotion = !welcomeMotion;
    syncWelcomeMotion();
  });
  reducedMotion.addEventListener("change", (event) => {
    welcomeMotion = !event.matches;
    syncWelcomeMotion();
  });
  welcomeFilm.addEventListener("ready", syncWelcomeMotion);
  welcomeFilm.addEventListener("error", () => {
    welcomeFilm.hidden = true;
    welcome.querySelector(".auth-welcome-movie")?.classList.add("auth-welcome-photo-fallback");
  });
  welcome.querySelector(".auth-welcome-enter")!.addEventListener("click", openLogin);
  syncWelcomeMotion();

  const dialog = document.createElement("dialog");
  dialog.id = "auth-dialog";
  dialog.className = "auth-dialog";
  dialog.setAttribute("aria-labelledby", "auth-title");
  dialog.innerHTML = `<button type="button" class="auth-close" aria-label="Fermer la fenêtre de connexion">×</button><div class="auth-content"></div>`;
  document.body.appendChild(dialog);
  const content = dialog.querySelector<HTMLDivElement>(".auth-content")!;
  let view: AuthView = "login";
  let busy = false;
  let emailDraft = "";
  let sessionVersion = 0;
  let refreshRequest = 0;
  const initialURL = new URL(window.location.href);
  let resetToken =
    initialURL.searchParams.get("reset-password") === "1"
      ? initialURL.searchParams.get("token")
      : null;

  const feedback = (message: string, isError = false) => {
    const target = content.querySelector<HTMLParagraphElement>(".auth-feedback");
    if (!target) return;
    target.textContent = message;
    target.hidden = !message;
    target.classList.toggle("auth-feedback-error", isError);
  };

  const setBusy = (pending: boolean) => {
    busy = pending;
    content.setAttribute("aria-busy", String(pending));
    content
      .querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")
      .forEach((control) => {
        control.disabled = pending;
      });
  };

  const errorMessage = (error: unknown) => {
    const code =
      typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    const status =
      typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
    if (status === 429 || code === "TOO_MANY_REQUESTS")
      return "Un peu trop de tentatives. Attends un moment, puis réessaie.";
    if (
      [
        "INVALID_EMAIL_OR_PASSWORD",
        "INVALID_PASSWORD",
        "USER_NOT_FOUND",
        "CREDENTIAL_ACCOUNT_NOT_FOUND",
      ].includes(code)
    )
      return "Le courriel ou le mot de passe ne correspond pas. Vérifie-les et réessaie.";
    if (code === "EMAIL_NOT_VERIFIED")
      return "Confirme d’abord ton adresse courriel avec le lien reçu dans ta boîte de réception.";
    if (
      [
        "INVALID_TOKEN",
        "TOKEN_EXPIRED",
        "RESET_PASSWORD_TOKEN_EXPIRED",
        "INVALID_RESET_PASSWORD_TOKEN",
      ].includes(code)
    )
      return "Ce lien n’est plus valide. Demande un nouveau lien pour définir ton mot de passe.";
    if (code === "PASSWORD_TOO_SHORT") return "Choisis un mot de passe d’au moins 12 caractères.";
    if (code === "PASSWORD_TOO_LONG")
      return "Ton mot de passe doit contenir au maximum 128 caractères.";
    if (["FORBIDDEN", "ACCOUNT_NOT_ALLOWED", "SIGN_UP_DISABLED"].includes(code) || status === 403)
      return "Ce coin du camping est réservé à MJ et Yan. Utilise ton adresse invitée.";
    return "La connexion n’a pas fonctionné. Vérifie ton accès Internet et réessaie dans un instant.";
  };

  const updateUser = (user: AuthUser | null) => {
    currentUser = user;
    welcome.hidden = Boolean(user);
    document.documentElement.classList.toggle("auth-locked", !user);
    if (appRoot) {
      appRoot.inert = !user;
      if (user) appRoot.removeAttribute("aria-hidden");
      else appRoot.setAttribute("aria-hidden", "true");
    }
    syncWelcomeMotion();
    accountButton.textContent = user ? `Mon compte · ${user.name || "Campeur"}` : "Se connecter";
    accountButton.setAttribute(
      "aria-label",
      user ? `Ouvrir le compte de ${user.name || "mon compte"}` : "Se connecter au camping",
    );
    onSessionChange?.(user);
  };

  const refreshSession = async () => {
    const version = sessionVersion;
    const request = ++refreshRequest;
    try {
      const result = await auth.getSession();
      // A slow initial refresh must not erase a newer sign-in or sign-out.
      if (version !== sessionVersion || request !== refreshRequest || result.error) return;
      updateUser(result.data?.user ?? null);
      if (dialog.open && view === "account") render(currentUser ? "account" : "login");
    } catch {
      // A network failure is not evidence that the existing session ended.
    }
  };

  const clearResetURL = () => {
    const url = new URL(window.location.href);
    for (const parameter of ["reset-password", "token", "error"])
      url.searchParams.delete(parameter);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    resetToken = null;
  };

  function render(nextView: AuthView, message = "", isError = false) {
    view = nextView;
    const status = '<p class="auth-feedback" role="status" aria-live="polite" hidden></p>';
    const heading = (title: string, text: string) =>
      `<span class="auth-decoration" aria-hidden="true">✶</span><p class="auth-eyebrow">LE PETIT COIN DU CAMPING</p><h2 id="auth-title">${title}</h2><p class="auth-description">${text}</p>`;
    if (view === "account" && currentUser) {
      content.innerHTML = `${heading("Bienvenue au camping!", "Ton petit coin est ouvert.")}<div class="auth-profile"><span class="auth-avatar" aria-hidden="true"></span><div><strong class="auth-name"></strong><p class="auth-email"></p></div></div>${status}<button type="button" class="auth-primary" data-auth-action="logout">Me déconnecter</button><button type="button" class="auth-secondary" data-auth-action="request-reset">Changer mon mot de passe</button>`;
      content.querySelector(".auth-name")!.textContent = currentUser.name || "Mon compte";
      content.querySelector(".auth-email")!.textContent = currentUser.email;
      content.querySelector(".auth-avatar")!.textContent = (currentUser.name || "C")
        .slice(0, 1)
        .toLocaleUpperCase("fr-CA");
      emailDraft = currentUser.email;
    } else if (view === "request-reset") {
      content.innerHTML = `${heading("On te garde une place.", "Reçois un lien par courriel pour définir ton premier mot de passe ou en choisir un nouveau.")}<form id="auth-reset-request"><label for="auth-email">Ton adresse courriel</label><input id="auth-email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="ton@courriel.com" />${status}<button class="auth-primary" type="submit">Recevoir mon lien</button></form><button type="button" class="auth-secondary" data-auth-action="login">Revenir à la connexion</button>`;
      content.querySelector<HTMLInputElement>("#auth-email")!.value = emailDraft;
    } else if (view === "reset-password" && resetToken) {
      content.innerHTML = `${heading("Une nouvelle clé.", "Choisis ton mot de passe pour retrouver ton petit coin du camping.")}<form id="auth-reset-password"><label for="auth-new-password">Nouveau mot de passe</label><input id="auth-new-password" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128" aria-describedby="auth-password-help" /><p id="auth-password-help" class="auth-help">Au moins 12 caractères. Une longue phrase, c’est une bonne idée.</p><label for="auth-confirm-password">Confirme ton mot de passe</label><input id="auth-confirm-password" name="confirmation" type="password" autocomplete="new-password" required minlength="12" maxlength="128" />${status}<button class="auth-primary" type="submit">Enregistrer mon mot de passe</button></form><button type="button" class="auth-secondary" data-auth-action="request-reset">Demander un autre lien</button>`;
    } else {
      view = "login";
      content.innerHTML = `${heading("Entre, on t’attend.", "Un petit coin réservé à MJ et Yan.")}<form id="auth-login"><label for="auth-email">Ton adresse courriel</label><input id="auth-email" name="email" type="email" autocomplete="username" inputmode="email" required placeholder="ton@courriel.com" /><label for="auth-password">Ton mot de passe</label><input id="auth-password" name="password" type="password" autocomplete="current-password" required maxlength="128" />${status}<button class="auth-primary" type="submit">Me connecter</button></form><button type="button" class="auth-secondary" data-auth-action="request-reset">Définir ou réinitialiser mon mot de passe</button>`;
      content.querySelector<HTMLInputElement>("#auth-email")!.value = emailDraft;
    }
    feedback(message, isError);
    setBusy(false);
  }

  content.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    const form = event.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const formData = new FormData(form);
    const readText = (name: string) => {
      const value = formData.get(name);
      return typeof value === "string" ? value : "";
    };
    if (formData.has("email")) emailDraft = readText("email").trim();
    const password = readText("password");
    if (form.id === "auth-reset-password" && password !== readText("confirmation")) {
      feedback("Les deux mots de passe ne sont pas identiques. Essaie encore.", true);
      content.querySelector<HTMLInputElement>("#auth-confirm-password")?.focus();
      return;
    }
    feedback("Un instant…");
    setBusy(true);
    try {
      if (form.id === "auth-login") {
        const result = await auth.signIn.email({ email: emailDraft, password, rememberMe: true });
        if (result.error) {
          feedback(errorMessage(result.error), true);
          return;
        }
        sessionVersion++;
        if (result.data?.user) updateUser(result.data.user);
        await refreshSession();
        if (currentUser) {
          render("account", "Tu es connecté. Bon retour au camping!");
          dialog.close();
        } else
          feedback(
            "La connexion est faite, mais le compte n’a pas encore pu charger. Réessaie dans un instant.",
            true,
          );
      } else if (form.id === "auth-reset-request") {
        const result = await auth.requestPasswordReset({
          email: emailDraft,
          redirectTo: `${window.location.origin}/?reset-password=1`,
        });
        if (result.error) {
          feedback(errorMessage(result.error), true);
          return;
        }
        feedback(
          "Si cette adresse fait partie des comptes invités, un lien vient d’être demandé. Regarde tes courriels et tes indésirables.",
        );
      } else if (form.id === "auth-reset-password" && resetToken) {
        const result = await auth.resetPassword({ newPassword: password, token: resetToken });
        if (result.error) {
          feedback(errorMessage(result.error), true);
          return;
        }
        clearResetURL();
        sessionVersion++;
        await refreshSession();
        render("login", "Ton mot de passe est enregistré. Tu peux maintenant te connecter.");
      }
    } catch (error) {
      feedback(errorMessage(error), true);
    } finally {
      setBusy(false);
    }
  });

  content.addEventListener("click", async (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-auth-action]");
    if (!button || busy) return;
    const emailInput = content.querySelector<HTMLInputElement>("#auth-email");
    if (emailInput) emailDraft = emailInput.value.trim();
    if (button.dataset.authAction === "request-reset") {
      render("request-reset");
      content.querySelector<HTMLInputElement>("#auth-email")?.focus();
    }
    if (button.dataset.authAction === "login") render(currentUser ? "account" : "login");
    if (button.dataset.authAction === "logout") {
      setBusy(true);
      feedback("Déconnexion en cours…");
      try {
        const result = await auth.signOut();
        if (result.error) {
          feedback(errorMessage(result.error), true);
          return;
        }
        sessionVersion++;
        updateUser(null);
        render("login", "Tu es déconnecté. À bientôt au camping!");
      } catch (error) {
        feedback(errorMessage(error), true);
      } finally {
        setBusy(false);
      }
    }
  });

  dialog
    .querySelector<HTMLButtonElement>(".auth-close")!
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  showLogin = () => {
    if (!busy) render(resetToken ? "reset-password" : currentUser ? "account" : "login");
    if (!dialog.open) dialog.showModal();
  };
  accountButton.addEventListener("click", openLogin);
  window.addEventListener("focus", () => {
    void refreshSession();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refreshSession();
    syncWelcomeMotion();
  });
  updateUser(currentUser);
  void refreshSession();

  if (resetToken) showLogin();
  else if (initialURL.searchParams.get("reset-password") === "1") {
    render(
      "request-reset",
      "Ce lien est incomplet ou n’est plus valide. Demande un nouveau lien.",
      true,
    );
    dialog.showModal();
  }
}
