const $ = (id) => document.getElementById(id);
const media = $("audioPlayer");
const prefs = Object.assign(
  { lang: "es", theme: "system", colors: ["#0c1018", "#171d2b", "#188cff"], volume: 1, shuffle: false, repeat: "off", eq: [0, 0, 0], visualizer: true, vizStyle: "rise", motion: "elastic" },
  Store.loadPrefs()
);

let tracks = [];
let playlists = [];
let queue = [];          // ids en orden de reproducción
let queueSource = [];    // mismo contenido sin mezclar
let currentId = null;
let muted = false;
let view = { category: "songs", group: null };
let sort = { key: null, asc: true };

const AUDIO_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus|wma)$/i;
const VIDEO_RE = /\.(mp4|webm|mkv|mov|m4v|ogv)$/i;
const COVERS = [
  { rgb: [27, 67, 168], c1: "#173778", c2: "#0b1938", accent: "#2b6ef2", gradient: "linear-gradient(135deg,#1565c0,#00acc1)" },
  { rgb: [185, 48, 28], c1: "#6e2212", c2: "#2e0c06", accent: "#e85d35", gradient: "linear-gradient(135deg,#bf360c,#ff7043)" },
  { rgb: [182, 36, 108], c1: "#6b1946", c2: "#2b081b", accent: "#d9387a", gradient: "linear-gradient(135deg,#f9a825,#d81b60)" },
  { rgb: [34, 130, 72], c1: "#184d2c", c2: "#092112", accent: "#2e9e5b", gradient: "linear-gradient(135deg,#2e7d32,#81c784)" },
  { rgb: [108, 42, 178], c1: "#3d1a66", c2: "#19092e", accent: "#8c46e0", gradient: "linear-gradient(135deg,#4a148c,#ff5252)" },
  { rgb: [68, 92, 114], c1: "#263645", c2: "#10171f", accent: "#567794", gradient: "linear-gradient(135deg,#37474f,#78909c)" },
];

