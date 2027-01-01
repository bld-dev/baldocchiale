/* =====================================================================
   il baldOcchiale — data.js
   Geometria, cache (IndexedDB), terreno (AWS Terrain Tiles a quattro
   dettagli), vette (OpenStreetMap / Overpass), vette principali,
   orizzonte con fasce e creste, visibilità.
   ===================================================================== */
'use strict';
window.BALDOCCHIALE = window.BALDOCCHIALE || {};

(function (G) {
  const DEG = Math.PI / 180;
  const R_E = 6371008.8;           /* raggio medio terrestre (m) */
  const K_REFR = 0.13;             /* coefficiente di rifrazione atmosferica */
  const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  /* dati pronti nella cartella dell'app (preparati con strumenti/vette_baldocchiale.py) */
  const LOCAL = 'data/';
  let localIdx = null, localIdxP = null;
  function loadLocalIndex() {
    if (localIdxP) return localIdxP;
    localIdxP = fetch(LOCAL + 'index.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null).catch(() => null)
      .then(j => { localIdx = j && j.v === 1 ? j : null; return localIdx; });
    return localIdxP;
  }
  const cellKey = (lat, lon) => Math.floor(lat) + '_' + Math.floor(lon);
  function localHasCell(k) { return !!(localIdx && localIdx.vette && localIdx.vette.includes(k)); }
  function localHasTile(z, x, y) {
    const r = localIdx && localIdx.terreno && localIdx.terreno[z];
    if (!r) return false;
    for (const q of r) if (x >= q[0] && x <= q[1] && y >= q[2] && y <= q[3]) return true;
    return false;
  }
  /* una tessera di terreno: prima da data/, se manca da Amazon (AWS Open Data) */
  async function fetchTile(z, x, y) {
    if (localHasTile(z, x, y)) {
      try {
        const r = await fetch(LOCAL + 'terreno/' + z + '/' + x + '/' + y + '.png');
        if (r.ok) return await r.arrayBuffer();
      } catch (e) { }
    }
    const resp = await fetch(TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y), { mode: 'cors' });
    if (!resp.ok) throw new Error('http ' + resp.status);
    return await resp.arrayBuffer();
  }
  /* server Overpass pubblici: se uno non risponde si passa al successivo */
  const OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];
  const OVERPASS_WAIT = 60000;     /* attesa massima per una richiesta (ms) */
  const serverOrder = OVERPASS.slice();
  const AZ_STEP = 0.25;            /* passo dell'orizzonte in gradi */
  const AZ_N = Math.round(360 / AZ_STEP);
  const EYE = 1.7;                 /* altezza degli occhi sul terreno (m) */
  const MAXD = 250000;             /* distanza massima calcolata (limite tecnico) */
  const FETCH_R = 260000;          /* raggio scaricato: 250 km + 10 km di margine */
  /* terreno a quattro dettagli, a 46° di latitudine: ~27 m fino a 8 km, ~106 m fino a 60 km, ~210 m fino a 150 km, ~425 m oltre.
     I raggi scaricati hanno almeno 1 km di margine: se ti sposti di poco non si riscarica niente */
  const LEVELS = [{ z: 12, r: 9000 }, { z: 10, r: 62000 }, { z: 9, r: 152000 }, { z: 8, r: FETCH_R }];
  function zFor(d) { return d < 8000 ? 12 : d < 60000 ? 10 : d < 150000 ? 9 : 8; }
  /* vette principali: oltre 30 km solo la più alta entro 1 km, oltre 80 km entro 3 km */
  const MAIN = [{ d: 30000, r: 1000 }, { d: 80000, r: 3000 }];
  const NBUCKET = 12;              /* fasce di colore per distanza */
  /* limiti delle fasce disegnate nel panorama (m): fitte vicino, poi ogni 10 km fino a 250 km */
  const PROF_EDGES = [500, 1000, 2000, 3500, 5000, 7500];
  for (let e = 10000; e <= 250000; e += 10000) PROF_EDGES.push(e);

  /* ---------- Geometria ---------- */
  function distance(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * DEG, p2 = lat2 * DEG;
    const dp = p2 - p1, dl = (lon2 - lon1) * DEG;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R_E * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function bearing(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * DEG, p2 = lat2 * DEG, dl = (lon2 - lon1) * DEG;
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) / DEG + 360) % 360;
  }
  /* abbassamento apparente per curvatura terrestre e rifrazione */
  function drop(d) { return d * d * (1 - K_REFR) / (2 * R_E); }
  /* coordinate Mercatore in pixel globali al livello z */
  function merc(lat, lon, z) {
    const n = 256 * (1 << z);
    const s = Math.sin(lat * DEG);
    return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
  }
  function tileRange(lat, lon, radius, z) {
    const dLat = radius / 111320;
    const dLon = radius / (111320 * Math.max(0.05, Math.cos(lat * DEG)));
    const a = merc(Math.min(85, lat + dLat), lon - dLon, z);
    const b = merc(Math.max(-85, lat - dLat), lon + dLon, z);
    const m = (1 << z) - 1;
    return { x0: Math.max(0, Math.floor(a[0] / 256)), x1: Math.min(m, Math.floor(b[0] / 256)), y0: Math.max(0, Math.floor(a[1] / 256)), y1: Math.min(m, Math.floor(b[1] / 256)) };
  }
  function tileList(lat, lon) {
    const out = [];
    for (const L of LEVELS) {
      const r = tileRange(lat, lon, L.r, L.z);
      for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) out.push([L.z, x, y]);
    }
    return out;
  }
  /* stima del terreno da scaricare per una zona nuova (circa 110 KB per tile) */
  function estimateMB(lat, lon) { return tileList(lat, lon).length * 0.11; }

  /* ---------- Cache IndexedDB ---------- */
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      const r = indexedDB.open('baldocchiale', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('tiles', { keyPath: 'key' });
        d.createObjectStore('peaks', { keyPath: 'key' });
        d.createObjectStore('meta', { keyPath: 'key' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idb(store, mode, fn) {
    const d = await db();
    const tx = d.transaction(store, mode);
    const out = await fn(tx.objectStore(store));
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    return out;
  }
  const getItem = (s, k) => idb(s, 'readonly', st => req(st.get(k)));
  const putItem = (s, v) => idb(s, 'readwrite', st => req(st.put(v)));
  const delItem = (s, k) => idb(s, 'readwrite', st => req(st.delete(k)));
  const allMeta = () => idb('meta', 'readonly', st => req(st.getAll()));

  async function touchMeta(keys) {
    if (!keys.length) return;
    const now = Date.now();
    await idb('meta', 'readwrite', async st => {
      for (const k of keys) {
        const m = await req(st.get(k));
        if (m) { m.lastUsed = now; st.put(m); }
      }
    });
  }
  const pinned = m => Array.isArray(m.pins) && m.pins.length > 0;
  /* spazio occupato: free = cache normale, fav = luoghi preferiti (protetti) */
  async function cacheUsage() {
    try {
      const all = await allMeta();
      let free = 0, fav = 0;
      for (const m of all) { if (pinned(m)) fav += m.size || 0; else free += m.size || 0; }
      return { free, fav };
    } catch (e) { return { free: 0, fav: 0 }; }
  }
  /* Cancella le voci usate meno di recente finché la cache normale sta nel limite.
     Non tocca le voci dei Preferiti né quelle della zona in uso (protect). */
  async function enforceLimit(limitBytes, protect) {
    const metas = (await allMeta()).filter(m => !pinned(m)).sort((a, b) => a.lastUsed - b.lastUsed);
    let total = metas.reduce((s, m) => s + (m.size || 0), 0);
    for (const m of metas) {
      if (total <= limitBytes) break;
      if (protect && protect.has(m.key)) continue;
      await delItem(m.store, m.key);
      await delItem('meta', m.key);
      total -= m.size || 0;
    }
    return total;
  }
  /* "Svuota cache": elimina tutto tranne i Preferiti */
  async function clearCache() {
    const metas = (await allMeta()).filter(m => !pinned(m));
    for (const m of metas) { await delItem(m.store, m.key); await delItem('meta', m.key); }
  }

  /* ---------- Terreno ---------- */
  let decodeCanvas = null;
  async function decodePng(buf) {
    const blob = new Blob([buf], { type: 'image/png' });
    let img = null;
    if (window.createImageBitmap) {
      try { img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { img = null; }
    }
    if (!img) {
      img = await new Promise((res, rej) => {
        const u = URL.createObjectURL(blob);
        const im = new Image();
        im.onload = () => { URL.revokeObjectURL(u); res(im); };
        im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('png')); };
        im.src = u;
      });
    }
    if (!decodeCanvas) {
      decodeCanvas = document.createElement('canvas');
      decodeCanvas.width = 256; decodeCanvas.height = 256;
    }
    const ctx = decodeCanvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 256, 256);
    ctx.drawImage(img, 0, 0, 256, 256);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    const out = new Int16Array(65536);
    for (let i = 0, j = 0; i < 65536; i++, j += 4) {
      const e = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768;
      out[i] = e < 0 ? 0 : Math.round(e);       /* il mare conta come quota 0 */
    }
    return out;
  }

  /* ---------- Terreno a quattro dettagli ---------- */
  const tkey = (z, x, y) => (z << 24) | (x << 12) | y;
  class DEM {
    constructor() { this.tiles = new Map(); this.hmax = 0; }
    has(z, x, y) { return this.tiles.has(tkey(z, x, y)); }
    set(z, x, y, data) {
      this.tiles.set(tkey(z, x, y), data);
      let m = this.hmax;
      for (let i = 0; i < data.length; i += 7) if (data[i] > m) m = data[i];
      this.hmax = m;
    }
    pix(z, ix, iy) {
      const t = this.tiles.get(tkey(z, ix >> 8, iy >> 8));
      return t ? t[((iy & 255) << 8) | (ix & 255)] : 0;
    }
    /* quota con interpolazione bilineare, in pixel globali Mercatore del livello z */
    atZ(z, px, py) {
      const fx = px - 0.5, fy = py - 0.5;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      /* manca il dettaglio fine (Preferiti scaricati prima, niente rete): si usa quello dopo */
      if (z === 12 && !(this.has(z, ix >> 8, iy >> 8) && this.has(z, (ix + 1) >> 8, (iy + 1) >> 8))) return this.atZ(10, px / 4, py / 4);
      const ax = fx - ix, ay = fy - iy;
      const a = this.pix(z, ix, iy), b = this.pix(z, ix + 1, iy);
      const c = this.pix(z, ix, iy + 1), d = this.pix(z, ix + 1, iy + 1);
      return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay;
    }
    at(lat, lon, z) { z = z || 10; const m = merc(lat, lon, z); return this.atZ(z, m[0], m[1]); }
  }

  /* Scarica (o legge dalla cache) tutte le tile della zona, ai quattro dettagli */
  async function loadTerrain(dem, lat, lon, onProgress) {
    await loadLocalIndex();
    const list = tileList(lat, lon);
    const keys = new Set(list.map(([z, x, y]) => 'tile/' + z + '/' + x + '/' + y));
    const want = new Set(list.map(([z, x, y]) => tkey(z, x, y)));
    const touched = [];
    let done = 0, failed = 0, i = 0;
    async function worker() {
      while (i < list.length) {
        const [z, x, y] = list[i++];
        const key = 'tile/' + z + '/' + x + '/' + y;
        try {
          if (!dem.has(z, x, y)) {
            let item = null;
            try { item = await getItem('tiles', key); } catch (e) { item = null; }
            let buf;
            if (item && item.buf) { buf = item.buf; touched.push(key); }
            else {
              buf = await fetchTile(z, x, y);
              try {
                await putItem('tiles', { key, buf });
                await putItem('meta', { key, store: 'tiles', size: buf.byteLength, lastUsed: Date.now() });
              } catch (e) { /* cache piena o non disponibile: si continua senza */ }
            }
            dem.set(z, x, y, await decodePng(buf));
          } else touched.push(key);
        } catch (e) { failed++; }
        done++;
        onProgress && onProgress(done, list.length);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    try { await touchMeta(touched); } catch (e) { }
    /* libera la memoria delle tile che non servono più */
    for (const k of Array.from(dem.tiles.keys())) if (!want.has(k)) dem.tiles.delete(k);
    dem.hmax = 0;
    for (const t of dem.tiles.values()) for (let j = 0; j < t.length; j += 7) if (t[j] > dem.hmax) dem.hmax = t[j];
    return { keys, failed, total: list.length };
  }

  /* ---------- Vette ---------- */
  function parseEle(v) {
    if (!v) return null;
    const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (!m) return null;
    let e = parseFloat(m[0]);
    if (/ft|feet|'/.test(v)) e *= 0.3048;
    return isFinite(e) ? e : null;
  }

  /* risposta in XML di OpenStreetMap (alcuni server ignorano [out:json]): si leggono i nodi */
  function parseOsmXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    const osm = doc.getElementsByTagName('osm')[0];
    if (!osm) return null;
    const rem = doc.getElementsByTagName('remark')[0];
    if (rem && /error|timed out|out of memory/i.test(rem.textContent)) throw new Error('avviso del server: ' + rem.textContent.replace(/\s+/g, ' ').trim().slice(0, 140));
    const out = [];
    const nodes = doc.getElementsByTagName('node');
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], tags = {};
      const tg = n.getElementsByTagName('tag');
      for (let k = 0; k < tg.length; k++) tags[tg[k].getAttribute('k')] = tg[k].getAttribute('v');
      out.push({ id: +n.getAttribute('id'), lat: +n.getAttribute('lat'), lon: +n.getAttribute('lon'), tags });
    }
    return out;
  }

  /* Una richiesta Overpass per un riquadro. Ogni server ha al massimo 60 s per
     rispondere; se non risponde o rifiuta si prova il successivo (due giri).
     onInfo riceve il server e il motivo dell'ultimo errore, per mostrarli. */
  async function overpassBox(s, w, n, e, onInfo) {
    const bb = s.toFixed(4) + ',' + w.toFixed(4) + ',' + n.toFixed(4) + ',' + e.toFixed(4);
    const q = '[out:json][timeout:60];(' +
      'node["natural"="peak"]["name"](' + bb + ');' +
      'node["natural"="volcano"]["name"](' + bb + ');' +
      ');out body;';
    let lastErr = 'rete';
    for (let attempt = 0; attempt < 2; attempt++) {
      for (let k = 0; k < OVERPASS.length; k++) {
        const url = serverOrder[0];             /* si parte sempre dal server che ha risposto per ultimo */
        onInfo && onInfo({ server: k + 1, servers: OVERPASS.length, attempt: attempt + 1, err: lastErr === 'rete' && !attempt && !k ? null : lastErr });
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => ctl && ctl.abort(), OVERPASS_WAIT);
        try {
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'data=' + encodeURIComponent(q),
            signal: ctl ? ctl.signal : undefined
          });
          if (!resp.ok) throw new Error('http ' + resp.status);
          const text = await resp.text();
          if (/^\s*</.test(text)) {
            /* alcuni server rispondono in XML: se contiene i dati si usano */
            let xmlList = null;
            try { xmlList = /<osm[\s>]/.test(text) ? parseOsmXml(text) : null; } catch (e) { throw new Error('remark'); }
            if (!xmlList) throw new Error('remark');
            clearTimeout(timer);
            return xmlList;
          }
          const json = JSON.parse(text);
          if (json.remark && /timed out|out of memory/i.test(json.remark)) throw new Error('remark');
          clearTimeout(timer);
          return (json.elements || []).map(el => ({ id: el.id, lat: el.lat, lon: el.lon, tags: el.tags || {} }));
        } catch (err) {
          clearTimeout(timer);
          /* il server che non risponde passa in fondo: le richieste dopo partono da un altro */
          if (serverOrder[0] === url) serverOrder.push(serverOrder.shift());
          const m = String(err && err.message || err);
          lastErr = err && err.name === 'AbortError' ? 'tempo' : /http 429/.test(m) ? '429' : /http (\d+)/.test(m) ? m.match(/http (\d+)/)[1] : m === 'remark' ? 'carico' : 'rete';
        }
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error(lastErr);
  }
  /* Vette entro il raggio: l'area è coperta con i riquadri di una griglia FISSA (1° di latitudine, 2° o più di
     longitudine), scaricati due alla volta partendo dai più vicini. La griglia non dipende dalla posizione: i server
     pubblici non ricevono mai le coordinate di chi guarda, solo i riquadri attorno. onCells riceve l'elenco parziale dopo ogni riquadro, così il
     panorama si aggiorna mentre arrivano le vette lontane. Un riquadro che non arriva non
     blocca gli altri: il risultato è segnato come incompleto e verrà riscaricato. */
  async function fetchPeaksArea(lat, lon, radius, onProgress, onCells) {
    const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.05, Math.cos(lat * DEG)));
    /* distanza del punto più vicino di un riquadro */
    const near = (s, w, n, e) => distance(lat, lon, Math.max(s, Math.min(n, lat)), Math.max(w, Math.min(e, lon)));
    const cells = [];
    for (let s = Math.floor(lat - dLat); s <= lat + dLat; s++) {
      const step = Math.abs(s) < 60 ? 2 : Math.abs(s) < 75 ? 4 : 8;      /* verso i poli i gradi di longitudine sono più stretti */
      for (let w = Math.floor((lon - dLon) / step) * step; w <= lon + dLon; w += step) {
        const d = near(s, w, s + 1, w + step);
        if (d <= radius) cells.push({ b: [s, w, s + 1, w + step], near: d });
      }
    }
    cells.sort((a, b) => a.near - b.near);
    const byId = new Map();
    /* 1) riquadri di 1° preparati sul sito: arrivano in pochi secondi */
    await loadLocalIndex();
    const localCells = new Set();
    if (localIdx && localIdx.vette) {
      const keys = [];
      for (let la = Math.floor(lat - dLat); la <= Math.floor(lat + dLat); la++)
        for (let lo = Math.floor(lon - dLon); lo <= Math.floor(lon + dLon); lo++) {
          const k = la + '_' + lo;
          if (localHasCell(k)) keys.push(k);
        }
      let li = 0;
      async function lw() {
        while (li < keys.length) {
          const k = keys[li++];
          try {
            const r = await fetch(LOCAL + 'vette/' + k + '.json');
            if (!r.ok) throw new Error('http');
            const list = await r.json();
            for (const p of list) if (distance(lat, lon, p.lat, p.lon) <= radius) byId.set(p.id, p);
            localCells.add(k);
            onCells && onCells(Array.from(byId.values()));
          } catch (e) { }
        }
      }
      await Promise.all([lw(), lw(), lw(), lw()]);
    }
    /* 2) il resto dai server pubblici: si salta ogni riquadro coperto dal sito, per la parte entro il raggio */
    const covered = b => {
      for (let la = Math.floor(b[0]); la < b[2]; la++)
        for (let lo = Math.floor(b[1]); lo < b[3]; lo++) if (!localCells.has(la + '_' + lo) && near(la, lo, la + 1, lo + 1) <= radius) return false;
      return true;
    };
    for (let k = cells.length - 1; k >= 0; k--) if (covered(cells[k].b)) cells.splice(k, 1);
    let failed = 0, done = 0, next = 0, lastErr = null, info = null;
    async function worker() {
      while (next < cells.length) {
        const c = cells[next++];
        try {
          const list = await overpassBox(...c.b, inf => { info = inf; onProgress && onProgress(done, cells.length, info); });
          for (const p of list) if (distance(lat, lon, p.lat, p.lon) <= radius) byId.set(p.id, p);
          onCells && onCells(Array.from(byId.values()));
        } catch (err) { failed++; lastErr = err.message; }
        done++;
        onProgress && onProgress(done, cells.length, info);
      }
    }
    onProgress && onProgress(0, cells.length, null);
    await Promise.all([worker(), worker()]);
    if (cells.length && failed === cells.length && !byId.size) throw new Error(lastErr || 'rete');
    const list = Array.from(byId.values());
    list.partial = failed > 0;
    list.failed = failed;
    list.cells = cells.length;
    return list;
  }

  /* Vette della zona: dalla cache se copre già i 250 km, altrimenti da Overpass */
  async function loadPeaks(lat, lon, onProgress, onCells) {
    let metas = [];
    try { metas = (await allMeta()).filter(m => m.store === 'peaks'); } catch (e) { }
    for (const m of metas) {
      if (!m.partial && distance(lat, lon, m.lat, m.lon) + MAXD <= m.r) {
        try {
          const item = await getItem('peaks', m.key);
          if (item) {
            await touchMeta([m.key]);
            return { list: JSON.parse(item.text), key: m.key, ts: m.ts, cached: true };
          }
        } catch (e) { }
      }
    }
    let list;
    try { list = await fetchPeaksArea(lat, lon, FETCH_R, onProgress, onCells); }
    catch (err) {
      /* senza connessione: si usa la zona salvata che contiene il punto, anche se copre meno */
      let best = null;
      for (const m of metas) {
        const dd = distance(lat, lon, m.lat, m.lon);
        if (dd < m.r && (!best || m.r - dd > best.cov)) best = { m, cov: m.r - dd };
      }
      if (best) {
        const item = await getItem('peaks', best.m.key);
        if (item) return { list: JSON.parse(item.text), key: best.m.key, ts: best.m.ts, cached: true, partial: true };
      }
      throw err;
    }
    const key = 'peaks/' + lat.toFixed(4) + '/' + lon.toFixed(4) + '/' + FETCH_R;
    const text = JSON.stringify(list);
    const ts = Date.now();
    try {
      await putItem('peaks', { key, text });
      await putItem('meta', { key, store: 'peaks', size: text.length, lastUsed: ts, lat, lon, r: FETCH_R, ts, partial: !!list.partial });
    } catch (e) { }
    return { list, key, ts, cached: false, partial: !!list.partial, failed: list.failed || 0, cells: list.cells };
  }

  /* Vette principali: vicino tutte (mezze cime comprese); lontano solo quelle
     che sono le più alte entro un raggio che cresce con la distanza */
  /* Vette principali. Per ogni vetta si misura l'isolamento: la distanza dalla vetta più alta
     più vicina (cercata fino a ~6 km).
     - quantità 1: entro 30 km tutte; oltre, solo le più alte entro 1 km; oltre 80 km entro 3 km
     - quantità 0,5: tra queste si tiene la metà più importante, anche vicino
     - quantità 1,5: a queste si aggiunge il 50% in più, scegliendo le più importanti tra le escluse
     Importanza = isolamento rispetto alla distanza (una vetta lontana deve essere più isolata). */
  const ISO_CAP = 6500;
  function mainPeaks(obs, peaks, dem, qty) {
    qty = qty || 1;
    const cell = 0.03;                                     /* griglia ~3 km */
    const grid = new Map();
    const all = [];
    for (const p of peaks) {
      const d = distance(obs.lat, obs.lon, p.lat, p.lon);
      if (d > MAXD || d < 50) continue;
      const eleOsm = parseEle(p.tags.ele);
      const eleDem = dem.at(p.lat, p.lon, zFor(d));
      const q = { p, d, eleOsm, eleDem, ele: eleOsm !== null ? eleOsm : eleDem, iso: ISO_CAP };
      all.push(q);
      const k = Math.floor(p.lat / cell) + ':' + Math.floor(p.lon / cell);
      (grid.get(k) || grid.set(k, []).get(k)).push(q);
    }
    /* isolamento (distanza piana veloce, basta per pochi km) */
    for (const q of all) {
      const gy = Math.floor(q.p.lat / cell), gx = Math.floor(q.p.lon / cell);
      const kx = 111320 * Math.cos(q.p.lat * DEG);
      let best = ISO_CAP * ISO_CAP;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        const lst = grid.get((gy + a) + ':' + (gx + b));
        if (!lst) continue;
        for (const o of lst) {
          if (o === q) continue;
          if (o.ele > q.ele || (o.ele === q.ele && o.p.id < q.p.id)) {
            const dy = (o.p.lat - q.p.lat) * 111320, dx = (o.p.lon - q.p.lon) * kx, dd = dx * dx + dy * dy;
            if (dd < best) best = dd;
          }
        }
      }
      q.iso = Math.sqrt(best);
    }
    const base = [], rest = [];
    for (const q of all) {
      let rad = 0;
      for (const m of MAIN) if (q.d >= m.d) rad = m.r;
      (q.iso > rad ? base : rest).push(q);
    }
    if (qty === 1) return base;
    const score = q => q.iso / Math.max(300, q.d * 0.03);
    const byScore = (x, y) => score(y) - score(x);
    if (qty < 1) return base.sort(byScore).slice(0, Math.round(base.length * qty));
    const extra = Math.round(base.length * (qty - 1));
    return base.concat(rest.sort(byScore).slice(0, extra));
  }

  /* ---------- Orizzonte, fasce e creste ---------- */
  function sampleDistances(maxD) {
    const a = [];
    let d = 40;
    while (d < maxD) { a.push(d); d += Math.max(40, d * 0.012); }
    a.push(maxD);
    return Float64Array.from(a);
  }
  function bucketOf(d) {
    const b = Math.floor(Math.log(Math.max(d, 500) / 500) / Math.log(MAXD / 500) * NBUCKET);
    return b < 0 ? 0 : b >= NBUCKET ? NBUCKET - 1 : b;
  }

  /* Per ogni azimut (passo 0,25°) segue il terreno fino a 250 km e ricava:
     - far: angolo della linea del cielo
     - bands: le fasce di terreno visibile (angolo da/a, fascia di distanza) per il disegno
     - crests: i crinali visibili (distanza, angolo) per le linee delle creste
     - cum: il massimo raggiunto a ogni distanza, per scartare in fretta le vette coperte
     Il raggio si ferma prima se nemmeno la montagna più alta potrebbe più sporgere. */
  async function computeHorizon(dem, obs, onProgress, isCancelled) {
    const ds = sampleDistances(MAXD);
    const n = ds.length;
    const sinD = new Float64Array(n), cosD = new Float64Array(n), dr = new Float64Array(n);
    const zs = new Uint8Array(n), bk = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const dd = ds[i] / R_E; sinD[i] = Math.sin(dd); cosD[i] = Math.cos(dd); dr[i] = drop(ds[i]);
      zs[i] = zFor(ds[i]); bk[i] = bucketOf(ds[i]);
    }
    const p1 = obs.lat * DEG, l1 = obs.lon * DEG, sp1 = Math.sin(p1), cp1 = Math.cos(p1);
    const h0 = obs.h, hmax = Math.max(dem.hmax, h0);
    const far = new Float32Array(AZ_N);
    const farD = new Float32Array(AZ_N);           /* distanza della linea del cielo per ogni azimut */
    const cum = new Float32Array(AZ_N * n);
    const bands = new Array(AZ_N), crests = new Array(AZ_N);
    let t0 = performance.now();
    for (let a = 0; a < AZ_N; a++) {
      const th = a * AZ_STEP * DEG, st = Math.sin(th), ct = Math.cos(th);
      let maxR = -Infinity, prevR = -Infinity, prevVis = false, prevD = 0, skyD = 0;
      const bnd = [], cr = [];
      let i = 0;
      for (; i < n; i++) {
        if ((hmax - h0 - dr[i]) / ds[i] < maxR) break;      /* niente può più sporgere */
        const z = zs[i], N256 = 256 * (1 << z);
        const sp2 = sp1 * cosD[i] + cp1 * sinD[i] * ct;
        const l2 = l1 + Math.atan2(st * sinD[i] * cp1, cosD[i] - sp1 * sp2);
        const px = (l2 / DEG + 180) / 360 * N256;
        const py = (0.5 - Math.log((1 + sp2) / (1 - sp2)) / (4 * Math.PI)) * N256;
        const r = (dem.atZ(z, px, py) - h0 - dr[i]) / ds[i];
        const vis = r > maxR;
        if (vis) {
          const aNew = Math.atan(r) / DEG;
          const aOld = maxR === -Infinity ? -60 : Math.atan(maxR) / DEG;
          const L = bnd.length;
          if (L && bnd[L - 1] === bk[i] && Math.abs(bnd[L - 2] - aOld) < 1e-6) bnd[L - 2] = aNew;
          else bnd.push(aOld, aNew, bk[i]);
          maxR = r; skyD = ds[i];
        } else if (prevVis && r < prevR) {
          cr.push(prevD, Math.atan(prevR) / DEG);          /* crinale: il terreno visibile ricomincia a scendere */
        }
        cum[a * n + i] = maxR;
        prevR = r; prevVis = vis; prevD = ds[i];
      }
      if (prevVis) cr.push(prevD, Math.atan(prevR) / DEG);
      for (let j = i; j < n; j++) cum[a * n + j] = maxR;
      far[a] = Math.atan(maxR) / DEG;
      farD[a] = skyD;
      bands[a] = Float32Array.from(bnd);
      crests[a] = cr;
      if (performance.now() - t0 > 40) {
        onProgress && onProgress(a / AZ_N);
        await new Promise(r => setTimeout(r, 0));
        if (isCancelled && isCancelled()) return null;
        t0 = performance.now();
      }
    }
    const ridges = buildRidges(crests);
    /* profili per fascia di distanza: per ogni fascia, l'angolo più alto raggiunto dal terreno
       fino al suo limite. Disegnati dal lontano al vicino danno le fasce di colore, e si possono
       raccordare tra un azimut e l'altro (niente gradini con lo zoom).
       Fasce fitte (10 km oltre i 10 km), perché il colore cresce in proporzione ai km. */
    const prof = [], profLo = [], profHi = [];
    let lo = 0;
    for (const edge of PROF_EDGES) {
      let idx = -1;
      for (let i = 0; i < n; i++) { if (ds[i] <= edge + 1) idx = i; else break; }
      const pr = new Float32Array(AZ_N);
      for (let a = 0; a < AZ_N; a++) {
        const r = idx >= 0 ? cum[a * n + idx] : -Infinity;
        pr[a] = r === -Infinity ? -60 : Math.atan(r) / DEG;
      }
      prof.push(pr); profLo.push(lo); profHi.push(edge);
      lo = edge;
    }
    return { far, farD, bands, prof, profLo, profHi, ridges, cum, ds, n, step: AZ_STEP, nAz: AZ_N, h0 };
  }

  /* Unisce i crinali di azimut vicini in linee continue */
  function buildRidges(crests) {
    const done = [];
    let prev = [];
    for (let a = 0; a < AZ_N; a++) {
      const cr = crests[a], cur = [], used = new Set();
      for (let k = 0; k < cr.length; k += 2) {
        const d = cr[k], an = cr[k + 1];
        let best = null, bd = Infinity;
        for (const p of prev) {
          if (used.has(p)) continue;
          const dd = Math.abs(p.d - d);
          if (dd < Math.max(250, 0.05 * d) && Math.abs(p.an - an) < 0.6 && dd < bd) { bd = dd; best = p; }
        }
        let ch;
        if (best) { used.add(best); ch = best.ch; }
        else { ch = { pts: [], dsum: 0, n: 0 }; }
        ch.pts.push(a, an); ch.dsum += d; ch.n++;
        cur.push({ d, an, ch });
      }
      for (const p of prev) if (!cur.some(c => c.ch === p.ch)) done.push(p.ch);
      prev = cur;
    }
    for (const p of prev) done.push(p.ch);
    return done.filter(c => c.n >= 4).map(c => ({ pts: Float32Array.from(c.pts), d: c.dsum / c.n }));
  }

  /* dati di una vetta visti dal punto di osservazione */
  function peakInfo(q, obs, az, elev, sky) {
    const p = q.p;
    return {
      id: p.id, lat: p.lat, lon: p.lon, tags: p.tags, name: p.tags.name,
      d: q.d, az, ele: q.ele, eleOsm: q.eleOsm, eleDem: q.eleDem,
      elev, diff: q.ele - obs.h, prom: parseEle(p.tags.prominence), sky
    };
  }
  /* Una sola vetta, anche se coperta (hidden) o esclusa da "Densità vette": serve alla ricerca */
  async function onePeak(dem, obs, hor, p) {
    const d = distance(obs.lat, obs.lon, p.lat, p.lon);
    if (d > MAXD || d < 50) return null;
    const eleOsm = parseEle(p.tags.ele), eleDem = dem.at(p.lat, p.lon, zFor(d));
    const q = { p, d, eleOsm, eleDem, ele: eleOsm !== null ? eleOsm : eleDem };
    const vis = await computeVisible(dem, obs, hor, [q]);
    if (vis && vis.length) return vis[0];
    const elev = Math.atan((eleDem + 10 - obs.h - drop(d)) / d) / DEG;
    return Object.assign(peakInfo(q, obs, bearing(obs.lat, obs.lon, p.lat, p.lon), elev, false), { hidden: true });
  }

  /* Vette visibili: prima uno scarto veloce con il massimo già calcolato lungo
     l'azimut, poi per le vette in dubbio il controllo fine della linea di vista */
  async function computeVisible(dem, obs, hor, list, isCancelled) {
    const p1 = obs.lat * DEG, l1 = obs.lon * DEG, sp1 = Math.sin(p1), cp1 = Math.cos(p1);
    const ds = hor.ds, n = hor.n;
    const out = [];
    let t0 = performance.now();
    for (let k = 0; k < list.length; k++) {
      const q = list[k], p = q.p, d = q.d;
      const az = bearing(obs.lat, obs.lon, p.lat, p.lon);
      /* per la linea di vista si usa la quota del modello del terreno, smussata come le creste */
      const eleT = q.eleDem + 10;
      const rP = (eleT - obs.h - drop(d)) / d;
      /* scarto veloce: terreno più alto della linea di vista prima dell'85% della distanza
         sui tre azimut vicini (0,25° l'uno dall'altro) */
      let lo = 0, hi = n - 1, lim = d * 0.85;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ds[m] < lim) lo = m; else hi = m - 1; }
      const ai = Math.round(az / AZ_STEP);
      const tolR = 15 / d;
      let blocked = true;
      for (let s = -1; s <= 1; s++) {
        const aa = ((ai + s) % AZ_N + AZ_N) % AZ_N;
        if (!(hor.cum[aa * n + lo] > rP + tolR)) { blocked = false; break; }
      }
      if (blocked) continue;
      /* controllo fine: campioni ogni 40 m vicino, al massimo ogni ~0,3% della distanza */
      const th = az * DEG, st = Math.sin(th), ct = Math.cos(th);
      const es = [], dd2 = [];
      for (let x = 40; x < d - 30; x += Math.max(40, x * 0.003)) {
        const z = zFor(x), N256 = 256 * (1 << z);
        const dd = x / R_E, sD = Math.sin(dd), cD = Math.cos(dd);
        const sp2 = sp1 * cD + cp1 * sD * ct;
        const l2 = l1 + Math.atan2(st * sD * cp1, cD - sp1 * sp2);
        const px = (l2 / DEG + 180) / 360 * N256;
        const py = (0.5 - Math.log((1 + sp2) / (1 - sp2)) / (4 * Math.PI)) * N256;
        es.push(dem.atZ(z, px, py)); dd2.push(x);
      }
      /* il versante della vetta stessa non la copre: si salta solo il tratto che
         scende senza risalite (oltre 5 m sul punto più basso), mai oltre il 15% della distanza */
      let s0 = es.length - 1, low = es.length ? es[s0] : 0;
      const minD = d * 0.85;
      while (s0 > 0 && dd2[s0 - 1] > minD && es[s0 - 1] <= low + 5) { s0--; if (es[s0] < low) low = es[s0]; }
      let visible = true;
      for (let i = 0; i < s0; i++) {
        if (es[i] > obs.h + drop(dd2[i]) + rP * dd2[i] + 5) { visible = false; break; }
      }
      if (visible) {
        /* vicino, l'altezza del nome si calcola con l'altitudine di OpenStreetMap: pochi metri contano e il modello smussa le cime */
        const ele = d < 8000 && q.eleOsm !== null && Math.abs(q.eleOsm - q.eleDem) < 60 ? q.eleOsm : eleT;
        const elev = Math.atan((ele - obs.h - drop(d)) / d) / DEG;
        /* "sul profilo o vicino": entro 0,3° dalla linea del cielo */
        const fi = az / AZ_STEP, f0 = Math.floor(fi), t = fi - f0;
        const sky = hor.far[f0 % AZ_N] * (1 - t) + hor.far[(f0 + 1) % AZ_N] * t;
        out.push(peakInfo(q, obs, az, elev, elev >= sky - 0.3));
      }
      if (performance.now() - t0 > 40) {
        await new Promise(r => setTimeout(r, 0));
        if (isCancelled && isCancelled()) return null;
        t0 = performance.now();
      }
    }
    return out;
  }

  /* ---------- Preferiti: luoghi scaricati in anticipo ---------- */
  async function pinKey(key, placeId, store, size, extra) {
    let m = null;
    try { m = await getItem('meta', key); } catch (e) { }
    if (!m) m = Object.assign({ key, store, size, lastUsed: Date.now() }, extra || {});
    m.pins = Array.isArray(m.pins) ? m.pins : [];
    if (!m.pins.includes(placeId)) m.pins.push(placeId);
    await putItem('meta', m);
  }
  async function unpinPlace(placeId) {
    const all = await allMeta();
    for (const m of all) {
      if (Array.isArray(m.pins) && m.pins.includes(placeId)) {
        m.pins = m.pins.filter(x => x !== placeId);
        m.lastUsed = 0;              /* torna cache normale, prima candidata alla cancellazione */
        await putItem('meta', m);
      }
    }
  }
  async function placeSize(placeId) {
    const all = await allMeta();
    return all.filter(m => Array.isArray(m.pins) && m.pins.includes(placeId)).reduce((s, m) => s + (m.size || 0), 0);
  }
  /* Scarica vette e terreno di tutta l'area visibile da un luogo (250 km + margine) e li protegge */
  async function downloadPlace(place, onProgress) {
    const list0 = await fetchPeaksArea(place.lat, place.lon, FETCH_R, (a, b) => onProgress && onProgress('peaks', a, b));
    if (list0.partial) throw new Error('vette incomplete');
    const pkey = 'peaks/' + place.lat.toFixed(4) + '/' + place.lon.toFixed(4) + '/' + FETCH_R;
    const text = JSON.stringify(list0);
    await putItem('peaks', { key: pkey, text });
    await pinKey(pkey, place.id, 'peaks', text.length, { lat: place.lat, lon: place.lon, r: FETCH_R, ts: Date.now() });
    const list = tileList(place.lat, place.lon);
    let done = 0, failed = 0, i = 0;
    async function worker() {
      while (i < list.length) {
        const [z, x, y] = list[i++];
        const key = 'tile/' + z + '/' + x + '/' + y;
        try {
          let item = null;
          try { item = await getItem('tiles', key); } catch (e) { }
          let size;
          if (item && item.buf) size = item.buf.byteLength;
          else {
            const buf = await fetchTile(z, x, y);
            await putItem('tiles', { key, buf });
            size = buf.byteLength;
          }
          await pinKey(key, place.id, 'tiles', size);
        } catch (e) { failed++; }
        done++;
        onProgress && onProgress('tiles', done, list.length);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    if (failed) throw new Error('tiles ' + failed);
    return placeSize(place.id);
  }

  /* File .mntbld: "BLDG" + versione (1 byte) + lunghezza intestazione (4 byte)
     + intestazione JSON + vette (JSON) + tile PNG una dopo l'altra */
  async function exportPlace(place) {
    const all = await allMeta();
    const mine = all.filter(m => Array.isArray(m.pins) && m.pins.includes(place.id));
    const enc = new TextEncoder();
    const parts = [], tiles = [];
    let peaks = null;
    for (const m of mine) {
      if (m.store === 'peaks') {
        const it = await getItem('peaks', m.key);
        if (it) { const b = enc.encode(it.text); peaks = { key: m.key, len: b.length, lat: m.lat, lon: m.lon, r: m.r, ts: m.ts }; parts.unshift(b); }
      }
    }
    for (const m of mine) {
      if (m.store === 'tiles') {
        const it = await getItem('tiles', m.key);
        if (it && it.buf) { tiles.push([m.key, it.buf.byteLength]); parts.push(new Uint8Array(it.buf)); }
      }
    }
    if (!peaks) throw new Error('vuoto');
    const head = enc.encode(JSON.stringify({ app: 'baldocchiale', v: 1, place, peaks, tiles }));
    const pre = new Uint8Array(9);
    pre.set(enc.encode('BLDG'), 0); pre[4] = 1;
    new DataView(pre.buffer).setUint32(5, head.length, true);
    return new Blob([pre, head].concat(parts), { type: 'application/octet-stream' });
  }
  async function importBld(file, newId) {
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf);
    const dec = new TextDecoder();
    if (dec.decode(u8.subarray(0, 4)) !== 'BLDG' || u8[4] !== 1) throw new Error('formato');
    const hl = new DataView(buf).getUint32(5, true);
    const head = JSON.parse(dec.decode(u8.subarray(9, 9 + hl)));
    if (head.app !== 'baldocchiale') throw new Error('formato');
    const place = Object.assign({}, head.place, { id: newId });
    let off = 9 + hl;
    const text = dec.decode(u8.subarray(off, off + head.peaks.len)); off += head.peaks.len;
    JSON.parse(text);
    await putItem('peaks', { key: head.peaks.key, text });
    await pinKey(head.peaks.key, place.id, 'peaks', text.length, { lat: head.peaks.lat, lon: head.peaks.lon, r: head.peaks.r, ts: head.peaks.ts });
    for (const [key, len] of head.tiles) {
      const b = buf.slice(off, off + len); off += len;
      await putItem('tiles', { key, buf: b });
      await pinKey(key, place.id, 'tiles', len);
    }
    return place;
  }

  G.data = {
    DEG, AZ_STEP, AZ_N, EYE, MAXD, FETCH_R,
    distance, bearing, merc, estimateMB, zFor,
    DEM, loadTerrain, loadPeaks, mainPeaks, computeHorizon, computeVisible, onePeak,
    cacheUsage, enforceLimit, clearCache, parseEle,
    downloadPlace, unpinPlace, placeSize, exportPlace, importBld
  };
})(window.BALDOCCHIALE);
