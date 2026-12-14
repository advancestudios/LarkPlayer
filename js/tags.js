// Lector de etiquetas sin dependencias: ID3v2 (MP3), Vorbis (FLAC) y atoms (M4A/MP4).
const Tags = (() => {
  const latin1 = new TextDecoder("latin1");
  const utf8 = new TextDecoder("utf-8");
  const MAX_HEADER = 16 * 1024 * 1024;

  const bytes = async (file, start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer());
  const be = (b, o, n = 4) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[o + i]; return v; };
  const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
  const syncsafe = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];

  function decode(data, enc) {
    let label = enc === 3 ? "utf-8" : enc === 2 ? "utf-16be" : enc === 1 ? "utf-16le" : "latin1";
    if (enc === 1 && data[0] === 0xfe && data[1] === 0xff) label = "utf-16be";
    return new TextDecoder(label).decode(data).replace(/﻿/g, "").replace(/\0+$/, "").trim();
  }

  // Posición justo después del terminador de cadena
  function skipString(data, start, enc) {
    const wide = enc === 1 || enc === 2;
    for (let i = start; i < data.length; i += wide ? 2 : 1) {
      if (data[i] === 0 && (!wide || data[i + 1] === 0)) return i + (wide ? 2 : 1);
    }
    return data.length;
  }

  const picture = (data, mime) =>
    data.length ? new Blob([data], { type: /^image\//.test(mime) ? mime : "image/jpeg" }) : null;

  function removeUnsync(d) {
    const out = [];
    for (let i = 0; i < d.length; i++) {
      out.push(d[i]);
      if (d[i] === 0xff && d[i + 1] === 0) i++;
    }
    return new Uint8Array(out);
  }

  async function id3(file, head) {
    const ver = head[3];
    const flags = head[5];
    let data = await bytes(file, 10, 10 + Math.min(syncsafe(head, 6), MAX_HEADER));
    if (flags & 0x80 && ver < 4) data = removeUnsync(data);
    const meta = {};
    let o = flags & 0x40 && ver > 2 ? (ver === 4 ? syncsafe(data, 0) : be(data, 0) + 4) : 0;
    const idLen = ver === 2 ? 3 : 4;
    const headLen = ver === 2 ? 6 : 10;
    while (o + headLen <= data.length && data[o]) {
      const id = latin1.decode(data.subarray(o, o + idLen));
      const len = ver === 2 ? be(data, o + 3, 3) : ver === 4 ? syncsafe(data, o + 4) : be(data, o + 4);
      let body = data.subarray(o + headLen, o + headLen + len);
      if (ver === 4 && data[o + 9] & 0x02) body = removeUnsync(body);
      o += headLen + len;
      const enc = body[0];
      if (id === "TIT2" || id === "TT2") meta.title = decode(body.subarray(1), enc);
      else if (id === "TPE1" || id === "TP1") meta.artist = decode(body.subarray(1), enc);
      else if (id === "TALB" || id === "TAL") meta.album = decode(body.subarray(1), enc);
      else if (id === "USLT" || id === "ULT") meta.lyrics = decode(body.subarray(skipString(body, 4, enc)), enc);
      else if ((id === "APIC" || id === "PIC") && !meta.cover) {
        let p, mime;
        if (ver === 2) {
          mime = latin1.decode(body.subarray(1, 4)) === "PNG" ? "image/png" : "image/jpeg";
          p = 5;
        } else {
          p = skipString(body, 1, 0);
          mime = latin1.decode(body.subarray(1, p - 1));
          p += 1;
        }
        meta.cover = picture(body.subarray(skipString(body, p, enc)), mime);
      }
    }
    return meta;
  }

  async function flac(file) {
    const meta = {};
    let o = 4;
    for (let n = 0; n < 64; n++) {
      const h = await bytes(file, o, o + 4);
      if (h.length < 4) break;
      const type = h[0] & 0x7f;
      const len = be(h, 1, 3);
      if (type === 4) {
        const b = await bytes(file, o + 4, o + 4 + len);
        let p = 4 + le32(b, 0);
        const count = le32(b, p);
        p += 4;
        for (let i = 0; i < count && p + 4 <= b.length; i++) {
          const l = le32(b, p);
          const line = utf8.decode(b.subarray(p + 4, p + 4 + l));
          p += 4 + l;
          const eq = line.indexOf("=");
          const key = line.slice(0, eq).toLowerCase();
          if (["title", "artist", "album", "lyrics"].includes(key)) meta[key] = line.slice(eq + 1);
        }
      } else if (type === 6 && !meta.cover) {
        const b = await bytes(file, o + 4, o + 4 + len);
        const mimeLen = be(b, 4);
        const mime = latin1.decode(b.subarray(8, 8 + mimeLen));
        let p = 8 + mimeLen;
        p += 4 + be(b, p) + 16;
        meta.cover = picture(b.subarray(p + 4, p + 4 + be(b, p)), mime);
      }
      if (h[0] & 0x80) break;
      o += 4 + len;
    }
    return meta;
  }

  // Recorre los atoms hasta moov > udta > meta > ilst
  async function mp4(file) {
    let o = 0;
    while (o + 8 <= file.size) {
      const h = await bytes(file, o, o + 16);
      let size = be(h, 0);
      if (size === 1) size = be(h, 8, 8);
      if (size === 0) size = file.size - o;
      if (size < 8) break;
      if (latin1.decode(h.subarray(4, 8)) === "moov") {
        return walk(await bytes(file, o + 8, o + Math.min(size, MAX_HEADER)), {});
      }
      o += size;
    }
    return {};
  }

  function walk(b, meta) {
    for (let o = 0; o + 8 <= b.length; ) {
      const size = be(b, o);
      if (size < 8) break;
      const type = latin1.decode(b.subarray(o + 4, o + 8));
      const body = b.subarray(o + 8, o + size);
      const key = { "©nam": "title", "©ART": "artist", "©alb": "album", "©lyr": "lyrics" }[type];
      if (type === "udta" || type === "ilst") walk(body, meta);
      else if (type === "meta") walk(body.subarray(4), meta);
      else if (key) meta[key] = utf8.decode(body.subarray(16));
      else if (type === "covr") meta.cover = picture(body.subarray(16), body[11] === 14 ? "image/png" : "image/jpeg");
      o += size;
    }
    return meta;
  }

  async function read(file) {
    try {
      const head = await bytes(file, 0, 12);
      const magic = latin1.decode(head);
      if (magic.startsWith("ID3")) return await id3(file, head);
      if (magic.startsWith("fLaC")) return await flac(file);
      if (magic.slice(4, 8) === "ftyp") return await mp4(file);
    } catch (err) {
      console.warn("No se pudieron leer las etiquetas de", file.name, err);
    }
    return {};
  }

  return { read };
})();