/* ---------- Utilidades ---------- */
const t = (key) => (I18N_VALUES[prefs.lang] || I18N_VALUES.es)[I18N_KEYS.indexOf(key)] || key;
const byId = (id) => tracks.find((x) => x.id === id);
const save = () => Store.savePrefs(prefs);
const persist = (name, value) => Store.put(name, value).catch((e) => console.warn("No se pudo guardar", e));
const record = ({ url, coverUrl, missing, ...rest }) => rest;
const saveTrack = (track) => persist("tracks", record(track));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatTime(s) {
  if (!Number.isFinite(s) || s <= 0) return "0:00";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.remove("is-hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.add("is-hidden"), 2600);
}

const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const coverTheme = (track) => COVERS[hash(track.album || track.title) % COVERS.length];

function paintCover(node, track) {
  node.replaceChildren();
  if (track?.coverUrl) {
    const img = el("img");
    img.src = track.coverUrl;
    img.alt = "";
    node.append(img);
  } else {
    node.textContent = track ? (track.title[0] || "♪").toUpperCase() : "♪";
  }
  node.style.background = track ? coverTheme(track).gradient : "";
}

/* ---------- Importar ---------- */
function hydrate(track) {
  if (track.path && window.desktop) track.url = window.desktop.urlFor(track.path);
  else if (track.blob) track.url = URL.createObjectURL(track.blob);
  if (track.cover) track.coverUrl = URL.createObjectURL(track.cover);
  return track;
}

async function importFiles(fileList) {
  const files = Array.from(fileList || []);
  const base = (name) => name.replace(/\.[^.]+$/, "").toLowerCase();
  const lrc = new Map();
  for (const f of files.filter((f) => /\.lrc$/i.test(f.name))) lrc.set(base(f.name), await f.text());

  let added = 0;
  for (const file of files) {
    const isVideo = VIDEO_RE.test(file.name) && !file.type.startsWith("audio/");
    if (!isVideo && !AUDIO_RE.test(file.name) && !file.type.startsWith("audio/")) continue;

    const path = window.desktop?.pathFor(file) || "";
    const id = path || `${file.webkitRelativePath || file.name}|${file.size}|${file.lastModified}`;
    if (byId(id)) continue;

    const tags = await Tags.read(file);
    const [namePart, ...rest] = file.name.replace(/\.[^.]+$/, "").split(" - ");
    const parts = (path || file.webkitRelativePath || "").split(/[\\/]/);
    const track = {
      id,
      title: tags.title || namePart.trim(),
      artist: tags.artist || rest.join(" - ").trim(),
      album: tags.album || "",
      lyrics: lrc.get(base(file.name)) || tags.lyrics || "",
      cover: tags.cover || null,
      folder: parts.length > 1 ? parts.slice(0, -1).join("/") : "",
      video: isVideo,
      duration: 0,
      liked: false,
      added: Date.now() + added,
      ...(path ? { path } : { blob: file }),
    };
    tracks.push(hydrate(track));
    await saveTrack(track);
    added++;
    if (added % 20 === 0) render();
  }

  // Un .lrc suelto se asigna a la canción con el mismo nombre
  for (const track of tracks) {
    const text = lrc.get(base((track.path || track.id.split("|")[0]).split(/[\\/]/).pop()));
    if (text && text !== track.lyrics) {
      track.lyrics = text;
      saveTrack(track);
      if (track.id === currentId) showLyrics();
    }
  }
  render();
  if (added) readDurations();
}

let readingDurations = false;
async function readDurations() {
  if (readingDurations) return;
  readingDurations = true;
  const probe = document.createElement("video");
  probe.preload = "metadata";
  for (const track of tracks.filter((x) => !x.duration && !x.missing)) {
    const ok = await new Promise((resolve) => {
      probe.onloadedmetadata = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = track.url;
    });
    if (ok && Number.isFinite(probe.duration)) {
      track.duration = probe.duration;
      saveTrack(track);
      render();
    } else if (!ok) {
      track.missing = true;
      render();
    }
  }
  probe.removeAttribute("src");
  readingDurations = false;
}

/* ---------- Vistas ---------- */
function baseList() {
  const { category, group } = view;
  if (category === "videos") return tracks.filter((x) => x.video);
  if (category === "favorites") return tracks.filter((x) => x.liked);
  if (category === "folders") return tracks.filter((x) => x.folder === group);
  if (category === "playlists") return (playlists.find((p) => p.id === group)?.ids || []).map(byId).filter(Boolean);
  return tracks.filter((x) => !x.video);
}

function visibleTracks() {
  const q = $("searchInput").value.trim().toLowerCase();
  let list = baseList();
  if (q) list = list.filter((x) => `${x.title} ${x.artist} ${x.album}`.toLowerCase().includes(q));
  if (sort.key) {
    const dir = sort.asc ? 1 : -1;
    list = [...list].sort((a, b) =>
      dir * (sort.key === "duration" ? a.duration - b.duration : a[sort.key].localeCompare(b[sort.key])));
  }
  return list;
}

const atGroupIndex = () => (view.category === "folders" || view.category === "playlists") && view.group === null;

function groups() {
  if (view.category === "playlists") {
    return playlists.map((p) => ({ key: p.id, name: p.name, count: p.ids.filter(byId).length }));
  }
  const map = new Map();
  for (const x of tracks) map.set(x.folder, (map.get(x.folder) || 0) + 1);
  return [...map].map(([key, count]) => ({ key, count, name: key.split("/").pop() || t("songs") }));
}

function render() {
  const index = atGroupIndex();
  const inGroup = view.group !== null;
  const playlist = view.category === "playlists" ? playlists.find((p) => p.id === view.group) : null;
  $("sectionTitle").textContent = playlist ? playlist.name
    : inGroup && view.category === "folders" ? view.group.split("/").pop() || t("songs")
    : t(view.category);
  $("sectionBackBtn").classList.toggle("is-hidden", !inGroup);
  $("newListBtn").classList.toggle("is-hidden", !(view.category === "playlists" && index));
  $("deleteListBtn").classList.toggle("is-hidden", !playlist);
  $("listHead").classList.toggle("is-hidden", index);
  document.querySelectorAll("[data-sort]").forEach((b) => b.classList.toggle("is-sorted", b.dataset.sort === sort.key));

  const rows = document.createDocumentFragment();
  if (index) {
    const q = $("searchInput").value.trim().toLowerCase();
    for (const g of groups().filter((g) => g.name.toLowerCase().includes(q))) {
      const row = el("div", "song-item group-item");
      row.tabIndex = 0;
      const info = el("div", "song-info");
      info.append(el("span", "song-title", g.name), el("span", "song-artist", `${g.count} ${t("tracks")}`));
      const icon = el("div", "song-cover");
      icon.append(Icons.make(view.category === "folders" ? "folder" : "playlist", 24));
      icon.style.background = COVERS[hash(g.name) % COVERS.length].gradient;
      row.append(icon, info);
      row.onclick = () => { view.group = g.key; render(); };
      row.onkeydown = (e) => e.key === "Enter" && row.click();
      rows.append(row);
    }
    $("trackCounter").textContent = "";
  } else {
    const list = visibleTracks();
    for (const track of list) {
      const row = el("div", `song-item${track.id === currentId ? " active" : ""}${track.missing ? " missing" : ""}`);
      row.tabIndex = 0;
      const cover = el("div", "song-cover");
      paintCover(cover, track);
      const info = el("div", "song-info");
      info.append(el("span", "song-title", track.title), el("span", "song-artist", track.artist || t("unknown_artist")));
      const more = el("button", "more-btn");
      more.type = "button";
      more.append(Icons.make("more", 18));
      more.onclick = (e) => { e.stopPropagation(); Song.listMenu(track, e.clientX, e.clientY); };
      row.append(cover, info, el("span", "song-album", track.album), el("span", "song-duration", formatTime(track.duration)), more);
      row.onclick = () => playFrom(track.id, visibleTracks().map((x) => x.id));
      row.oncontextmenu = (e) => { e.preventDefault(); Song.listMenu(track, e.clientX, e.clientY); };
      row.onkeydown = (e) => e.key === "Enter" && row.click();
      rows.append(row);
    }
    $("trackCounter").textContent = list.length ? `${list.length} ${t("tracks")}` : "";
  }

  if (!rows.childNodes.length) {
    const empty = el("div", "empty-state");
    const searching = $("searchInput").value.trim();
    empty.append(el("div", "empty-heading", t(searching ? "no_results" : "empty")));
    if (!searching && !tracks.length) {
      const btn = el("button", "find-songs-btn", t("add_folder"));
      btn.onclick = () => $("folderInput").click();
      empty.append(btn);
    }
    rows.append(empty);
  }
  const scroll = $("playlist").scrollTop;
  $("playlist").replaceChildren(rows);
  $("playlist").scrollTop = scroll;
}

/* ---------- Diálogo y listas ---------- */
// Electron no admite window.prompt, así que el diálogo es propio
function ask(title, { input = false, ok = "OK" } = {}) {
  return new Promise((resolve) => {
    $("dialogTitle").textContent = title;
    $("dialogInput").classList.toggle("is-hidden", !input);
    $("dialogInput").value = "";
    $("dialogOk").textContent = ok;
    $("dialog").classList.remove("is-hidden");
    (input ? $("dialogInput") : $("dialogOk")).focus();
    const done = (value) => { $("dialog").classList.add("is-hidden"); resolve(value); };
    $("dialogForm").onsubmit = (e) => { e.preventDefault(); done(input ? $("dialogInput").value.trim() : true); };
    $("dialogCancel").onclick = () => done(null);
  });
}

async function createPlaylist() {
  const name = await ask(t("list_name"), { input: true, ok: t("create") });
  if (!name) return null;
  const playlist = { id: `p${Date.now()}`, name, ids: [] };
  playlists.push(playlist);
  persist("playlists", playlist);
  render();
  return playlist;
}

function addToPlaylist(playlist, id) {
  if (!playlist.ids.includes(id)) playlist.ids.push(id);
  persist("playlists", playlist);
  toast(`✓ ${playlist.name}`);
  render();
}

function removeTrack(track) {
  if (track.id === currentId) stop();
  tracks = tracks.filter((x) => x !== track);
  queue = queue.filter((id) => id !== track.id);
  queueSource = queueSource.filter((id) => id !== track.id);
  for (const p of playlists.filter((p) => p.ids.includes(track.id))) {
    p.ids = p.ids.filter((id) => id !== track.id);
    persist("playlists", p);
  }
  Store.remove("tracks", track.id);
  render();
  renderQueue();
}

function toggleLike(track) {
  track.liked = !track.liked;
  saveTrack(track);
  if (track.id === currentId) $("npLikeBtn").classList.toggle("is-liked", track.liked);
  render();
}

/* ---------- Cola y reproducción ---------- */
function shuffled(ids, first) {
  const rest = ids.filter((id) => id !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first ? [first, ...rest] : rest;
}

function playFrom(id, ids) {
  queueSource = ids;
  queue = prefs.shuffle ? shuffled(ids, id) : [...ids];
  play(id);
}

function enqueue(id, next) {
  if (!currentId) return playFrom(id, [id]);
  if (id === currentId) return;
  for (const list of [queue, queueSource]) {
    const at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
    list.splice(next ? list.indexOf(currentId) + 1 : list.length, 0, id);
  }
  renderQueue();
  toast(`✓ ${t("queue")}`);
}

function play(id, direction = 1) {
  const track = byId(id);
  if (!track) return;
  currentId = id;
  connectAudioVisualizer(media);
  setEqGains(...prefs.eq);
  media.src = track.url;
  media.play().catch(() => {});

  animateTrackChange(direction);
  showTrack(track);
  showLyrics();
  if (track.video) {
    setLyricsOpen(false);
    openNowPlaying();
  }

  render();
  renderQueue();
}

// Título, portada, colores y controles del sistema de la canción actual
function showTrack(track) {
  const artist = track.artist || t("unknown_artist");
  $("trackTitle").textContent = $("npTitle").textContent = track.title;
  $("trackArtist").textContent = $("npArtist").textContent = artist;
  $("npLikeBtn").classList.toggle("is-liked", track.liked);
  $("npStage").classList.toggle("has-video", track.video);
  paintCover($("miniCover"), track);
  paintCover($("npArtwork"), track);
  applyColors(coverTheme(track));
  if (track.coverUrl) colorsFromCover(track);
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title, artist, album: track.album,
      artwork: track.coverUrl ? [{ src: track.coverUrl }] : [],
    });
  }
}

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

