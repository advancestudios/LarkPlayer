const { contextBridge, ipcRenderer, webUtils } = require("electron");

// En escritorio se guarda la ruta de cada archivo en lugar de copiarlo.
// (El preload en sandbox no tiene url.pathToFileURL, así que la URL se arma aquí.)
contextBridge.exposeInMainWorld("desktop", {
  pathFor: (file) => webUtils.getPathForFile(file),
  reveal: (filePath) => ipcRenderer.send("reveal", filePath),
  urlFor: (filePath) => {
    const parts = filePath.replace(/\\/g, "/").split("/");
    const encoded = parts.map((p, i) => (i === 0 && /^[a-z]:$/i.test(p) ? p : encodeURIComponent(p))).join("/");
    if (encoded.startsWith("//")) return `file:${encoded}`; // carpeta de red
    return `file://${encoded.startsWith("/") ? "" : "/"}${encoded}`;
  },
});
