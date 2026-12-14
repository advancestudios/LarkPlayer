// Letras sincronizadas con desplazamiento elástico en cascada.
const Lyrics = (() => {
  const stamp = (m, s) => Number(m) * 60 + Number(s);

  // LRC normal; las marcas <mm:ss.xx> por palabra se ignoran
  function parse(text) {
    const offset = Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
    const timed = [];
    const plain = [];
    for (const raw of text.split(/\r?\n/)) {
      const times = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const body = raw.replace(/\[[^\]]*\]/g, "").trim();
      const clean = body.replace(/<[^>]*\d>/g, "").trim();
      if (times.length) {
        for (const m of times) timed.push({ time: Math.max(0, stamp(m[1], m[2]) - offset), text: clean });
      } else if (clean) plain.push({ time: null, text: clean });
    }
    return timed.length ? timed.sort((a, b) => a.time - b.time) : plain;
  }

  const elasticOut = (t, p) => 2 ** (-10 * t) * Math.sin(((t - p / 4) * 2 * Math.PI) / p) + 1;
  const CURVES = {
    smooth: { label: "Suave", ms: 700, ease: (t) => 1 - (1 - t) ** 4 },
    elastic: { label: "Elástico", ms: 1000, ease: (t) => elasticOut(t, 0.6) },
    inout: {
      label: "Elastic In Out", ms: 1100,
      ease: (t) => {
        const c = (2 * Math.PI) / 4.5;
        const wave = Math.sin((20 * t - 11.125) * c);
        return t < 0.5 ? -(2 ** (20 * t - 10) * wave) / 2 : (2 ** (-20 * t + 10) * wave) / 2 + 1;
      },
    },
  };

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let box, media, lines = [], nodes = [], active = -2, frame = 0;
  let curve = "elastic", offset = 0, scroll = 0, scrollTimer = 0;

  function init(container, player) {
    box = container;
    media = player;
    new ResizeObserver(() => layout(true)).observe(box);
    box.addEventListener("wheel", (e) => {
      if (!nodes.length) return;
      e.preventDefault();
      scroll -= e.deltaY;
      layout(true);
      box.classList.add("is-browsing");
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => { scroll = 0; box.classList.remove("is-browsing"); layout(); }, 2500);
    }, { passive: false });
  }

  function load(text, { emptyText, shift = 0 } = {}) {
    lines = parse(text || "");
    offset = shift;
    active = -2;
    scroll = 0;
    const synced = lines.length && lines[0].time !== null;
    // Los silencios largos se muestran como tres puntos
    if (synced) {
      const gaps = [];
      if (lines[0].time > 4) gaps.push({ time: 0, text: "" });
      lines.forEach((line, i) => {
        if (!line.text && lines[i + 1] && lines[i + 1].time - line.time < 3) line.skip = true;
      });
      lines = gaps.concat(lines.filter((l) => !l.skip));
    }

    nodes = lines.map((line) => {
      const node = document.createElement("p");
      node.className = "lyric";
      if (line.text) node.textContent = line.text;
      else {
        node.classList.add("dots");
        node.append(...[0, 1, 2].map(() => document.createElement("i")));
      }
      if (line.time !== null) node.onclick = () => { media.currentTime = Math.max(0, line.time + offset); scroll = 0; };
      return node;
    });

    if (!nodes.length) {
      const empty = document.createElement("p");
      empty.className = "lyric empty";
      empty.textContent = emptyText || "";
      box.replaceChildren(empty);
    } else box.replaceChildren(...nodes);
    box.classList.toggle("is-plain", Boolean(nodes.length) && !synced);
    layout(true);
  }

  // Calcula a dónde debe ir cada línea y arranca su animación
  function layout(instant = false) {
    if (!nodes.length || !box.clientHeight) return;
    const focus = Math.max(0, active);
    const anchor = lines[0].time === null ? 0 : box.clientHeight * 0.3;
    const base = anchor - nodes[focus].offsetTop + scroll;
    const now = performance.now();
    nodes.forEach((node, i) => {
      const distance = i - focus;
      node.style.setProperty("--blur", `${Math.min(4, Math.abs(distance)) * 0.7}px`);
      const from = node.y ?? base;
      if (instant || calm.matches) {
        node.anim = null;
        node.y = base;
        node.style.translate = `0 ${base}px`;
      } else {
        // Cascada: cada línea por debajo sale un poco después
        const delay = Math.max(0, Math.min(8, distance + 1)) * 45;
        node.anim = { from, to: base, start: now + delay };
      }
    });
  }

  function animate(now) {
    const { ms, ease } = CURVES[curve];
    for (const node of nodes) {
      const a = node.anim;
      if (!a) continue;
      const t = Math.min(1, Math.max(0, (now - a.start) / ms));
      node.y = t === 1 ? a.to : a.from + (a.to - a.from) * ease(t);
      node.style.translate = `0 ${node.y}px`;
      if (t === 1) node.anim = null;
    }
  }

  function sync() {
    if (!nodes.length || lines[0].time === null) return;
    const time = media.currentTime - offset;
    let index = -1;
    while (index + 1 < lines.length && lines[index + 1].time <= time) index++;
    if (index !== active) {
      active = index;
      nodes.forEach((n, i) => {
        n.classList.toggle("current", i === index);
        n.classList.toggle("past", i < index);
      });
      layout();
    }
    const line = lines[index];
    if (!line) return;
    const node = nodes[index];
    if (!line.text) {
      const length = Math.max(1, (lines[index + 1]?.time ?? line.time + 6) - line.time);
      [...node.children].forEach((dot, i) => {
        dot.style.opacity = 0.25 + 0.75 * Math.min(1, Math.max(0, ((time - line.time) / length) * 3 - i));
      });
    }
  }

  function tick(now) {
    sync();
    animate(now);
    frame = requestAnimationFrame(tick);
  }

  return {
    parse,
    init,
    load,
    curves: CURVES,
    setCurve: (name) => { if (CURVES[name]) curve = name; },
    setOffset: (value) => { offset = value; },
    start() { if (!frame) { active = -2; layout(true); frame = requestAnimationFrame(tick); } },
    stop() { cancelAnimationFrame(frame); frame = 0; },
  };
})();