// La portada anterior sale hacia un lado y la nueva entra por el otro
function animateTrackChange(direction) {
  if (reduceMotion.matches) return;
  const spring = { duration: 520, easing: "cubic-bezier(.22,1.2,.36,1)" };
  const art = $("npArtwork");
  if ($("nowPlayingView").classList.contains("is-open") && art.offsetWidth) {
    const ghost = art.cloneNode(true);
    ghost.removeAttribute("id");
    ghost.classList.add("artwork-ghost");
    Object.assign(ghost.style, { left: `${art.offsetLeft}px`, top: `${art.offsetTop}px`, width: `${art.offsetWidth}px`, height: `${art.offsetHeight}px` });
    art.parentNode.append(ghost);
    ghost.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: `${-55 * direction}% 0`, rotate: `${-6 * direction}deg` }],
      { duration: 380, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" }).onfinish = () => ghost.remove();
  }
  art.animate([{ opacity: 0, translate: `${45 * direction}% 0`, rotate: `${5 * direction}deg` }, { opacity: 1, translate: "0 0", rotate: "0deg" }], spring);
  for (const id of ["npTitle", "npArtist", "trackTitle", "trackArtist", "miniCover"]) {
    $(id).animate([{ opacity: 0, translate: `${24 * direction}px 0` }, { opacity: 1, translate: "0 0" }], spring);
  }
}

