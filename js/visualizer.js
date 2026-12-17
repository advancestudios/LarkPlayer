// Espectro en tiempo real. Cadena: audio → EQ → analizador → volumen → altavoces.
// El analizador va antes del volumen para que las barras no se encojan al bajarlo.
const BANDS = 52;
const MIN_HZ = 40;
const MAX_HZ = 16000;
const DB_FLOOR = -78;
const DB_CEIL = -18;

let audioCtx = null;
let analyserNode = null;
let gainNode = null;
let lowFilter = null;
let midFilter = null;
let highFilter = null;
let spectrumData = null;
let outputVolume = 1;
let eqGains = [0, 0, 0];
let spectrumEnabled = true;
let spectrumStyle = "rise";
let spectrumRgb = [240, 180, 230];
let lastFrame = performance.now();

const levels = new Float32Array(BANDS);
const peaks = new Float32Array(BANDS);
const peakSpeed = new Float32Array(BANDS);

function connectAudioVisualizer(element) {
  if (!audioCtx) {
    audioCtx = new AudioContext({ latencyHint: "interactive" });
    lowFilter = new BiquadFilterNode(audioCtx, { type: "lowshelf", frequency: 80 });
    midFilter = new BiquadFilterNode(audioCtx, { type: "peaking", frequency: 1000, Q: 1.1 });
    highFilter = new BiquadFilterNode(audioCtx, { type: "highshelf", frequency: 8000 });
    // 4096 puntos ≈ 12 Hz por casilla: separa bien los graves sin retrasarse
    analyserNode = new AnalyserNode(audioCtx, { fftSize: 4096, smoothingTimeConstant: 0 });
    gainNode = new GainNode(audioCtx, { gain: outputVolume });
    spectrumData = new Float32Array(analyserNode.frequencyBinCount);
    audioCtx.createMediaElementSource(element)
      .connect(lowFilter).connect(midFilter).connect(highFilter)
      .connect(analyserNode).connect(gainNode).connect(audioCtx.destination);
    element.volume = 1;
    element.muted = false;
    setEqGains(...eqGains);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function setOutputVolume(element, value) {
  outputVolume = value;
  if (gainNode) gainNode.gain.value = value;
  else element.volume = value;
}

function setEqGains(low, mid, high) {
  eqGains = [low, mid, high];
  if (!lowFilter) return;
  lowFilter.gain.value = low;
  midFilter.gain.value = mid;
  highFilter.gain.value = high;
}

function setSpectrumTheme(r, g, b) {
  spectrumRgb = [r, g, b].map((v) => Math.round(v + (255 - v) * 0.55));
}

const setSpectrumStyle = (style) => (spectrumStyle = style);
const setSpectrumEnabled = (enabled) => (spectrumEnabled = enabled);

// Nivel (0..1) de cada banda, repartidas en escala logarítmica de frecuencia
function readBands(out) {
  analyserNode.getFloatFrequencyData(spectrumData);
  const binHz = audioCtx.sampleRate / analyserNode.fftSize;
  const at = (pos) => {
    const i = Math.floor(pos);
    const a = Math.max(-140, spectrumData[i]);
    const b = Math.max(-140, spectrumData[i + 1] ?? -140);
    return a + (b - a) * (pos - i);
  };
  const ratio = MAX_HZ / MIN_HZ;
  for (let i = 0; i < BANDS; i++) {
    const from = (MIN_HZ * ratio ** (i / BANDS)) / binHz;
    const to = (MIN_HZ * ratio ** ((i + 1) / BANDS)) / binHz;
    // En graves una banda es más estrecha que una casilla: se interpola
    let db = Math.max(at(from), at(to));
    for (let k = Math.ceil(from); k < to; k++) db = Math.max(db, spectrumData[k]);
    // Compensa que la música tiene menos energía en agudos (+3 dB por octava)
    db += 3 * Math.log2((MIN_HZ * ratio ** ((i + 0.5) / BANDS)) / 1000);
    out[i] = Math.min(1, Math.max(0, (db - DB_FLOOR) / (DB_CEIL - DB_FLOOR))) ** 1.4;
  }
}

const target = new Float32Array(BANDS);
function updateLevels(dt, playing) {
  if (playing && analyserNode) readBands(target);
  else target.fill(0);
  const rise = 1 - Math.exp(-dt / 0.018); // sube casi al instante
  const fall = 1 - Math.exp(-dt / 0.13);  // baja con suavidad
  for (let i = 0; i < BANDS; i++) {
    levels[i] += (target[i] - levels[i]) * (target[i] > levels[i] ? rise : fall);
    if (levels[i] >= peaks[i]) {
      peaks[i] = levels[i];
      peakSpeed[i] = 0;
    } else {
      peakSpeed[i] += 2.2 * dt; // los topes caen con gravedad
      peaks[i] = Math.max(levels[i], peaks[i] - peakSpeed[i] * dt);
    }
  }
}

/* ---------- Estilos ---------- */
const rgba = (alpha) => `rgba(${spectrumRgb.join(",")},${alpha})`;

function fade(ctx, h, top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgba(top));
  g.addColorStop(1, rgba(bottom));
  return g;
}

// Agrupa las bandas cuando hay poco ancho
function resample(source, count) {
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * BANDS) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * BANDS) / count));
    return Math.max(...source.subarray(from, to));
  });
}

