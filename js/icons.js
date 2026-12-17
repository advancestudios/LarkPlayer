// Iconos propios, rellenos y de trazo, siempre con esquinas redondeadas.
const Icons = (() => {
  const solid = (d) => `<path d="${d}" fill="currentColor" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>`;
  const line = (d) => `<path d="${d}"/>`;
  const pill = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="currentColor" stroke="none"/>`;
  const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
  const ring = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

  const SET = {
    play: solid("M8.5 6.2v11.6L17.8 12z"),
    pause: pill(6, 4.5, 4.4, 15) + pill(13.6, 4.5, 4.4, 15),
    next: solid("M5.3 7.2v9.6L13.2 12z") + pill(16.4, 5.6, 3.4, 12.8),
    prev: solid("M18.7 7.2v9.6L10.8 12z") + pill(4.2, 5.6, 3.4, 12.8),
    shuffle: line("M3 7h2.5c5 0 8 10 13 10H21M3 17h2.5c1.6 0 3-1 4.1-2.5M14.4 9.5C15.5 8 16.9 7 18.5 7H21M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5"),
    repeat: line("M17 3.5 20 6.5 17 9.5M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4"),
    heart: line("M12 20s-7.8-4.6-8.9-10C2.4 6.7 4.6 4.5 7.4 4.5c1.9 0 3.6 1.1 4.6 2.8 1-1.7 2.7-2.8 4.6-2.8 2.8 0 5 2.2 4.300 5.500C19.8 15.4 12 20 12 20z"),
    more: dot(12, 5, 2) + dot(12, 12, 2) + dot(12, 19, 2),
    queue: line("M4 6h15M4 12h8M4 18h8") + solid("M16 13.2v5.6l4.6-2.8z"),
    volume: solid("M4.5 9.8v4.400H8l4 3.300v-11L8 9.800z") + line("M16 9.2a4 4 0 0 1 0 5.6M18.800 6.800a7.500 7.500 0 0 1 0 10.400"),
    mute: solid("M4.5 9.8v4.400H8l4 3.300v-11L8 9.800z") + line("M16.5 9.500l5 5M21.500 9.500l-5 5"),
    plus: line("M12 5v14M5 12h14"),
    folder: line("M3.5 8a2 2 0 0 1 2-2h3.8l2.2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"),
    folderPlus: line("M3.5 8a2 2 0 0 1 2-2h3.8l2.2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 11.2v5M9.5 13.700h5"),
    sliders: line("M4 7h9M18 7h2M4 17h2M11 17h9") + ring(15.5, 7, 2.5) + ring(8.5, 17, 2.5),
    back: line("M14.5 5.5 8 12l6.5 6.5"),
    chevron: line("M9.5 5.500 16 12l-6.500 6.500"),
    down: line("M6 9.5l6 6 6-6"),
    close: line("M6.5 6.5l11 11M17.500 6.500l-11 11"),
    check: line("M5 12.5l4.5 4.5L19 7.5"),
    music: line("M9.500 17.500V6l9.500-2v11.500") + dot(7, 17.5, 3) + dot(16.5, 15.5, 3),
    video: `<rect x="3" y="5" width="18" height="14" rx="4"/>` + solid("M10.5 9.8v4.400l3.700-2.200z"),
    playlist: line("M4 6h13M4 11h9M4 16h6M18.500 17.500V10l2.500 1.500") + dot(16.2, 17.6, 2.4),
    visualizer: line("M4 10v4M8 6v12M12 9v6M16 4.500v15M20 10v4"),
    edit: line("M15.5 5.2a2.3 2.3 0 0 1 3.3 3.300L8.500 18.8 4 20l1.200-4.500zM13.500 7.200l3.300 3.300"),
    share: line("M8.3 10.800 15.700 6.700M8.300 13.200l7.400 4.100") + ring(6, 12, 2.6) + ring(18, 5.6, 2.6) + ring(18, 18.4, 2.6),
    speed: line("M4 17a8.500 8.500 0 1 1 16 0M12 14l4-4") + dot(12, 14, 1.8),
    moon: line("M19.500 14.800A8 8 0 0 1 9.2 4.500a8 8 0 1 0 10.300 10.300z"),
    info: ring(12, 12, 8.5) + line("M12 11.5v5") + dot(12, 8, 1.3),
    trash: line("M4.5 7h15M10 4.500h4M7 7l.8 10.800a2 2 0 0 0 2 1.700h4.4a2 2 0 0 0 2-1.700L17 7M10 11v4.500M14 11v4.500"),
    lyrics: line("M5 6h14M5 11h14M5 16h8"),
    copy: `<rect x="8.500" y="8.500" width="11" height="11" rx="3"/>` + line("M15.500 5.500a2 2 0 0 0-2-1H6.500a2 2 0 0 0-2 2v7a2 2 0 0 0 1 2"),
    image: `<rect x="3.500" y="4.500" width="17" height="15" rx="4"/>` + dot(9, 10, 1.8) + line("M5 18l5.500-5 3.500 3 2.500-2 3.500 3"),
    save: line("M12 4.500v10M7.500 10.500 12 15l4.500-4.500M5 19.500h14"),
    mail: `<rect x="3.500" y="5.500" width="17" height="13" rx="3.500"/>` + line("M5 8l7 5 7-5"),
    chat: line("M12 4a8 7.500 0 1 1-3.800 14.100L4 19.500l1.300-3.700A7.500 7.500 0 0 1 12 4z"),
    send: line("M20 4.500 4 11l6 2.500L12.500 20zM10 13.500 20 4.500"),
    post: line("M6 6l12 12M18 6 6 18"),
    off: line("M12 3.500v8M7.200 6.500a8 8 0 1 0 9.600 0"),
  };

  const svg = (name, size = 20) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SET[name] || ""}</svg>`;

  // Rellena cualquier <i data-icon="nombre" data-size="20">
  function hydrate(root = document) {
    for (const node of root.querySelectorAll("i[data-icon]")) {
      node.className = "icon";
      node.innerHTML = svg(node.dataset.icon, Number(node.dataset.size) || 20);
    }
  }

  function make(name, size) {
    const node = document.createElement("i");
    node.dataset.icon = name;
    node.className = "icon";
    node.innerHTML = svg(name, size);
    return node;
  }

  return { svg, make, hydrate };
})();
