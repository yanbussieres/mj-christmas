import { gsap } from "gsap";
import "./montage.css";

declare global {
  interface Window {
    __timelines?: Record<string, gsap.core.Timeline>;
  }
}

// HyperFrames owns playback. Every frame below is derived from this paused timeline.
const timeline = gsap.timeline({ paused: true });
const lights = document.querySelector<HTMLDivElement>("#film-lights")!;
const confetti = document.querySelector<HTMLDivElement>("#confetti")!;
for (let index = 0; index < 24; index++) {
  const bulb = document.createElement("i");
  bulb.className = `film-bulb bulb-${index % 4}`;
  lights.appendChild(bulb);
  timeline.fromTo(
    bulb,
    { opacity: 0.55 },
    { opacity: 1, duration: 1.4, repeat: 28, yoyo: true, ease: "sine.inOut" },
    (index % 4) * 0.2,
  );
}
for (let index = 0; index < 55; index++) {
  const flake = document.createElement("span");
  flake.className = `film-confetti confetti-${index % 4}`;
  flake.textContent = index % 5 === 0 ? "✦" : index % 3 === 0 ? "•" : "✧";
  flake.style.left = `${(index * 137) % 1920}px`;
  flake.style.fontSize = `${18 + (index % 5) * 9}px`;
  confetti.appendChild(flake);
  const startY = -150 + ((index * 47) % 1230);
  timeline.fromTo(
    flake,
    { y: startY, x: 0, rotation: 0 },
    {
      y: startY + 42 * (120 + (index % 7) * 12),
      x: ((index % 2) * 2 - 1) * 120,
      rotation: (index % 2 ? 1 : -1) * 1800,
      duration: 42,
      ease: "none",
      modifiers: { y: (value: string) => `${((Number.parseFloat(value) + 150) % 1380) - 150}px` },
    },
    0,
  );
}

const scenes = [
  { id: "intro", start: 0, end: 6 },
  { id: "memories", start: 6, end: 17 },
  { id: "trio", start: 17, end: 26 },
  { id: "gift-one", start: 26, end: 32 },
  { id: "gift-two", start: 32, end: 37 },
  { id: "birthday", start: 37, end: 42 },
];
for (const scene of scenes) {
  timeline.set(`#${scene.id}`, { opacity: 1 }, scene.start);
  if (scene.end < 42) timeline.set(`#${scene.id}`, { opacity: 0 }, scene.end);
  if (scene.id !== "intro") {
    timeline.fromTo(
      `#${scene.id} .scene-inner`,
      { opacity: 0, scale: 0.92, y: 45 },
      { opacity: 1, scale: 1, y: 0, duration: 0.65, ease: "power3.out" },
      scene.start,
    );
    if (document.querySelector(`#${scene.id} .eyebrow`))
      timeline.fromTo(
        `#${scene.id} .eyebrow`,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" },
        scene.start + 0.1,
      );
    timeline.fromTo(
      `#${scene.id} h1, #${scene.id} h2`,
      { opacity: 0, y: 70, rotation: -3 },
      { opacity: 1, y: 0, rotation: 0, duration: 0.8, ease: "back.out(1.4)" },
      scene.start + 0.15,
    );
    if (document.querySelector(`#${scene.id} .subline, #${scene.id} .fineprint`))
      timeline.fromTo(
        `#${scene.id} .subline, #${scene.id} .fineprint`,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.55, stagger: 0.1 },
        scene.start + 0.75,
      );
  }
  if (scene.end < 42)
    timeline.to(
      `#${scene.id} .scene-inner`,
      { opacity: 0, scale: 1.06, y: -15, duration: 0.3, ease: "power2.in" },
      scene.end - 0.3,
    );
}

timeline.fromTo(
  "#intro .film-symbol",
  { scale: 0, rotation: -15 },
  { scale: 1, rotation: 0, duration: 1.2, ease: "elastic.out(1, 0.5)" },
  0.25,
);
timeline.to(
  "#intro em",
  { color: "#e7b85b", duration: 1.5, yoyo: true, repeat: 1, ease: "sine.inOut" },
  2,
);