function drawBars(ctx, w, h, dpr, caps) {
  const count = Math.min(BANDS, Math.floor(w / (5 * dpr)));
  const step = w / count;
  const width = Math.max(dpr, step * 0.62);
  const bars = resample(levels, count);
  const tops = caps ? resample(peaks, count) : null;
  const room = h - (caps ? 5 * dpr : 0);
  for (let i = 0; i < count; i++) {
    const height = Math.max(1.5 * dpr, bars[i] * room);
    const x = i * step + (step - width) / 2;
    const g = ctx.createLinearGradient(0, h - height, 0, h);
    g.addColorStop(0, rgba(0.35 + bars[i] * 0.65));
    g.addColorStop(1, rgba(0.18));
    ctx.fillStyle = g;
    if (caps) {
      ctx.beginPath();
      ctx.roundRect(x, h - height, width, height, [width / 2, width / 2, 0, 0]);
      ctx.fill();
    } else ctx.fillRect(Math.round(x), Math.round(h - height), Math.round(width), Math.round(height)); // Rise: puntas cuadradas
    if (caps) {
      ctx.fillStyle = rgba(0.95);
      ctx.fillRect(x, h - Math.max(1.5 * dpr, tops[i] * room) - 4 * dpr, width, 2 * dpr);
    }
  }
}

function drawCurve(ctx, w, h, values, fill, stroke) {
  const step = w / (values.length - 1);
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h - values[0] * h);
  for (let i = 1; i < values.length; i++) {
    const mid = (values[i - 1] + values[i]) / 2;
    ctx.quadraticCurveTo((i - 1) * step, h - values[i - 1] * h, (i - 0.5) * step, h - mid * h);
  }
  ctx.lineTo(w, h - values[values.length - 1] * h);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

const STYLES = {
  harmony(ctx, w, h) {
    // Tres ondas superpuestas: graves, medios y agudos
    const third = Math.floor(BANDS / 3);
    ctx.globalCompositeOperation = "lighter";
    for (let layer = 0; layer < 3; layer++) {
      const part = levels.subarray(layer * third, layer === 2 ? BANDS : (layer + 1) * third);
      const points = Array.from({ length: 24 }, (_, i) => {
        const x = i / 23;
        // Cada banda forma una colina centrada en una zona distinta
        const spread = Math.exp(-(((x - (0.25 + layer * 0.25)) / 0.22) ** 2));
        return part[Math.floor(x * (part.length - 1))] * (0.55 + 0.65 * spread) * Math.sin(Math.PI * x) ** 0.25;
      });
      drawCurve(ctx, w, h, points, fade(ctx, h, 0.85, 0.18));
    }
    ctx.globalCompositeOperation = "source-over";
  },
  bounce: (ctx, w, h, dpr) => drawBars(ctx, w, h, dpr, true),
  rise: (ctx, w, h, dpr) => drawBars(ctx, w, h, dpr, false),
  flow(ctx, w, h, dpr) {
    const values = resample(levels, 32);
    const smooth = values.map((v, i) => (v * 2 + (values[i - 1] ?? v) + (values[i + 1] ?? v)) / 4);
    ctx.lineWidth = 1.5 * dpr;
    drawCurve(ctx, w, h, smooth, fade(ctx, h, 0.6, 0.06), rgba(0.85));
  },
};

function renderSpectrum(time) {
  const dt = Math.min(0.05, Math.max(0.001, (time - lastFrame) / 1000));
  lastFrame = time;
  const player = document.getElementById("audioPlayer");
  updateLevels(dt, !player.paused);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const canvas of document.querySelectorAll("canvas[data-spectrum]")) {
    if (!canvas.clientWidth) continue;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    // Los lienzos con estilo propio son las vistas previas del selector
    const preview = canvas.dataset.spectrum;
    if (preview || spectrumEnabled) STYLES[preview || spectrumStyle](ctx, w, h, dpr);
  }
  requestAnimationFrame(renderSpectrum);
}

requestAnimationFrame(renderSpectrum);
