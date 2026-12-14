const ambientCanvas = document.getElementById("ambientCanvas");
const ambientCtx = ambientCanvas ? ambientCanvas.getContext("2d") : null;

let ambientActive = false;
let ambientColor = { r: 255, g: 255, b: 255 };
const orbs = Array.from({ length: 22 }, (_, i) => ({
  x: Math.random(),
  y: Math.random(),
  radius: 18 + (i % 5) * 16,
  vx: (Math.random() - 0.5) * 0.00045,
  vy: -0.00025 - Math.random() * 0.00035,
  phase: i * 0.7,
}));

function resizeAmbientCanvas() {
  if (!ambientCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ambientCanvas.width = Math.floor(window.innerWidth * dpr);
  ambientCanvas.height = Math.floor(window.innerHeight * dpr);
}

window.addEventListener("resize", resizeAmbientCanvas);
resizeAmbientCanvas();

function setAmbientState(isPlaying) {
  ambientActive = isPlaying;
}

function setAmbientTheme(r, g, b, isLight) {
  if (isLight) {
    ambientColor = { r: 30, g: 34, b: 44 };
  } else {
    ambientColor = {
      r: Math.min(255, Math.round(r * 0.45 + 145)),
      g: Math.min(255, Math.round(g * 0.45 + 145)),
      b: Math.min(255, Math.round(b * 0.45 + 145)),
    };
  }
}

function renderAmbientLoop(time = 0) {
  if (ambientCtx && ambientCanvas) {
    const w = ambientCanvas.width;
    const h = ambientCanvas.height;
    ambientCtx.clearRect(0, 0, w, h);

    const speedFactor = ambientActive ? 1.4 : 0.35;

    for (const orb of orbs) {
      orb.x += orb.vx * speedFactor;
      orb.y += orb.vy * speedFactor;

      if (orb.y < -0.15) {
        orb.y = 1.15;
        orb.x = Math.random();
      }
      if (orb.x < -0.15) orb.x = 1.15;
      if (orb.x > 1.15) orb.x = -0.15;

      const cx = orb.x * w;
      const cy = orb.y * h;
      const pulse = 0.85 + 0.18 * Math.sin(time * 0.0016 + orb.phase);
      const r = orb.radius * pulse * (window.devicePixelRatio || 1);

      const grad = ambientCtx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2);
      const alpha = ambientActive ? 0.11 : 0.045;
      grad.addColorStop(0, `rgba(${ambientColor.r}, ${ambientColor.g}, ${ambientColor.b}, ${alpha})`);
      grad.addColorStop(1, `rgba(${ambientColor.r}, ${ambientColor.g}, ${ambientColor.b}, 0)`);

      ambientCtx.fillStyle = grad;
      ambientCtx.beginPath();
      ambientCtx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      ambientCtx.fill();
    }
  }

  requestAnimationFrame(renderAmbientLoop);
}

renderAmbientLoop();
