/* =====================================================================
   il baldOcchiale — immagine.js
   Misure sull'immagine della fotocamera, tutte fatte sul dispositivo:
   - deriva: segue alcuni punti dell'immagine. Se a telefono fermo si
     spostano rispetto a dove li mettono i sensori, è deriva;
   - profilo: cerca nell'immagine la linea del cielo calcolata dal terreno
     e ne ricava l'errore di direzione e di altezza. Nel dubbio non
     misura niente.
   Un fotogramma è { w, h, d } con d = pixel RGBA. "P" è la proiezione della
   fotocamera (camProjector in baldocchiale.js) già nella scala del fotogramma.
   ===================================================================== */
'use strict';
window.BALDOCCHIALE = window.BALDOCCHIALE || {};

(function (G) {
  const wrap180 = a => ((a + 540) % 360 + 360) % 360 - 180;
  const mediana = l => { const s = l.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

  function grigi(f) {
    const g = new Float32Array(f.w * f.h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.3 * f.d[j] + 0.59 * f.d[j + 1] + 0.11 * f.d[j + 2];
    return g;
  }

  /* ---------- Deriva ---------- */
  const LATO = 4, CERCA = 6;             /* mezzo lato dei riquadri e raggio di ricerca, in pixel del fotogramma */
  /* punti ben riconoscibili, uno per cella; non quelli molto sotto l'orizzonte, dove c'è ciò che è vicino e si muove */
  function punti(f, P) {
    const g = grigi(f), w = f.w, h = f.h, out = [], C = 26, M = LATO + CERCA + 2;
    for (let cy = M; cy + C <= h - M + C / 2; cy += C) for (let cx = M; cx + C <= w - M + C / 2; cx += C) {
      let best = 120, bx = 0, by = 0;
      for (let y = cy; y < Math.min(cy + C, h - M); y += 3) for (let x = cx; x < Math.min(cx + C, w - M); x += 3) {
        let xx = 0, yy = 0, xy = 0;
        for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
          const k = (y + j) * w + x + i, dx = g[k + 1] - g[k - 1], dy = g[k + w] - g[k - w];
          xx += dx * dx; yy += dy * dy; xy += dx * dy;
        }
        const q = ((xx + yy) / 2 - Math.sqrt((xx - yy) * (xx - yy) / 4 + xy * xy)) / 49;      /* l'autovalore più piccolo: c'è contrasto in entrambe le direzioni */
        if (q > best) { best = q; bx = x; by = y; }
      }
      if (!bx) continue;
      const dir = P.dirAt(bx, by);
      if (dir.el < -6) continue;
      const pz = new Float32Array((2 * LATO + 1) ** 2);
      for (let j = -LATO, k = 0; j <= LATO; j++) for (let i = -LATO; i <= LATO; i++) pz[k++] = g[(by + j) * w + bx + i];
      out.push({ dir, pz });
    }
    return out;
  }
  /* spostamento dei punti rispetto ai sensori: gradi di rotazione verso destra (azimut), oppure null */
  function deriva(rif, f, P) {
    const g = grigi(f), w = f.w, h = f.h, M = LATO + CERCA + 1, l = [];
    for (const p of rif) {
      const q = P.proj(p.dir.az, p.dir.el); if (!q) continue;
      const x0 = Math.round(q[0]), y0 = Math.round(q[1]);
      if (x0 < M || y0 < M || x0 >= w - M || y0 >= h - M) continue;
      const S = 2 * CERCA + 1, c = new Float32Array(S * S); let mn = Infinity, im = 0;
      for (let v = -CERCA, k = 0; v <= CERCA; v++) for (let u = -CERCA; u <= CERCA; u++, k++) {
        let s = 0;
        for (let j = -LATO, n = 0; j <= LATO; j++) for (let i = -LATO; i <= LATO; i++) s += Math.abs(g[(y0 + v + j) * w + x0 + u + i] - p.pz[n++]);
        c[k] = s; if (s < mn) { mn = s; im = k; }
      }
      const iu = im % S, iv = (im - iu) / S;
      if (!iu || !iv || iu === S - 1 || iv === S - 1 || mn / p.pz.length > 14) continue;
      const fine = (a, b, d) => { const t = Math.max(a, d) - b; return t > 0 ? (a - d) / (2 * t) : 0; };      /* frazione di pixel */
      const u = iu - CERCA + fine(c[im - 1], mn, c[im + 1]), v = iv - CERCA + fine(c[im - S], mn, c[im + S]);
      l.push(wrap180(P.dirAt(x0 + u, y0 + v).az - p.dir.az));
    }
    if (l.length < 6) return null;
    const m = mediana(l), ok = l.filter(x => Math.abs(x - m) < 0.2).length;
    return ok >= 6 && ok >= l.length * 0.6 ? m : null;
  }

  /* ---------- Profilo delle montagne ---------- */
  const DIST_MIN = 3000;                 /* più vicino il terreno non è abbastanza preciso */
  const AZ_MAX = 15, EL_MAX = 4, TETTO = 45;
  /* hor: orizzonte calcolato; az0: direzione al centro; mezzo: metà campo da guardare (gradi). proj(az, el) in pixel del fotogramma */
  function profilo(f, proj, hor, az0, mezzo) {
    const w = f.w, h = f.h, d = f.d, pt = [];
    for (let a = -mezzo; a <= mezzo; a += 0.5) {
      const i = ((Math.round((az0 + a) / hor.step) % hor.nAz) + hor.nAz) % hor.nAz;
      if (hor.farD[i] >= DIST_MIN) pt.push({ a: az0 + a, r: a, e: hor.far[i] });
    }
    if (pt.length < 30) return null;
    /* un profilo piatto non dice dove si sta guardando */
    const n = pt.length, mr = pt.reduce((s, p) => s + p.r, 0) / n, me = pt.reduce((s, p) => s + p.e, 0) / n;
    let sr = 0, se = 0; pt.forEach(p => { sr += (p.r - mr) * (p.e - me); se += (p.r - mr) ** 2; });
    const pend = sr / (se || 1), ril = Math.sqrt(pt.reduce((s, p) => s + (p.e - me - pend * (p.r - mr)) ** 2, 0) / n);
    if (ril < 0.4) return null;
    const col = (x, y) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= w || y >= h ? -1 : (y * w + x) * 4; };
    const diff = (a, b) => Math.min(TETTO, (Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2])) / 3);
    /* quanto la linea spostata di (da, de) gradi separa due zone: salto di colore sulla linea, uniforme (cielo) appena sopra */
    function voto(da, de, sal) {
      let s = 0, m = 0;
      for (let k = 0; k < n; k++) {
        const p = pt[k], q = proj(p.a + da, p.e + de), u = q && proj(p.a + da, p.e + de + 1);
        if (!u) continue;
        const L = Math.hypot(u[0] - q[0], u[1] - q[1]) || 1, ux = (u[0] - q[0]) / L, uy = (u[1] - q[1]) / L;
        const a = col(q[0] + ux * sal, q[1] + uy * sal), b = col(q[0] - ux * sal, q[1] - uy * sal), c = col(q[0] + ux * (sal + 6), q[1] + uy * (sal + 6));
        if (a < 0 || b < 0 || c < 0) continue;
        s += diff(a, b) - diff(a, c); m++;
      }
      return m >= 30 && m >= n * 0.4 ? s / m : -99;
    }
    let B = { v: -99 }; const tutti = [];
    for (let da = -AZ_MAX; da <= AZ_MAX; da += 0.5) for (let de = -EL_MAX; de <= EL_MAX; de += 0.5) {
      const v = voto(da, de, 3); tutti.push([da, de, v]);
      if (v > B.v) B = { da, de, v };
    }
    if (B.v < 14 || Math.abs(B.da) >= AZ_MAX || Math.abs(B.de) >= EL_MAX) return null;
    /* dev'essere l'unica posizione che va bene */
    let alt = 0;
    for (const [a, e, v] of tutti) if ((Math.abs(a - B.da) > 2 || Math.abs(e - B.de) > 1.5) && v > alt) alt = v;
    if (alt > B.v * 0.8) return null;
    const c0 = B; B = { v: -99 };
    for (let da = c0.da - 0.6; da <= c0.da + 0.61; da += 0.1) for (let de = c0.de - 0.6; de <= c0.de + 0.61; de += 0.1) {
      const v = voto(da, de, 2); if (v > B.v) B = { da, de, v };
    }
    return B.v < 14 ? null : { az: B.da, el: B.de, voto: B.v, alt };
  }
  G.immagine = { punti, deriva, profilo };
})(window.BALDOCCHIALE);