const memoryPhotos = [
  { selector: ".photo-a", x: -700, y: 500, rotation: -8, at: 6.7 },
  { selector: ".photo-b", x: 700, y: -500, rotation: 7, at: 7.4 },
  { selector: ".photo-c", x: -700, y: -300, rotation: 6, at: 9.4 },
  { selector: ".photo-d", x: 700, y: 400, rotation: -6, at: 10.4 },
];
for (const photo of memoryPhotos) {
  timeline.fromTo(
    photo.selector,
    { x: photo.x, y: photo.y, scale: 0.5, rotation: photo.rotation * 3, opacity: 0 },
    {
      x: 0,
      y: 0,
      scale: 1,
      rotation: photo.rotation,
      opacity: 1,
      duration: 1.05,
      ease: "back.out(1.2)",
    },
    photo.at,
  );
  timeline.fromTo(
    `${photo.selector} img`,
    { scale: 1.02 },
    { scale: 1.12, duration: 6.5, ease: "none" },
    photo.at,
  );
}
timeline.to(
  ".photo-a, .photo-b",
  { y: -28, duration: 1.5, yoyo: true, repeat: 3, ease: "sine.inOut" },
  8,
);
timeline.to(
  ".photo-c, .photo-d",
  { y: 20, duration: 1.8, yoyo: true, repeat: 2, ease: "sine.inOut" },
  11,
);

const guests = [
  { selector: ".guest-a", rotation: -9, at: 17.6 },
  { selector: ".guest-b", rotation: 1, at: 18.2 },
  { selector: ".guest-c", rotation: 8, at: 18.8 },
];
for (const guest of guests) {
  timeline.fromTo(
    guest.selector,
    { y: 950, scale: 0.55, rotation: guest.rotation * 4, opacity: 0 },
    { y: 0, scale: 1, rotation: guest.rotation, opacity: 1, duration: 1.1, ease: "back.out(1.6)" },
    guest.at,
  );
  timeline.fromTo(
    `${guest.selector} img`,
    { scale: 1 },
    { scale: 1.12, duration: 5, ease: "sine.inOut" },
    guest.at + 1,
  );
  timeline.to(
    guest.selector,
    {
      rotation: guest.rotation + 4,
      y: -15,
      duration: 1.2,
      repeat: 3,
      yoyo: true,
      ease: "sine.inOut",
    },
    guest.at + 1.3,
  );
}
timeline.fromTo(
  ".guest-b figcaption",
  { scale: 1 },
  { scale: 1.15, duration: 0.7, repeat: 3, yoyo: true, ease: "sine.inOut" },
  21,
);
timeline.fromTo(
  "#gift-one .film-symbol",
  { scale: 0.4, rotation: -35 },
  { scale: 1, rotation: 0, duration: 1, ease: "back.out(2)" },
  26.3,
);
timeline.fromTo(
  "#gift-two .film-symbol",
  { rotation: -140, scale: 0 },
  { rotation: 12, scale: 1, duration: 1.1, ease: "back.out(2)" },
  32.3,
);
timeline.fromTo(
  ".gift-value",
  { scale: 0.2, opacity: 0, rotation: -8 },
  { scale: 1, opacity: 1, rotation: -4, duration: 0.9, ease: "elastic.out(1,0.6)" },
  32.8,
);
timeline.fromTo(
  "#birthday .film-symbol",
  { y: -450, rotation: 25 },
  { y: 0, rotation: 0, duration: 1, ease: "bounce.out" },
  37.2,
);
timeline.to(
  "#birthday em",
  { scale: 1.07, duration: 0.8, repeat: 3, yoyo: true, ease: "sine.inOut" },
  38.3,
);
// The snow layer ends at exactly 42 seconds, fixing the composition duration.
window.__timelines ??= {};
window.__timelines["camping-film"] = timeline;
timeline.seek(0.001);
document.documentElement.dataset.compositionDuration = String(timeline.duration());
document.documentElement.dataset.compositionReady = "true";
