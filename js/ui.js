// Un solo componente de menú para toda la app (contextual, ⋮ y listas desplegables).
const UI = (() => {
  const menu = () => document.getElementById("contextMenu");
  let stack = [];
  let place = null;
  let closing = 0;

  const node = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  function row(item) {
    if (item.separator) return node("hr", "menu-line");
    if (item.custom) return item.custom();
    const b = node("button", `menu-item${item.danger ? " is-danger" : ""}${item.checked ? " is-checked" : ""}`);
    b.type = "button";
    if (item.icon) b.append(Icons.make(item.icon, 20));
    b.append(node("span", "menu-label", item.label));
    if (item.value !== undefined) b.append(node("span", "menu-value", item.value));
    if (item.checked) b.append(Icons.make("check", 18));
    if (item.submenu) b.append(Icons.make("chevron", 16));
    b.onclick = () => {
      if (item.submenu) {
        stack.push({ title: item.label, build: item.submenu });
        draw("forward");
      } else {
        if (!item.keep) close();
        item.action?.();
        if (item.keep) draw();
      }
    };
    return b;
  }

  function draw(direction) {
    const box = menu();
    const page = stack[stack.length - 1];
    const body = node("div", `menu-page${direction ? ` from-${direction}` : ""}`);
    if (stack.length > 1) {
      const back = node("button", "menu-back");
      back.type = "button";
      back.append(Icons.make("back", 18), node("span", "", page.title));
      back.onclick = () => { stack.pop(); draw("back"); };
      body.append(back);
    } else if (page.header) body.append(page.header);
    body.append(...page.build().map(row));
    box.replaceChildren(body);
    position();
  }

  function position() {
    const box = menu();
    const { x, y, anchor } = place;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let left = x, top = y, origin = "top left";
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      left = r.right - w;
      const up = r.bottom + h + 8 > innerHeight && r.top > h;
      top = up ? r.top - h - 8 : r.bottom + 8;
      origin = `${up ? "bottom" : "top"} right`;
    }
    box.style.transformOrigin = origin;
    box.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
    box.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
  }

  function open({ items, header, x = 0, y = 0, anchor }) {
    const box = menu();
    clearTimeout(closing);
    stack = [{ header, build: typeof items === "function" ? items : () => items }];
    place = { x, y, anchor };
    box.classList.remove("is-hidden", "is-closing");
    draw();
    // Reinicia la animación de entrada
    box.classList.remove("is-entering");
    void box.offsetWidth;
    box.classList.add("is-entering");
    box.querySelector("button")?.focus({ preventScroll: true });
  }

  const isOpen = () => !menu().classList.contains("is-hidden") && !menu().classList.contains("is-closing");

  function close() {
    if (!isOpen()) return;
    const box = menu();
    box.classList.add("is-closing");
    closing = setTimeout(() => { box.classList.add("is-hidden"); box.replaceChildren(); }, 140);
  }

  function init() {
    const box = menu();
    box.addEventListener("click", (e) => e.stopPropagation());
    box.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const buttons = [...box.querySelectorAll("button")];
      const next = buttons.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
      buttons[(next + buttons.length) % buttons.length]?.focus();
    });
    document.addEventListener("click", close);
    addEventListener("resize", close);
  }

  // Sustituye los <select> nativos por el mismo menú
  const selects = [];
  function enhanceSelect(select) {
    const button = node("button", "select-btn");
    button.type = "button";
    const sync = () => button.replaceChildren(
      node("span", "", select.selectedOptions[0]?.textContent || ""), Icons.make("down", 16));
    button.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      open({
        anchor: button,
        items: [...select.options].map((o) => ({
          label: o.textContent,
          checked: o.value === select.value,
          action: () => { select.value = o.value; select.dispatchEvent(new Event("change")); sync(); },
        })),
      });
    };
    select.hidden = true;
    select.after(button);
    selects.push(sync);
    sync();
  }

  return { node, open, close, isOpen, init, enhanceSelect, syncSelects: () => selects.forEach((s) => s()) };
})();
