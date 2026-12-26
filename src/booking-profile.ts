type Profile = {
  name: string;
  phone: string;
  photo: string | null;
  consent: boolean;
  smsEnabled: boolean;
  canViewLogs: boolean;
};

async function portrait(file: File) {
  if (file.size > 10_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error();
  const bitmap = await createImageBitmap(file);
  const size = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  canvas
    .getContext("2d")!
    .drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      160,
      160,
    );
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.85);
}

export async function setupCalendarProfile(container: HTMLElement) {
  const root = document.createElement("div");
  container.insertBefore(root, container.querySelector(".auth-profile")!.nextSibling);
  const url = "/api/booking-profile";
  let profile: Profile;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error();
    profile = (await response.json()) as Profile;
  } catch {
    root.textContent = "Impossible de charger le profil du calendrier.";
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `<details class="calendar-settings"><summary>Mon profil de rendez-vous</summary>
    <form>
    <label>Nom affiché<input name="display" maxlength="48" required></label>
    <label>Photo de profil<input type="file" accept="image/jpeg,image/png,image/webp"></label>
    <button type="button" class="auth-secondary" data-clear>Retirer la photo</button>
    <p class="auth-help">Seuls Marie-Jade et Yan ont accès au calendrier. Ton numéro est associé à ton compte.</p>
    <label>Mon numéro autorisé<input type="tel" readonly></label>
    <label class="calendar-consent"><input type="checkbox">Je veux recevoir les avis de rendez-vous par texto, comme hôte ou comme personne invitée.</label>
    <p class="auth-help">Si tu désactives les textos, tu ne pourras plus recevoir de nouvelles invitations.</p>
    <p class="auth-help">Fréquence variable. Des frais peuvent s’appliquer. Réponds STOP pour arrêter.</p>
    <button class="auth-primary">Enregistrer mon profil</button>
    <button type="button" class="auth-secondary" data-test>M’envoyer un texto d’essai</button>
    <p class="calendar-feedback" role="status" hidden></p>
    </form></details>`;
  if (profile.canViewLogs) {
    const link = document.createElement("a");
    link.href = "/logs";
    link.textContent = "Journal des textos";
    root.insertBefore(link, root.firstChild);
  }
  const form = root.querySelector("form")!;
  const name = form.querySelector<HTMLInputElement>("[name=display]")!;
  const phone = form.querySelector<HTMLInputElement>("[type=tel]")!;
  const consent = form.querySelector<HTMLInputElement>("[type=checkbox]")!;
  const file = form.querySelector<HTMLInputElement>("[type=file]")!;
  const clear = form.querySelector<HTMLButtonElement>("[data-clear]")!;
  const test = form.querySelector<HTMLButtonElement>("[data-test]")!;
  if (import.meta.env.DEV) {
    test.textContent = "Simuler un texto d’essai";
    const link = document.createElement("a");
    link.href = "/__dev/sms";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Ouvrir la boîte de textos locale ↗";
    test.insertAdjacentElement("afterend", link);
  }
  const feedback = form.querySelector<HTMLElement>("[role=status]")!;
  const avatar = container.querySelector<HTMLElement>(".auth-avatar")!;
  const label = container.querySelector<HTMLElement>(".auth-name")!;
  name.value = profile.name;
  phone.value = profile.phone;
  consent.checked = profile.consent;
  let photo = profile.photo;
  function preview() {
    avatar.textContent = (name.value[0] || "?").toUpperCase();
    if (photo) {
      const img = new Image();
      img.alt = "";
      img.src = photo;
      avatar.replaceChildren(img);
    }
    clear.hidden = !photo;
  }
  function status(text: string) {
    feedback.textContent = text;
    feedback.hidden = !text;
  }
  function sync() {
    test.hidden = !profile.smsEnabled || !profile.consent || !consent.checked;
  }
  label.textContent = profile.name;
  sync();
  preview();
  form.oninput = () => {
    sync();
    status("");
  };
  clear.onclick = () => {
    file.value = "";
    photo = null;
    preview();
  };
  file.onchange = async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    try {
      const image = await portrait(selected);
      if (file.files?.[0] === selected) {
        photo = image;
        preview();
      }
    } catch {
      file.value = "";
      status("Choisis une image JPEG, PNG ou WebP de moins de 10 Mo.");
    }
  };
  async function submit(action: "test" | "save") {
    const input = {
      name: name.value.trim(),
      photo,
      consent: consent.checked,
    };
    const controls = form.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input,button");
    controls.forEach((control) => (control.disabled = true));
    status("Un instant…");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "test" ? { action } : { action, ...input }),
      });
      const result = (await response.json()) as { message: string; error: string };
      if (!root.isConnected) return;
      if (response.ok && action === "save") {
        profile = { ...profile, ...input };
        label.textContent = profile.name;
        preview();
      }
      status(response.ok ? result.message : result.error);
    } catch {
      status("La demande a échoué. Vérifie ta connexion.");
    } finally {
      controls.forEach((control) => (control.disabled = false));
      sync();
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    event.stopPropagation();
    void submit("save");
  };
  test.onclick = () => void submit("test");
}