function nudge(button, direction) {
  if (!reduceMotion.matches) {
    button.querySelector("svg").animate([{ translate: "0" }, { translate: `${7 * direction}px` }, { translate: "0" }],
      { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  }
}

function applyColors({ c1, c2, accent, rgb }) {
  const root = document.documentElement.style;
  root.setProperty("--cover-color-1", c1);
  root.setProperty("--cover-color-2", c2);
  root.setProperty("--cover-accent", accent);
  const [r, g, b] = rgb;
  root.setProperty("--np-bg-main", `rgb(${r * 0.72},${g * 0.72},${b * 0.72})`);
  root.setProperty("--np-bg-secondary", `rgb(${r * 0.3},${g * 0.3},${b * 0.3})`);
  setAmbientTheme(r, g, b, false);
  setSpectrumTheme(r, g, b);
}

// Color dominante de la carátula
function colorsFromCover(track) {
  const img = new Image();
  img.onload = () => {
    if (track.id !== currentId) return;
    const canvas = el("canvas");
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let sum = [0, 0, 0], total = 0;
    for (let i = 0; i < data.length; i += 4) {
      const weight = 1 + Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
      sum = sum.map((v, c) => v + data[i + c] * weight);
      total += weight;
    }
    const raw = sum.map((v) => v / total);
    const k = Math.min(1, 170 / Math.max(1, ...raw)); // oscurece lo muy claro para que se lea
    const rgb = raw.map((v) => Math.round(v * k));
    const tone = (f) => `rgb(${rgb.map((v) => Math.round(v * f)).join(",")})`;
    applyColors({ c1: tone(0.7), c2: tone(0.3), accent: tone(1.1), rgb });
  };
  img.src = track.coverUrl;
}

function togglePlay() {
  if (!currentId) {
    const list = atGroupIndex() ? tracks : visibleTracks();
    if (list.length) playFrom(list[0].id, list.map((x) => x.id));
    return;
  }
  connectAudioVisualizer(media);
  if (media.paused) media.play().catch(() => {});
  else media.pause();
}

function step(direction, automatic = false) {
  if (!queue.length) return;
  if (direction < 0 && media.currentTime > 3) { media.currentTime = 0; return; }
  let i = queue.indexOf(currentId) + direction;
  if (automatic && i >= queue.length && prefs.repeat !== "all") return;
  i = (i + queue.length) % queue.length;
  play(queue[i], direction);
}

function stop() {
  media.pause();
  media.removeAttribute("src");
  media.load();
  currentId = null;
  $("trackTitle").textContent = $("npTitle").textContent = t("nothing_playing");
  $("trackArtist").textContent = $("npArtist").textContent = "";
  $("npStage").classList.remove("has-video");
  paintCover($("miniCover"));
  paintCover($("npArtwork"));
  updateProgress();
  showLyrics();
}

function renderQueue() {
  if ($("queuePanel").classList.contains("is-hidden")) return;
  $("queueList").replaceChildren(...queue.map(byId).filter(Boolean).map((track) => {
    const b = el("button", `queue-row${track.id === currentId ? " current" : ""}`,
      `${track.title} · ${track.artist || t("unknown_artist")}`);
    b.type = "button";
    b.onclick = () => play(track.id);
    return b;
  }));
}

function syncModes() {
  for (const id of ["shuffleBtn", "npShuffleBtn"]) $(id).classList.toggle("is-active", prefs.shuffle);
  for (const id of ["repeatBtn", "npRepeatBtn"]) {
    $(id).classList.toggle("is-active", prefs.repeat !== "off");
    $(id).classList.toggle("repeat-mode-one", prefs.repeat === "one");
  }
}

function toggleShuffle() {
  prefs.shuffle = !prefs.shuffle;
  queue = prefs.shuffle ? shuffled(queueSource, currentId) : [...queueSource];
  save(); syncModes(); renderQueue();
}

function cycleRepeat() {
  prefs.repeat = { off: "all", all: "one", one: "off" }[prefs.repeat];
  save(); syncModes();
}

function setVolume(value) {
  prefs.volume = Math.max(0, Math.min(1, value));
  muted = false;
  $("muteBtn").replaceChildren(Icons.make(prefs.volume ? "volume" : "mute", 19));
  setOutputVolume(media, prefs.volume);
  $("volume").value = prefs.volume;
  $("muteBtn").style.opacity = prefs.volume ? 1 : 0.4;
  save();
}

function toggleMute() {
  muted = !muted;
  setOutputVolume(media, muted ? 0 : prefs.volume);
  $("muteBtn").style.opacity = muted ? 0.4 : 1;
  $("muteBtn").replaceChildren(Icons.make(muted ? "mute" : "volume", 19));
}

function updateProgress() {
  const duration = media.duration || 0;
  const pos = duration ? (media.currentTime / duration) * 1000 : 0;
  document.querySelectorAll(".seek").forEach((s) => {
    s.value = pos;
    s.style.setProperty("--pos", `${pos / 10}%`);
  });
  $("curTime").textContent = $("npCurrentTime").textContent = formatTime(media.currentTime);
  $("durTime").textContent = $("npDuration").textContent = formatTime(duration);
}

/* ---------- Letras ---------- */
const lyricsOpen = () => !$("lyricsPanel").classList.contains("is-hidden");

function showLyrics() {
  const track = byId(currentId);
  const shift = track?.lyricsShift || 0;
  Lyrics.load(track?.lyrics || "", { emptyText: t("no_lyrics"), shift });
  showShift(shift);
}

function showShift(value) {
  $("lyricsShift").textContent = `${value > 0 ? "+" : ""}${value} s`;
}

// Positivo = la letra aparece más tarde. Se guarda por canción.
function shiftLyrics(delta) {
  const track = byId(currentId);
  if (!track) return;
  track.lyricsShift = Math.round(((track.lyricsShift || 0) + delta) * 10) / 10;
  Lyrics.setOffset(track.lyricsShift);
  showShift(track.lyricsShift);
  saveTrack(track);
}

function setLyricsOpen(open) {
  $("lyricsPanel").classList.toggle("is-hidden", !open);
  $("nowPlayingView").classList.toggle("show-lyrics", open);
  $("npLyricsBtn").classList.toggle("is-active", open);
  syncLyricsLoop();
}

// El bucle de animación solo corre cuando la letra se ve
function syncLyricsLoop() {
  if (lyricsOpen() && $("nowPlayingView").classList.contains("is-open")) Lyrics.start();
  else Lyrics.stop();
}

/* ---------- Ajustes ---------- */
function applyLanguage() {
  document.documentElement.lang = prefs.lang;
  document.documentElement.dir = prefs.lang === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((n) => (n.textContent = t(n.dataset.i18n)));
  document.querySelectorAll("[data-i18n-title]").forEach((n) => (n.title = t(n.dataset.i18nTitle)));
  document.querySelectorAll("[data-i18n-placeholder]").forEach((n) => (n.placeholder = t(n.dataset.i18nPlaceholder)));
  if (!currentId) $("trackTitle").textContent = $("npTitle").textContent = t("nothing_playing");
  render();
  showLyrics();
  renderQueue();
  UI.syncSelects();
}

const systemLight = matchMedia("(prefers-color-scheme: light)");
function applyTheme() {
  const app = $("larkApp");
  const root = document.documentElement.style;
  const props = ["--bg-main", "--bg-surface", "--bg-surface-hover", "--accent-blue", "--text-primary", "--text-secondary"];
  props.forEach((p) => root.removeProperty(p));
  app.classList.toggle("theme-light", prefs.theme === "light" || (prefs.theme === "system" && systemLight.matches));
  $("customThemeBox").classList.toggle("is-hidden", prefs.theme !== "custom");
  // Los colores del tema claro viven en .theme-light; se copian a :root para body y menús
  if (app.classList.contains("theme-light")) {
    const light = getComputedStyle(app);
    props.forEach((p) => root.setProperty(p, light.getPropertyValue(p)));
  } else if (prefs.theme === "custom") {
    const [bg, surface, accent] = prefs.colors;
    [bg, surface, surface, accent, "#f5f7fa", "#9aa2b1"].forEach((v, i) => root.setProperty(props[i], v));
  }
}

function applyEq() {
  [["eqLow", "eqLowVal"], ["eqMid", "eqMidVal"], ["eqHigh", "eqHighVal"]].forEach(([input, out], i) => {
    $(input).value = prefs.eq[i];
    $(out).textContent = `${prefs.eq[i] > 0 ? "+" : ""}${prefs.eq[i]} dB`;
  });
  setEqGains(...prefs.eq);
}

function applyVisualizer() {
  setSpectrumStyle(prefs.vizStyle);
  setSpectrumEnabled(prefs.visualizer);
  document.querySelectorAll(".spectrum").forEach((c) => c.classList.toggle("is-off", !prefs.visualizer));
}

/* ---------- Eventos ---------- */
function openNowPlaying() {
  $("nowPlayingView").classList.add("is-open");
  $("nowPlayingView").setAttribute("aria-hidden", "false");
  syncLyricsLoop();
}
function closeNowPlaying() {
  $("nowPlayingView").classList.remove("is-open");
  $("nowPlayingView").setAttribute("aria-hidden", "true");
  $("eqPopover").classList.add("is-hidden");
  syncLyricsLoop();
}
function toggleQueue() {
  $("queuePanel").classList.toggle("is-hidden");
  $("queueBtn").classList.toggle("is-active", !$("queuePanel").classList.contains("is-hidden"));
  renderQueue();
}

const on = (id, event, fn) => $(id).addEventListener(event, fn);
const click = (ids, fn) => ids.forEach((id) => on(id, "click", fn));

click(["playPauseBtn", "npPlayPauseBtn"], togglePlay);
click(["prevBtn", "npPrevBtn"], (e) => { nudge(e.currentTarget, -1); step(-1); });
click(["nextBtn", "npNextBtn"], (e) => { nudge(e.currentTarget, 1); step(1); });
click(["npMoreBtn"], (e) => { e.stopPropagation(); Song.playerMenu(e.currentTarget); });
click(["shuffleBtn", "npShuffleBtn"], toggleShuffle);
click(["repeatBtn", "npRepeatBtn"], cycleRepeat);
click(["queueBtn", "npQueueBtn"], (e) => { e.stopPropagation(); toggleQueue(); });
click(["openNowPlayingBtn"], openNowPlaying);
click(["closeNowPlayingBtn"], closeNowPlaying);
click(["addFilesBtn"], () => $("fileInput").click());
click(["addFolderBtn"], () => $("folderInput").click());
click(["settingsBtn"], () => $("settingsModal").classList.remove("is-hidden"));
click(["closeSettingsBtn"], () => $("settingsModal").classList.add("is-hidden"));
click(["newListBtn"], createPlaylist);
click(["sectionBackBtn"], () => { view.group = null; render(); });
click(["muteBtn"], toggleMute);
click(["npLikeBtn"], () => byId(currentId) && toggleLike(byId(currentId)));
click(["npEqBtn"], () => { connectAudioVisualizer(media); applyEq(); $("eqPopover").classList.toggle("is-hidden"); });
click(["npLyricsBtn"], () => setLyricsOpen(!lyricsOpen()));
click(["loadLrcBtn"], () => currentId && $("lrcInput").click());
click(["lyricsEarlier"], () => shiftLyrics(-0.5));
click(["lyricsLater"], () => shiftLyrics(0.5));
on("motionSelect", "change", () => { prefs.motion = $("motionSelect").value; Lyrics.setCurve(prefs.motion); save(); });
click(["deleteListBtn"], async () => {
  const p = playlists.find((p) => p.id === view.group);
  if (!(await ask(`${t("delete_list")}: ${p.name}`))) return;
  playlists = playlists.filter((x) => x !== p);
  Store.remove("playlists", p.id);
  view.group = null;
  render();
});
click(["clearCatalogBtn"], async () => {
  $("settingsModal").classList.add("is-hidden");
  if (!(await ask(t("confirm_clear"), { ok: t("clear") }))) return;
  stop();
  tracks = []; playlists = []; queue = []; queueSource = [];
  await Promise.all([Store.clear("tracks"), Store.clear("playlists")]);
  view.group = null;
  render();
  renderQueue();
});

for (const id of ["fileInput", "folderInput"]) {
  on(id, "change", async (e) => { await importFiles(e.target.files); e.target.value = ""; });
}
on("lrcInput", "change", async (e) => {
  const track = byId(currentId);
  if (track && e.target.files[0]) {
    track.lyrics = await e.target.files[0].text();
    saveTrack(track);
    showLyrics();
  }
  e.target.value = "";
});
on("searchInput", "input", render);
on("volume", "input", (e) => setVolume(Number(e.target.value)));
document.querySelectorAll(".seek").forEach((s) => s.addEventListener("input", () => {
  if (media.duration) media.currentTime = (s.value / 1000) * media.duration;
}));
document.querySelectorAll(".cat-item").forEach((item) => item.addEventListener("click", () => {
  document.querySelectorAll(".cat-item").forEach((b) => b.classList.toggle("active", b === item));
  view = { category: item.dataset.category, group: null };
  render();
}));
document.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
  // ascendente → descendente → orden original
  if (sort.key !== b.dataset.sort) sort = { key: b.dataset.sort, asc: true };
  else sort = sort.asc ? { ...sort, asc: false } : { key: null, asc: true };
  render();
}));
document.querySelectorAll(".eq-preset-btn").forEach((btn) => btn.addEventListener("click", () => {
  prefs.eq = [...{ flat: [0, 0, 0], bass: [7, 1, -1], vocal: [-2, 5.5, 2.5], treble: [-1.5, 1.5, 7] }[btn.dataset.preset]];
  document.querySelectorAll(".eq-preset-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
  save(); applyEq();
}));
["eqLow", "eqMid", "eqHigh"].forEach((id, i) => on(id, "input", () => {
  prefs.eq[i] = Number($(id).value);
  document.querySelectorAll(".eq-preset-btn").forEach((b) => b.classList.remove("is-active"));
  save(); applyEq();
}));
on("themeSelect", "change", () => { prefs.theme = $("themeSelect").value; save(); applyTheme(); });
["customBgColor", "customSurfaceColor", "customAccentColor"].forEach((id, i) =>
  on(id, "input", () => { prefs.colors[i] = $(id).value; save(); applyTheme(); }));
on("languageSelect", "change", () => { prefs.lang = $("languageSelect").value; save(); applyLanguage(); });
on("settingsModal", "click", (e) => e.target.id === "settingsModal" && $("settingsModal").classList.add("is-hidden"));
systemLight.addEventListener("change", applyTheme);

// Arrastrar y soltar
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => { e.preventDefault(); importFiles(e.dataTransfer.files); });

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!$("dialog").classList.contains("is-hidden")) $("dialogCancel").click();
    else if (UI.isOpen()) UI.close();
    else if (document.querySelector("[data-sheet]:not(.is-hidden)")) document.querySelector("[data-sheet]:not(.is-hidden)").classList.add("is-hidden");
    else if (!$("eqPopover").classList.contains("is-hidden")) $("eqPopover").classList.add("is-hidden");
    else if (!$("settingsModal").classList.contains("is-hidden")) $("settingsModal").classList.add("is-hidden");
    else if (!$("queuePanel").classList.contains("is-hidden")) toggleQueue();
    else closeNowPlaying();
    return;
  }
  if (UI.isOpen() || document.querySelector(".modal-backdrop:not(.is-hidden)")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); closeNowPlaying(); $("searchInput").focus(); return; }
  if (e.target.closest("input, select, textarea, button")) return;
  if (e.code === "Space") { e.preventDefault(); togglePlay(); }
  else if (e.key === "ArrowRight") { e.preventDefault(); e.ctrlKey ? step(1) : (media.currentTime += 5); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); e.ctrlKey ? step(-1) : (media.currentTime -= 5); }
  else if (e.key === "ArrowUp") { e.preventDefault(); setVolume(prefs.volume + 0.05); }
  else if (e.key === "ArrowDown") { e.preventDefault(); setVolume(prefs.volume - 0.05); }
  else if (e.key.toLowerCase() === "m") $("muteBtn").click();
});

