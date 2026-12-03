import { gsap } from "gsap";
import "./flight.css";

declare global {
  interface Window {
    __timelines?: Record<string, gsap.core.Timeline>;
  }
}
// HyperFrames owns play/pause and seeking; no autonomous CSS animation or timer.
const timeline = gsap.timeline({ paused: true });
const stars = document.querySelector<HTMLDivElement>("#flight-stars")!;
const snow = document.querySelector<HTMLDivElement>("#flight-snow")!;
const trail = document.querySelector<HTMLDivElement>("#flight-trail")!;
const forest = document.querySelector<HTMLDivElement>("#flight-forest")!;
for (let i = 0; i < 42; i++) {
  const star = document.createElement("span");
  star.className = "flight-star";
  star.textContent = i % 4 ? "·" : "✦";
  star.style.cssText = `left:${70 + ((i * 239) % 1780)}px;top:${30 + ((i * 137) % 760)}px;font-size:${14 + (i % 4) * 7}px`;
  stars.appendChild(star);
  timeline.fromTo(
    star,
    { opacity: 0.25 },
    { opacity: 0.8, duration: 1.5, repeat: 7, yoyo: true, ease: "sine.inOut" },
    0,
  );
}
for (let i = 0; i < 36; i++) {
  const flake = document.createElement("span");
  flake.className = "flight-snowflake";
  flake.textContent = i % 6 ? "•" : "✧";
  flake.style.cssText = `left:${(i * 167) % 1920}px;font-size:${8 + (i % 4) * 5}px;opacity:${0.25 + (i % 3) * 0.1}`;
  snow.appendChild(flake);
  const initial = -80 + ((i * 97) % 1240);
  timeline.fromTo(
    flake,
    { y: initial, x: 0 },
    {
      y: initial + 1240,
      x: 0,
      duration: 12,
      ease: "none",
      modifiers: { y: (value: string) => `${((parseFloat(value) + 80) % 1240) - 80}px` },
    },
    0,
  );
}
for (let i = 0; i < 9; i++) {
  const tree = document.createElement("span");
  tree.className = "flight-tree";
  tree.style.cssText = `left:${-90 + i * 254}px;transform:scale(${0.5 + (i % 3) * 0.22})`;
  forest.appendChild(tree);
}
// The complete journey returns to its original position and pose at 12 seconds.
timeline
  .set(".flight-angel", { x: 0, y: 0, rotation: 0, scale: 1 }, 0)
  .to(
    ".flight-angel",
    { y: 20, scaleY: 0.96, rotation: -3, duration: 0.65, ease: "power2.inOut" },
    0.35,
  )
  .to(
    ".flight-angel",
    { x: 140, y: -260, scale: 1, rotation: 7, duration: 1.6, ease: "power2.out" },
    1,
  )
  .to(
    ".flight-angel",
    { x: -210, y: -305, scale: 0.9, rotation: -11, duration: 2.1, ease: "sine.inOut" },
    2.6,
  )
  .to(
    ".flight-angel",
    { x: -680, y: -165, scale: 0.83, rotation: -17, duration: 2, ease: "sine.inOut" },
    4.7,
  )
  .to(
    ".flight-angel",
    { x: -340, y: -265, scale: 0.9, rotation: 12, duration: 1.7, ease: "sine.inOut" },
    6.7,
  )
  .to(
    ".flight-angel",
    { x: 0, y: -155, scale: 1, rotation: 5, duration: 1.6, ease: "sine.inOut" },
    8.4,
  )
  .to(".flight-angel", { x: 0, y: 0, scale: 1, rotation: 0, duration: 2, ease: "sine.inOut" }, 10);
timeline
  .to(".flight-shadow", { scale: 0.3, opacity: 0.2, duration: 1.6, ease: "sine.inOut" }, 1)
  .to(".flight-shadow", { scale: 1, opacity: 1, duration: 2, ease: "sine.inOut" }, 10);
timeline
  .to(".flight-copy", { opacity: 0, y: -30, duration: 0.8, ease: "sine.inOut" }, 2.3)
  .fromTo(
    ".flight-caption",
    { opacity: 0, y: 25 },
    { opacity: 1, y: 0, duration: 0.9, ease: "sine.inOut" },
    3.2,
  )
  .to(".flight-caption", { opacity: 0, y: -20, duration: 0.7, ease: "sine.inOut" }, 5)
  .to(".flight-copy", { opacity: 1, y: 0, duration: 1, ease: "sine.inOut" }, 10.8);
timeline.to(
  ".flight-fire",
  { scale: 0.85, duration: 1, repeat: 11, yoyo: true, ease: "sine.inOut" },
  0,
);
// Golden dust follows the same flight path, with each puff appearing once per loop.
const points = [
  [1450, 650],
  [1500, 480],
  [1440, 350],
  [1300, 300],
  [1090, 310],
  [880, 350],
  [700, 420],
  [650, 520],
  [800, 510],
  [1020, 400],
  [1250, 430],
  [1320, 600],
];
points.forEach(([x, y], i) => {
  const spark = document.createElement("span");
  spark.className = "flight-spark";
  spark.textContent = i % 2 ? "✧" : "✦";
  spark.style.left = `${x}px`;
  spark.style.top = `${y}px`;
  trail.appendChild(spark);
  timeline.set(spark, { opacity: 0, scale: 0.2 }, 0).fromTo(
    spark,
    { opacity: 0.8, scale: 0.3, y: 0, rotation: 0 },
    {
      opacity: 0,
      scale: 1.5,
      y: 80,
      rotation: 70,
      duration: 1.6,
      ease: "sine.out",
      immediateRender: false,
    },
    1 + i * 0.7,
  );
});
window.__timelines ??= {};
window.__timelines["mj-flight"] = timeline;
timeline.seek(0.001);
document.documentElement.dataset.compositionDuration = String(timeline.duration());
document.documentElement.dataset.compositionReady = "true";
