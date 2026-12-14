// Persistencia: ajustes en localStorage, biblioteca y listas en IndexedDB.
const Store = (() => {
  const DB_NAME = "lark-pc";
  let dbPromise = null;

  function open() {
    dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("tracks", { keyPath: "id" });
        req.result.createObjectStore("playlists", { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(name, mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(name, mode);
      const req = work(t.objectStore(name));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  }

  const loadPrefs = () => {
    try { return JSON.parse(localStorage.getItem("lark-prefs")) || {}; } catch { return {}; }
  };
  const savePrefs = (prefs) => {
    try { localStorage.setItem("lark-prefs", JSON.stringify(prefs)); } catch { /* sin almacenamiento */ }
  };

  return {
    loadPrefs,
    savePrefs,
    all: (name) => tx(name, "readonly", (s) => s.getAll()),
    put: (name, value) => tx(name, "readwrite", (s) => s.put(value)),
    remove: (name, id) => tx(name, "readwrite", (s) => s.delete(id)),
    clear: (name) => tx(name, "readwrite", (s) => s.clear()),
  };
})();
