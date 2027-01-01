/* =====================================================================
   il baldOcchiale — immagine.js
   Misure sull'immagine della fotocamera, tutte fatte sul dispositivo:
   cerca nell'immagine la linea del cielo calcolata dal terreno e ne ricava
   l'errore di direzione e di altezza. Nel dubbio non misura niente.
   Un fotogramma è { w, h, d } con d = pixel RGBA. "P" è la proiezione della
   fotocamera (camProjector in baldocchiale.js) già nella scala del fotogramma.
   ===================================================================== */
'use strict';
window.BALDOCCHIALE = window.BALDOCCHIALE || {};

(function (G) {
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
  G.immagine = { profilo };
})(window.BALDOCCHIALE);
