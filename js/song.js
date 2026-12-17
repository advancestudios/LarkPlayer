// Menú ⋮ de la canción: visualizador, editar, compartir y ajustes de reproducción.
const Song = (() => {
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const SLEEP = [15, 30, 45, 60];
  const STYLES = [["harmony", "Harmony"], ["bounce", "Bounce"], ["rise", "Rise"], ["flow", "Flow"]];
  let sleep = null; // { label, timer } o { label, endOfSong: true }
  let editing = null;
  let newCover; // undefined = sin cambios, null = quitar, Blob = nueva

  /* ---------- Visualizador ---------- */
  function visualizerPage() {
    const box = UI.node("div", "viz-page");
    const toggle = UI.node("button", "switch-row");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    toggle.append(UI.node("span", "", t("visualizer")), UI.node("span", "switch"));
    const grid = UI.node("div", "viz-grid");
    const sync = () => {
      toggle.setAttribute("aria-checked", prefs.visualizer);
      [...grid.children].forEach((c) =>
        c.classList.toggle("is-active", prefs.visualizer && c.dataset.style === prefs.vizStyle));
      save();
      applyVisualizer();
    };
    toggle.onclick = () => { prefs.visualizer = !prefs.visualizer; sync(); };
    for (const [style, name] of STYLES) {
      const card = UI.node("button", "viz-card");
      card.type = "button";
      card.dataset.style = style;
      const canvas = UI.node("canvas");
      canvas.dataset.spectrum = style;
      card.append(canvas, UI.node("span", "", name));
      card.onclick = () => { prefs.visualizer = true; prefs.vizStyle = style; sync(); };
      grid.append(card);
    }
    box.append(toggle, grid);
    sync();
    return box;
  }

  /* ---------- Menú ---------- */
  function header(track) {
    const head = UI.node("div", "menu-head");
    const cover = UI.node("div", "song-cover");
    paintCover(cover, track);
    const info = UI.node("div", "song-info");
    info.append(UI.node("span", "song-title", track.title), UI.node("span", "song-artist", track.artist || t("unknown_artist")));
    head.append(cover, info);
    return head;
  }

  const playlistItems = (track) => () => [
    ...playlists.map((p) => ({ icon: "playlist", label: p.name, checked: p.ids.includes(track.id), action: () => addToPlaylist(p, track.id) })),
    { icon: "plus", label: t("new_list"), action: async () => { const p = await createPlaylist(); if (p) addToPlaylist(p, track.id); } },
  ];

  const speedItems = () => SPEEDS.map((v) => ({
    label: `${v}×`, checked: media.playbackRate === v,
    action: () => { media.defaultPlaybackRate = media.playbackRate = v; },
  }));

  function setSleep(minutes) {
    clearTimeout(sleep?.timer);
    sleep = null;
    if (minutes === "end") sleep = { label: t("end_of_song"), endOfSong: true };
    else if (minutes) sleep = { label: `${minutes} min`, timer: setTimeout(() => { media.pause(); sleep = null; }, minutes * 60000) };
    if (sleep) toast(`${t("sleep")}: ${sleep.label}`);
  }

  // Devuelve true si el temporizador pidió parar al acabar la canción
  function stopsAtEnd() {
    if (!sleep?.endOfSong) return false;
    sleep = null;
    return true;
  }

  const sleepItems = () => [
    { label: t("off"), checked: !sleep, action: () => setSleep(0) },
    ...SLEEP.map((m) => ({ label: `${m} min`, checked: sleep?.label === `${m} min`, action: () => setSleep(m) })),
    { label: t("end_of_song"), checked: Boolean(sleep?.endOfSong), action: () => setSleep("end") },
  ];

  function playerMenu(anchor) {
    const track = byId(currentId);
    if (!track) return toast(t("nothing_playing"));
    connectAudioVisualizer(media);
    UI.open({
      anchor,
      header: header(track),
      items: () => [
        { icon: "visualizer", label: t("visualizer"), value: prefs.visualizer ? STYLES.find(([k]) => k === prefs.vizStyle)[1] : t("off"),
          submenu: () => [{ custom: visualizerPage }] },
        { separator: true },
        { icon: "edit", label: t("edit_song"), action: () => edit(track) },
        { icon: "share", label: t("share"), action: () => share(track) },
        { icon: "playlist", label: t("add_playlist"), submenu: playlistItems(track) },
        { separator: true },
        { icon: "speed", label: t("speed"), value: `${media.playbackRate}×`, submenu: speedItems },
        { icon: "moon", label: t("sleep"), value: sleep?.label || t("off"), submenu: sleepItems },
        { icon: "sliders", label: t("equalizer"), action: () => { applyEq(); $("eqPopover").classList.remove("is-hidden"); } },
        { icon: "lyrics", label: t("load_lrc"), action: () => $("lrcInput").click() },
        { icon: "info", label: t("info"), action: () => info(track) },
        { separator: true },
        { icon: "trash", label: t("remove_lib"), danger: true, action: () => removeTrack(track) },
      ],
    });
  }

  function listMenu(track, x, y) {
    const items = [
      { icon: "play", label: t("play"), action: () => playFrom(track.id, visibleTracks().map((v) => v.id)) },
      { icon: "next", label: t("play_next"), action: () => enqueue(track.id, true) },
      { icon: "queue", label: t("add_queue"), action: () => enqueue(track.id, false) },
      { icon: "heart", label: t("favorite"), checked: track.liked, action: () => toggleLike(track) },
      { icon: "playlist", label: t("add_playlist"), submenu: playlistItems(track) },
      { separator: true },
      { icon: "edit", label: t("edit_song"), action: () => edit(track) },
      { icon: "share", label: t("share"), action: () => share(track) },
      { icon: "info", label: t("info"), action: () => info(track) },
      { separator: true },
    ];
    if (view.category === "playlists") {
      items.push({ icon: "close", label: t("remove_list"), action: () => {
        const p = playlists.find((p) => p.id === view.group);
        p.ids = p.ids.filter((id) => id !== track.id);
        persist("playlists", p);
        render();
      } });
    }
    items.push({ icon: "trash", label: t("remove_lib"), danger: true, action: () => removeTrack(track) });
    UI.open({ items, header: header(track), x, y });
  }

  /* ---------- Editar ---------- */
  function previewCover() {
    const blob = newCover === undefined ? editing.cover : newCover;
    const box = $("editCover");
    URL.revokeObjectURL(box.dataset.url || "");
    box.replaceChildren();
    if (blob) {
      const img = UI.node("img");
      img.alt = "";
      img.src = box.dataset.url = URL.createObjectURL(blob);
      box.append(img);
    } else box.append(Icons.make("music", 40));
  }

  function edit(track) {
    editing = track;
    newCover = undefined;
    $("editTitle").value = track.title;
    $("editArtist").value = track.artist;
    $("editAlbum").value = track.album;
    previewCover();
    $("editModal").classList.remove("is-hidden");
    $("editTitle").focus();
  }

  // Reduce la portada para no inflar la biblioteca
  async function shrink(file) {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const size = Math.min(800, side);
    const canvas = UI.node("canvas");
    canvas.width = canvas.height = size;
    canvas.getContext("2d").drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  }

  function saveEdit() {
    const track = editing;
    if (!tracks.includes(track)) return;
    track.title = $("editTitle").value.trim() || track.title;
    track.artist = $("editArtist").value.trim();
    track.album = $("editAlbum").value.trim();
    if (newCover !== undefined) {
      if (track.coverUrl) URL.revokeObjectURL(track.coverUrl);
      track.cover = newCover;
      if (newCover) track.coverUrl = URL.createObjectURL(newCover);
      else delete track.coverUrl;
    }
    saveTrack(track);
    if (track.id === currentId) showTrack(track);
    render();
    renderQueue();
    toast(t("saved"));
  }

  /* ---------- Compartir ---------- */
  const shareText = (track) => `🎵 ${track.title}${track.artist ? ` — ${track.artist}` : ""}`;

  async function shareCard(track) {
    const canvas = UI.node("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    const theme = coverTheme(track);
    const g = ctx.createLinearGradient(0, 0, 0, 1350);
    const [r, gr, b] = theme.rgb;
    g.addColorStop(0, `rgb(${r},${gr},${b})`);
    g.addColorStop(1, `rgb(${r * 0.25},${gr * 0.25},${b * 0.25})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(140, 140, 800, 800, 56);
    ctx.clip();
    if (track.cover) {
      const image = await createImageBitmap(track.cover);
      const side = Math.min(image.width, image.height);
      ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 140, 140, 800, 800);
    } else {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(140, 140, 800, 800);
      ctx.fillStyle = "#fff";
      ctx.font = "700 300px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText((track.title[0] || "♪").toUpperCase(), 540, 550);
    }
    ctx.restore();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";
    const fit = (text, font, color, y) => {
      ctx.font = font;
      ctx.fillStyle = color;
      let s = text;
      while (s.length > 1 && ctx.measureText(s).width > 900) s = `${s.slice(0, -2)}…`;
      ctx.fillText(s, 540, y);
    };
    fit(track.title, "800 68px system-ui", "#fff", 1080);
    fit(track.artist || t("unknown_artist"), "500 44px system-ui", "rgba(255,255,255,.75)", 1155);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }

  function share(track) {
    const text = shareText(track);
    const enc = encodeURIComponent(text);
    const link = (url) => () => window.open(url, "_blank", "noopener");
    const targets = [
      ["chat", "WhatsApp", link(`https://wa.me/?text=${enc}`)],
      ["send", "Telegram", link(`https://t.me/share/url?url=${enc}`)],
      ["post", "X", link(`https://twitter.com/intent/tweet?text=${enc}`)],
      ["mail", t("email"), link(`mailto:?subject=${encodeURIComponent(track.title)}&body=${enc}`)],
      ["copy", t("copy_text"), async () => { await navigator.clipboard.writeText(text); toast(t("copied")); }],
      ["image", t("copy_image"), async () => {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": await shareCard(track) })]);
        toast(t("copied"));
      }],
      ["save", t("save_image"), async () => {
        const a = UI.node("a");
        a.href = URL.createObjectURL(await shareCard(track));
        a.download = `${track.title.replace(/[\\/:*?"<>|]/g, " ")}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }],
    ];
    if (track.path && window.desktop) targets.push(["folder", t("show_file"), () => window.desktop.reveal(track.path)]);
    if (navigator.share) targets.push(["more", t("more"), () => navigator.share({ title: track.title, text })]);

    $("shareHead").replaceChildren(header(track));
    $("shareGrid").replaceChildren(...targets.map(([icon, label, action], i) => {
      const b = UI.node("button", "share-target");
      b.type = "button";
      b.style.animationDelay = `${i * 30}ms`;
      const circle = UI.node("span", "share-circle");
      circle.append(Icons.make(icon, 24));
      b.append(circle, UI.node("span", "", label));
      b.onclick = async () => {
        $("shareModal").classList.add("is-hidden");
        try { await action(); } catch (err) { console.warn(err); toast(t("failed")); }
      };
      return b;
    }));
    $("shareModal").classList.remove("is-hidden");
  }

  /* ---------- Información ---------- */
  function info(track) {
    const file = track.path || track.id.split("|")[0];
    const rows = [
      ["title", track.title], ["artist", track.artist || t("unknown_artist")], ["album", track.album || "—"],
      ["duration", formatTime(track.duration)], ["file", file],
    ];
    $("infoList").replaceChildren(...rows.flatMap(([key, value]) => [UI.node("dt", "", t(key)), UI.node("dd", "", value)]));
    $("infoModal").classList.remove("is-hidden");
  }

  function init() {
    $("editForm").addEventListener("submit", (e) => {
      e.preventDefault();
      saveEdit();
      $("editModal").classList.add("is-hidden");
    });
    $("changeCoverBtn").onclick = () => $("coverInput").click();
    $("removeCoverBtn").onclick = () => { newCover = null; previewCover(); };
    $("coverInput").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try { newCover = await shrink(file); previewCover(); } catch { toast(t("failed")); }
    };
    for (const modal of document.querySelectorAll("[data-sheet]")) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal || e.target.closest("[data-close]")) modal.classList.add("is-hidden");
      });
    }
  }

  return { init, playerMenu, listMenu, stopsAtEnd };
})();
