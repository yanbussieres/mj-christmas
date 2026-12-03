// Animate the existing photo at runtime; keep the source photo and its smile intact.
// The mouth coordinates are specific to bonne-fete-portrait.png (302 × 430).
export function setupTalkingPortrait(photo: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.className = "birthday-guest-mouth";
  canvas.width = 302;
  canvas.height = 430;
  canvas.setAttribute("aria-hidden", "true");
  photo.parentNode?.insertBefore(canvas, photo.nextSibling);
  const context = canvas.getContext("2d");
  const patch = document.createElement("canvas");
  patch.width = 302;
  patch.height = 430;
  const mouth = patch.getContext("2d");
  let frame = 0;
  let openness = 0;

  function reset() {
    cancelAnimationFrame(frame);
    openness = 0;
    canvas.hidden = true;
    canvas.dataset.openness = "0";
  }
  reset();

  function start(analyser: AnalyserNode) {
    reset();
    if (!context || !mouth) return;
    const samples = new Float32Array(analyser.fftSize);
    function draw() {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length,
      );
      const target = Math.min(1, Math.max(0, (rms - 0.012) * 10));
      openness += (target - openness) * (target > openness ? 0.65 : 0.3);
      canvas.dataset.openness = openness.toFixed(3);
      if (photo.complete && photo.naturalWidth && context && mouth) {
        canvas.hidden = openness < 0.025;
        context.clearRect(0, 0, 302, 430);
        context.drawImage(photo, 0, 0, 302, 430);
        mouth.clearRect(0, 0, 302, 430);
        // Gently open the smiling lips and lower jaw; feather the patch into the face.
        const opening = openness * 11;
        mouth.drawImage(photo, 102, 276, 110, 76, 102, 276, 110, 76 + opening);
        mouth.globalCompositeOperation = "destination-in";
        mouth.save();
        mouth.translate(157, 313 + opening * 0.45);
        mouth.scale(1, 0.72);
        const feather = mouth.createRadialGradient(0, 0, 26, 0, 0, 56);
        feather.addColorStop(0, "#000");
        feather.addColorStop(1, "transparent");
        mouth.fillStyle = feather;
        mouth.fillRect(-60, -60, 120, 120);
        mouth.restore();
        mouth.globalCompositeOperation = "source-over";
        context.drawImage(patch, 0, 0);
      }
      frame = requestAnimationFrame(draw);
    }
    draw();
  }
  return { start, reset };
}