media.addEventListener("timeupdate", updateProgress);
media.addEventListener("loadedmetadata", updateProgress);
for (const type of ["play", "pause"]) {
  media.addEventListener(type, () => {
    const playing = !media.paused;
    for (const id of ["playPauseBtn", "npPlayPauseBtn"]) $(id).classList.toggle("is-playing", playing);
    $("nowPlayingView").classList.toggle("is-playing", playing);
    setAmbientState(playing);
  });
}
media.addEventListener("ended", () => {
  if (Song.stopsAtEnd()) return;
  if (prefs.repeat === "one") { media.currentTime = 0; media.play(); } else step(1, true);
});
media.addEventListener("error", () => {
  const track = byId(currentId);
  if (!track || !media.getAttribute("src")) return;
  track.missing = true;
  toast(`${t("missing")}: ${track.title}`);
  render();
});

if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", togglePlay);
  navigator.mediaSession.setActionHandler("pause", togglePlay);
  navigator.mediaSession.setActionHandler("previoustrack", () => step(-1));
  navigator.mediaSession.setActionHandler("nexttrack", () => step(1));
}

/* ---------- Arranque ---------- */
(async () => {
  $("languageSelect").value = prefs.lang;
  $("themeSelect").value = prefs.theme;
  ["customBgColor", "customSurfaceColor", "customAccentColor"].forEach((id, i) => ($(id).value = prefs.colors[i]));
  Icons.hydrate();
  UI.init();
  Song.init();
  Lyrics.init($("lyricsView"), media);
  Lyrics.setCurve(prefs.motion);
  $("motionSelect").append(...Object.entries(Lyrics.curves).map(([key, c]) => new Option(c.label, key)));
  $("motionSelect").value = prefs.motion;
  ["themeSelect", "languageSelect", "motionSelect"].forEach((id) => UI.enhanceSelect($(id)));
  setVolume(prefs.volume);
  applyTheme();
  applyEq();
  applyVisualizer();
  syncModes();
  try {
    tracks = (await Store.all("tracks")).sort((a, b) => a.added - b.added).map(hydrate);
    playlists = await Store.all("playlists");
  } catch (err) {
    console.warn("Sin almacenamiento persistente", err);
  }
  applyLanguage();
  readDurations();
})();
