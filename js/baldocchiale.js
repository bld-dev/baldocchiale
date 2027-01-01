/* =====================================================================
   il baldOcchiale — baldocchiale.js
   Navigazione, impostazioni, calcolo dei dati, Panorama a tutto schermo
   (fasce e creste, etichette, elevazione, zoom, ricerca vetta), Fotocamera
   (nomi sovrapposti, scatto, allineamento su una vetta), scheda
   dettagli, Setup, Preferiti, installazione.
   ===================================================================== */
'use strict';
(function (G) {
  const D = G.data, S = G.sensors;
  const DEG = Math.PI / 180;
  const $ = s => document.querySelector(s);

  /* ---------- Impostazioni (salvate sul telefono) ---------- */
  const DEF = { lang: 'it', cacheMB: 100, offset: 0, incl: 0, fov: 65, qty: 1, real: false, lato: 'dx' };
  const ELEV = [0, 50, 100, 200, 500, 1000, 2000];   /* passi dell'elevazione (m sopra il terreno) */
  const ZMAX = 12;                             /* zoom massimo del panorama */
  const ZMIN = 0.5;                            /* zoom minimo: sotto 1 i pulsanti vanno a passi di 0,1 */
  const KEY = 'baldocchiale.settings';
  let set = Object.assign({}, DEF);
  try { Object.assign(set, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
  if (![0.5, 1, 1.5].includes(set.qty)) set.qty = 1;
  if (set.lato !== 'sx') set.lato = 'dx';
  function save() { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { } }
  G.lang = set.lang;
  const PKEY = 'baldocchiale.places';
  let places = [];
  try { places = JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch (e) { places = []; }
  function savePlaces() { try { localStorage.setItem(PKEY, JSON.stringify(places)); } catch (e) { } }

  /* ---------- Stato ---------- */
  /* ricerca vetta: open = campo aperto; raw = vetta scelta; peak = i suoi dati visti da qui; res = risultato su cui sono calcolati */
  const find = { open: false, raw: null, peak: null, res: null };
  let al = null;                             /* allineamento in corso (Fotocamera) */
  const st = {
    page: 'panorama',
    dem: new D.DEM(),
    zona: null,             /* dove si sono scaricati i dati: oltre 300 m da qui si ricomincia */
    passiTs: 0,             /* ultimo ricalcolo per uno spostamento piccolo */
    giro: 0,                /* gradi tra lo schermo e come si tiene il telefono, se lo schermo non ruota: 0, 90 o 270 */
    inclA: 0,               /* correzione dell'inclinazione trovata dal profilo nell'immagine (gradi) */
    base: null,             /* punto dei dati caricati: {lat, lon, ground} */
    peaksRaw: null, peaksKey: null, terrKeys: null, main: null,
    results: new Map(),     /* risultati per elevazione (0, 50, 100 …) */
    res: null,              /* risultato mostrato: {elev, obs, horizon, visible, hMin, hMax} */
    busy: false, pending: false,
    status: '', statusErr: false,
    peaksTs: null,
    follow: true,           /* true = bussola, false = manuale (si cambia solo col pulsante) */
    center: 0,              /* direzione al centro del panorama (nord vero) */
    zoom: 1, vPan: 0,
    elevIdx: 0,
    sel: null,              /* vetta della scheda dettagli */
    hits: [], dots: [], camRects: [], camDots: [],
    camStream: null,
    installEvt: null, installed: false,
    preview: null,          /* luogo preferito visto in anteprima, al posto del GPS */
    noCompass: false
  };
  /* posizione in uso: anteprima di un preferito oppure GPS */
  function curPos() { return st.preview ? { lat: st.preview.lat, lon: st.preview.lon, acc: null } : S.pos; }
  function resetData() { st.base = null; st.results.clear(); st.res = null; st.main = null; closeCard(); }

  /* data nel formato del sito: GG.MM.AAAA - OO:MM:SS */
  function fmtDate(ts) {
    const d = new Date(ts), p = n => String(n).padStart(2, '0');
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' - ' +
      p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  const wrap360 = a => ((a % 360) + 360) % 360;
  const wrap180 = a => ((a + 540) % 360) - 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* correzione dal nord magnetico al nord vero */
  let decl = 0, declKey = '';
  function declination(p) {      /* si ricalcola solo se la posizione cambia di circa 1 km */
    const k = p.lat.toFixed(2) + ',' + p.lon.toFixed(2);
    if (k !== declKey) {
      const d = new Date(), y = d.getFullYear();
      declKey = k; decl = G.declinazione(p.lat, p.lon, 0, y + (d - new Date(y, 0, 1)) / 31557600000);
    }
    return decl;
  }
  function correction() {
    const p = curPos();
    return (p ? declination(p) : 0) + set.offset;
  }
  const signed = v => (v >= 0 ? '+' : '') + G.num(v, 1);
  /* correzione manuale (gradi, al decimo): dal cursore del Setup o dall'allineamento nella Fotocamera */
  function setOffset(v) {
    v = Math.round(v * 10) / 10 || 0;
    set.offset = v; save();
    renderStatus(); requestDraw();
  }

  /* correzione manuale dell'inclinazione (gradi, al decimo): si somma all'inclinazione misurata. Vale solo nella Fotocamera */
  function setIncl(v) {
    set.incl = Math.round(v * 10) / 10 || 0; save();
    requestDraw();
  }
  /* correzioni attive, da scrivere in alto nella Fotocamera */
  const corrTxt = (o, i) => (o ? ' · ' + G.t('st.decl', { v: signed(o) }) : '') + (i ? ' · ' + G.t('st.incl', { v: signed(i) }) : '');

  /* =================================================================
     NAVIGAZIONE: le schede cambiano in dissolvenza e non entrano nella cronologia.
     Tutto ciò che si apre (Setup, Tutorial, dettagli, ricerca, finestre) è un "passo": "indietro" chiude l'ultimo.
     Senza niente di aperto chiede "Vuoi chiudere il baldOcchiale?" (js/chiusura.js).
     ================================================================= */
  const SCHEDE = ['panorama', 'camera', 'fav'];
  st.tab = SCHEDE[schedaIniziale(SCHEDE.length)];             /* scheda scelta; st.page = pagina visibile, può essere anche "setup" */
  App.t = s => ({
    'Vuoi chiudere il baldOcchiale?': G.t('dlg.close'), 'Annulla': G.t('dlg.annulla'), 'Chiudi': G.t('dlg.chiudi'),
    'Premi ancora Indietro per uscire': G.t('dlg.again')
  })[s] || s;
  function showPage(name) {
    const prev = st.page;
    endAlign();
    if (name !== 'panorama') closeFind();
    if (name !== 'panorama' && name !== 'camera') closeCard();
    st.page = name;
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    if (name !== 'panorama' && name !== 'camera') $('#page-' + name).scrollTop = 0;      /* si parte dall'alto */
    if (name === 'camera') startCamera(); else stopCamera();
    if (name === 'setup') refreshSetup();
    if (name === 'fav') renderFav();
    if ((prev === 'camera') !== (name === 'camera')) pipeline();   /* la Fotocamera usa sempre l'elevazione 0 */
    updateGate();
    requestDraw();
  }
  /* evidenziazione della scheda scelta nella barra */
  function accendi() {
    const i = SCHEDE.indexOf(st.tab);
    $('.schede').style.setProperty('--i', i);
    document.querySelectorAll('.tab').forEach((t, k) => t.classList.toggle('active', k === i));
  }
  const calmo = matchMedia('(prefers-reduced-motion: reduce)');
  let cambio = null, luce = null;
  /* cambia scheda: dissolvenza in uscita, poi in entrata; a dissolvenza finita si sposta l'evidenziazione */
  function vai(name) {
    if (name === st.tab) return;
    const attesa = calmo.matches ? 0 : 250;
    st.tab = name; ricordaScheda(SCHEDE.indexOf(name));
    endAlign(); closeFind();
    if (name === 'fav') closeCard();
    clearTimeout(cambio); clearTimeout(luce);
    document.body.classList.add('cambia');
    cambio = setTimeout(() => {
      showPage(name);
      document.body.classList.remove('cambia');
      luce = setTimeout(accendi, attesa);
    }, attesa);
  }
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => vai(t.dataset.page)));

  /* rotella: apre il Setup; toccata di nuovo lo chiude e torna alla scheda di prima, come "indietro" */
  let passoSetup = null;
  function mostraSetup(aperto) {
    clearTimeout(cambio); clearTimeout(luce); document.body.classList.remove('cambia'); accendi();
    document.body.classList.toggle('in-setup', aperto);
    document.querySelectorAll('[data-setup]').forEach(b => { if (aperto) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    showPage(aperto ? 'setup' : st.tab);
    if (!calmo.matches) ['#topbar', '#pages', '#tabbar'].forEach(q => $(q).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 }));
  }
  document.querySelectorAll('[data-setup]').forEach(b => b.addEventListener('click', () => {
    if (passoSetup) { App.chiudiPasso(passoSetup); return; }
    mostraSetup(true);
    passoSetup = App.apriPasso(() => { passoSetup = null; mostraSetup(false); });
  }));

  /* finestra di conferma (per esempio "Eliminare?"): "indietro" vale No */
  let dlgYes = null, passoDlg = null;
  function askConfirm(text, onYes) {
    if (passoDlg) return;
    dlgYes = onYes;
    $('#dlgText').textContent = text;
    $('#dialog').classList.add('on');
    passoDlg = App.apriPasso(() => { passoDlg = null; dlgYes = null; $('#dialog').classList.remove('on'); });
  }
  $('#dlgNo').addEventListener('click', () => { if (passoDlg) App.chiudiPasso(passoDlg); });
  $('#dlgYes').addEventListener('click', () => { const f = dlgYes; if (passoDlg) App.chiudiPasso(passoDlg); if (f) f(); });

  /* uscendo dalla pagina si spegne la fotocamera; tornandoci si riaccende */
  window.addEventListener('pagehide', stopCamera);
  window.addEventListener('pageshow', e => { if (e.persisted && st.page === 'camera') startCamera(); });

  /* niente zoom della pagina con il pizzico o il doppio tocco */
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

  /* =================================================================
     STATO E AVANZAMENTO
     ================================================================= */
  function setStatus(text, err) { st.status = text; st.statusErr = !!err; renderStatus(); }
  function setProgress(f) {
    const p = $('#progress');
    if (f === null) { p.classList.remove('on'); return; }
    p.classList.add('on');
    $('#progressBar').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  function renderStatus() {
    const el = $('#statusPano');
    el.textContent = '';
    const line = document.createElement('div');
    if (st.status) {
      const s = document.createElement('span');
      s.style.color = st.statusErr ? 'var(--danger)' : 'var(--c)';
      s.textContent = st.status; line.appendChild(s);
    }
    const parts = [];
    if (S.pos && !st.preview && S.pos.acc) parts.push(G.t('st.acc', { m: G.num(Math.round(S.pos.acc)) }));
    if (st.base) parts.push(G.t('st.alt', { m: G.num(Math.round(st.base.ground - D.EYE)) }));
    if (set.offset) parts.push(G.t('st.corr', { v: signed(set.offset) }));
    if (parts.length) line.appendChild(document.createTextNode((line.childNodes.length ? ' · ' : '') + parts.join(' · ')));
    el.appendChild(line);
    if (st.gpsErr && st.gpsErr !== 'none' && !st.preview) {
      const g = document.createElement('span'); g.className = 'prev'; g.textContent = G.t('gps.retry');
      g.addEventListener('click', () => { st.gpsErr = null; setStatus(G.t('st.waitgps')); S.startGPS(); });
      line.appendChild(g);
    }
    if (st.retry) {
      const a = document.createElement('span'); a.className = 'prev'; a.textContent = G.t('st.retry');
      a.addEventListener('click', () => { st.retry = false; const p = curPos(); if (p) startPeaks(p); });
      line.appendChild(a);
    }
    if (st.preview) {
      const d = document.createElement('div');
      d.appendChild(document.createTextNode(G.t('prev.banner', { n: st.preview.name })));
      const a = document.createElement('span'); a.className = 'prev'; a.textContent = G.t('prev.back');
      a.addEventListener('click', stopPreview);
      d.appendChild(a); el.appendChild(d);
    }
    if (find.peak && find.peak.hidden) {
      const n = document.createElement('div'); n.textContent = G.t('find.hidden', { n: find.peak.name }); el.appendChild(n);
    }
    if (st.noCompass) {
      const n = document.createElement('div'); n.textContent = G.t('sensor.none'); el.appendChild(n);
    }
  }

  /* =================================================================
     CALCOLO: vette, terreno (una volta per zona), poi orizzonte e
     visibilità per l'elevazione richiesta (tenuti in memoria)
     ================================================================= */
  function wantedElev() { return st.page === 'camera' ? 0 : ELEV[st.elevIdx]; }

  /* ---------- Vette: scaricate in parallelo al terreno, il panorama si aggiorna
     a ogni riquadro che arriva (prima i vicini, poi i lontani) ---------- */
  const pk = { gen: 0, active: false, a: 0, b: 0, t0: 0, info: null, tick: null };
  function peaksText() {
    if (!pk.active) return '';
    let t = G.t(st.res ? 'st.peaksbg' : 'st.peaks3', { a: pk.a, b: pk.b, t: Math.round((Date.now() - pk.t0) / 1000) });
    if (pk.info && pk.info.server > 1) t += ' · ' + G.t('st.server', { s: pk.info.server, n: pk.info.servers });
    if (pk.info && pk.info.err) t += ' · ' + G.t('st.why', { r: errText(pk.info.err) });
    return t;
  }
  function startPeaks(pos) {
    const gen = ++pk.gen;
    Object.assign(pk, { active: true, a: 0, b: 0, t0: Date.now(), info: null });
    clearInterval(pk.tick);
    pk.tick = setInterval(() => { if (pk.active) showStatus(); }, 1000);
    st.retry = false; st.partialMsg = ''; st.peaksRaw = [];
    D.loadPeaks(pos.lat, pos.lon, (a, b, info) => {
      if (gen !== pk.gen) return;
      pk.a = a; pk.b = b; pk.info = info; showStatus();
    }, list => {
      if (gen !== pk.gen) return;
      st.peaksRaw = list; refreshPeaks();
    }).then(res => {
      if (gen !== pk.gen) return;
      pk.active = false; clearInterval(pk.tick);
      st.peaksRaw = res.list; st.peaksKey = res.key; st.peaksTs = res.ts;
      st.partialMsg = res.partial && res.failed ? G.t('st.partial', { f: res.failed, b: res.cells || '?' }) : '';
      refreshPeaks();
      keepCache();
    }).catch(e => {
      if (gen !== pk.gen) return;
      pk.active = false; clearInterval(pk.tick);
      if (!st.peaksRaw.length) { st.retry = true; setStatus(G.t('st.err.peaks2', { r: errText(e.message) }), true); }
      else showStatus();
    });
  }
  /* ricalcola le vette principali e quelle visibili per tutte le elevazioni già calcolate */
  let refBusy = false, refAgain = false;
  async function refreshPeaks() {
    if (!st.base) return;
    if (refBusy) { refAgain = true; return; }
    refBusy = true;
    try {
      do {
        refAgain = false;
        st.main = D.mainPeaks({ lat: st.base.lat, lon: st.base.lon, h: st.base.ground }, st.peaksRaw || [], st.dem, set.qty);
        for (const r of Array.from(st.results.values())) {
          r.visible = await D.computeVisible(st.dem, r.obs, r.horizon, st.main) || [];
          setRange(r);
        }
        afterResult();
      } while (refAgain);
    } finally { refBusy = false; }
  }
  function setRange(r) {
    const hor = r.horizon;
    let mn = 90, mx = -90;
    for (let i = 0; i < hor.nAz; i++) { if (hor.far[i] < mn) mn = hor.far[i]; if (hor.far[i] > mx) mx = hor.far[i]; }
    for (const p of r.visible) { if (p.elev > mx) mx = p.elev; if (p.elev < mn) mn = p.elev; }
    r.hMin = Math.min(mn, 0); r.hMax = Math.max(mx, r.hMin + 0.5);
  }
  async function keepCache() {
    try {
      const protect = new Set(st.terrKeys || []); if (st.peaksKey) protect.add(st.peaksKey);
      await D.enforceLimit(set.cacheMB * 1048576, protect);
    } catch (e) { }
  }

  /* ---------- Terreno, orizzonte e visibilità ---------- */
  async function pipeline() {
    const pos = curPos();
    if (!pos) return;
    if (st.busy) { st.pending = true; return; }
    const moved = !st.base || D.distance(pos.lat, pos.lon, st.zona.lat, st.zona.lon) > 300;
    const elev = wantedElev();
    /* spostamento piccolo: si ricalcola sotto, tenendo il disegno attuale. Una vetta a 1 km si sposta di 3 gradi ogni 50 m */
    const passi = !moved && !st.preview && !al && st.results.has(elev) && Date.now() - st.passiTs > 5000 &&
      D.distance(pos.lat, pos.lon, st.base.lat, st.base.lon) > Math.max(20, pos.acc || 0);
    if (!moved && !passi && st.results.has(elev)) {
      st.res = st.results.get(elev); afterResult(); return;
    }
    st.busy = true; st.pending = false;
    try {
      if (passi) {
        const base = { lat: pos.lat, lon: pos.lon, ground: st.dem.at(pos.lat, pos.lon, 12) + D.EYE }, zona = st.zona;
        const main = D.mainPeaks({ lat: pos.lat, lon: pos.lon, h: base.ground }, st.peaksRaw || [], st.dem, set.qty);
        const obs = { lat: pos.lat, lon: pos.lon, h: base.ground + elev };
        const horizon = await D.computeHorizon(st.dem, obs), visible = await D.computeVisible(st.dem, obs, horizon, main) || [];
        st.passiTs = Date.now();
        if (st.base && st.zona === zona && !al) {            /* intanto non è cambiata la zona */
          const r = { elev, obs, horizon, visible };
          setRange(r); st.base = base; st.main = main; st.results.clear(); st.results.set(elev, r);
          if (st.sel) st.sel = visible.find(p => p.id === st.sel.id) || st.sel;
          if (wantedElev() === elev) st.res = r;
          afterResult();
        }
        return;
      }
      if (moved) {
        st.base = null; st.results.clear(); st.res = null; st.main = null; closeCard();
        startPeaks(pos);                                  /* le vette arrivano in parallelo */
        const terr = await D.loadTerrain(st.dem, pos.lat, pos.lon, (a, b) => {
          st.tilesTxt = G.t('st.tiles', { a, b }); showStatus(); setProgress(0.05 + 0.5 * a / b);
        });
        st.tilesTxt = '';
        if (terr.failed >= terr.total) { setStatus(G.t('st.err.tiles'), true); setProgress(null); return; }
        st.base = { lat: pos.lat, lon: pos.lon, ground: st.dem.at(pos.lat, pos.lon, 12) + D.EYE };
        st.zona = { lat: pos.lat, lon: pos.lon }; st.passiTs = Date.now(); st.inclA = 0; img.l = [];
        st.terrKeys = terr.keys;
        st.main = D.mainPeaks({ lat: pos.lat, lon: pos.lon, h: st.base.ground }, st.peaksRaw || [], st.dem, set.qty);
      }
      const obs = { lat: st.base.lat, lon: st.base.lon, h: st.base.ground + elev };
      const hor = await D.computeHorizon(st.dem, obs, f => {
        st.tilesTxt = G.t('st.horizon', { p: Math.round(f * 100) }); showStatus(); setProgress(0.55 + 0.35 * f);
      });
      st.tilesTxt = '';
      const vis = await D.computeVisible(st.dem, obs, hor, st.main || []);
      const r = { elev, obs, horizon: hor, visible: vis || [] };
      setRange(r);
      st.results.set(elev, r);
      if (wantedElev() === elev) { st.res = r; st.vPan = 0; }
      setProgress(null);
      afterResult();
      if (!pk.active) keepCache();
    } finally {
      st.busy = false;
      if (st.pending) setTimeout(pipeline, 30);
      else if (st.base && !st.results.has(wantedElev())) setTimeout(pipeline, 30);
    }
  }
  function errText(c) {
    if (c === 'tempo' || c === '429' || c === 'carico' || c === 'rete') return G.t('err.' + c);
    return G.t('err.http', { c });
  }
  /* riga di stato: risultato, poi lavori in corso (terreno/orizzonte, vette) */
  function showStatus() {
    const parts = [];
    if (st.res) parts.push(G.t('st.ready', { n: st.res.visible.length }));
    if (st.tilesTxt) parts.push(st.tilesTxt);
    const pt = peaksText(); if (pt) parts.push(pt);
    if (!pk.active && st.partialMsg) parts.push(st.partialMsg);
    if (!parts.length) return;
    setStatus(parts.join(' · '));
  }
  function afterResult() {
    showStatus();
    if (st.sel && st.res && !(find.raw && find.raw.id === st.sel.id) && !st.res.visible.some(p => p.id === st.sel.id)) closeCard();
    renderElev(); requestDraw();
    updateFind();
    if (find.open) renderFindList();
  }

  S.onPos = pos => {
    if (st.preview) { renderStatus(); return; }
    if (!pos) {
      /* senza posizione: il motivo preciso e il pulsante Riprova (se c'è già un panorama, si tiene) */
      st.gpsErr = S.posError;
      if (!st.res) setStatus(G.t('gps.' + (S.posError === 'none' ? 'none' : S.posError)) || G.t('st.nogps'), true);
      else renderStatus();
      return;
    }
    st.gpsErr = null;
    renderStatus();
    pipeline();
  };

  /* ---------- Elevazione (solo Panorama) ---------- */
  function renderElev() {
    const e = ELEV[st.elevIdx];
    $('#elevVal').textContent = '+' + e;
    const pill = $('#elevPill');
    pill.classList.toggle('on', e > 0 && !!st.base);
    if (st.base) {
      pill.textContent = '';
      pill.appendChild(document.createTextNode(G.t('elev.label')));
      const b = document.createElement('b');
      b.textContent = '+' + G.num(e) + ' m (' + G.num(Math.round(st.base.ground - D.EYE + e)) + ' m)';
      pill.appendChild(b);
    }
  }
  function setElev(i) {
    i = clamp(i, 0, ELEV.length - 1);
    if (i === st.elevIdx) return;
    st.elevIdx = i; renderElev(); pipeline();
  }
  $('#btnElevUp').addEventListener('click', () => setElev(st.elevIdx + 1));
  $('#btnElevDown').addEventListener('click', () => setElev(st.elevIdx - 1));

  /* =================================================================
     ETICHETTE
     ================================================================= */
  function label2(p) { return G.num(Math.round(p.ele)) + ' m · ' + G.num(p.d / 1000, 1) + ' km'; }
  function prio(p) { return p.ele + 2 * (p.prom || 0) - p.d / 1000 + (p.sky ? 300 : 0); }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  /* etichette a riquadro vicino alla vetta, su righe che non si sovrappongono */
  function placePills(ctx, items, W, topLimit, blocked, maxRows) {
    const placed = [];
    const H = 30, GAP = 4;
    for (const it of items) {
      ctx.font = '600 12px system-ui, sans-serif';
      const w1 = ctx.measureText(it.l1).width;
      ctx.font = '11px system-ui, sans-serif';
      const w2 = ctx.measureText(it.l2).width;
      const w = Math.ceil(Math.max(w1, w2)) + 14;
      const x = clamp(it.x - w / 2, 2, W - w - 2);
      for (let r = 0; r < maxRows; r++) {
        const y = it.y - 14 - H - r * (H + GAP);
        if (y < topLimit) break;
        let free = true;
        for (const p of placed.concat(blocked)) {
          if (x < p.x + p.w + 4 && x + w + 4 > p.x && y < p.y + p.h + GAP && y + H + GAP > p.y) { free = false; break; }
        }
        if (free) { placed.push({ x, y, w, h: H, it }); break; }
      }
    }
    return placed;
  }
  function drawPills(ctx, placed, alpha) {
    for (const p of placed) {
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.it.x, p.y + p.h); ctx.lineTo(p.it.x, p.it.y - 4); ctx.stroke();
      ctx.fillStyle = 'rgba(6,18,31,' + alpha + ')';
      ctx.strokeStyle = p.it.peak === st.sel ? '#ffffff' : 'rgba(255,255,255,.25)';
      roundRect(ctx, p.x, p.y, p.w, p.h, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textBaseline = 'top';
      ctx.fillText(p.it.l1, p.x + 7, p.y + 3);
      ctx.fillStyle = '#4db2ff'; ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(p.it.l2, p.x + 7, p.y + 17);
      ctx.textBaseline = 'alphabetic';
    }
  }

  /* =================================================================
     PANORAMA A TUTTO SCHERMO: fasce di terreno (lontano chiaro, vicino
     scuro), linee delle creste, linea del cielo, vette ed etichette
     ================================================================= */
  const pano = $('#pano');
  const ANG = -55 * DEG;                       /* inclinazione delle etichette in alto */
  const COS_A = Math.cos(ANG), SIN_A = Math.sin(ANG);
  /* colore del terreno: la luminosità cresce in proporzione ai km, dal blu scuro del terreno
     vicino al bianco della montagna più lontana che si vede nell'inquadratura */
  const COL_NEAR = [10, 36, 58], COL_FAR = [26, 74, 112];
  function landCol(t) {
    return 'rgb(' + COL_NEAR.map((v, k) => Math.round(v + (COL_FAR[k] - v) * t)).join(',') + ')';
  }
  /* distanza di riferimento (la più lontana visibile nell'inquadratura): quando cambia,
     per esempio girando o con lo zoom, i colori la raggiungono gradualmente */
  let dRef = 0;
  function refDistance(hor, c, half) {
    const nAz = hor.nAz, step = hor.step;
    let mx = 0;
    const i0 = Math.floor((c - half) / step), i1 = Math.ceil((c + half) / step);
    for (let i = i0; i <= i1; i++) { const v = hor.farD[((i % nAz) + nAz) % nAz]; if (v > mx) mx = v; }
    return Math.max(mx, 1000);
  }
  function fitCanvas(cv) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: w, H: h, dpr };
  }
  function basePpd(W) { return clamp(W / 90, 4.5, 9); }
  /* geometria: pixel per grado in orizzontale (ppd) e in verticale (vpx) */
  function panoGeom(W, H) {
    const R = st.res;
    const base = basePpd(W), ppd = base * st.zoom;
    const bottom = H - 34, topT = 4;
    const hMin = R ? R.hMin : -1, hMax = R ? R.hMax : 1;
    /* le montagne stanno al centro: la fascia dall'angolo più basso al più alto è centrata
       un po' sotto la metà, così sopra resta posto per le etichette in diagonale */
    let vpx = (bottom * 0.5) / (hMax - hMin + 0.3);
    vpx = (set.real ? base : clamp(vpx, base, base * 6)) * st.zoom;      /* proporzioni reali: stessa scala nelle due direzioni */
    const midY = bottom * 0.58, midA = (hMin + hMax) / 2;
    const y0 = a => midY - (a - midA) * vpx;
    /* trascinando in verticale le montagne si possono alzare o abbassare liberamente:
       basta che una parte resti nello schermo (il fondo non sale oltre il 25%, la cima
       con le etichette non scende oltre il 75%) */
    const contentTop = y0(hMax) - 160, contentBot = y0(hMin);
    const minPan = Math.min(0, bottom * 0.25 - contentBot);
    const maxPan = Math.max(0, bottom * 0.75 - contentTop);
    st.vPan = clamp(st.vPan, minPan, maxPan);
    return { ppd, vpx, bottom, topT, yOf: a => y0(a) + st.vPan, angOf: y => midA + (midY - (y - st.vPan)) / vpx };
  }

  function drawPano() {
    const { ctx, W, H } = fitCanvas(pano);
    const cielo = ctx.createLinearGradient(0, 0, 0, H * .62);
    cielo.addColorStop(0, '#0b2a4a'); cielo.addColorStop(1, '#1c5a8c');
    ctx.fillStyle = cielo; ctx.fillRect(0, 0, W, H);
    st.hits = []; st.dots = [];
    if (W < 10 || H < 10) return;
    const gm = panoGeom(W, H);
    const ppd = gm.ppd, half = W / 2 / ppd, c = st.center;
    const bottom = gm.bottom, yOf = gm.yOf;
    const R = st.res;
    showArrows(half);
    if (!R) { drawScale(ctx, W, H, c, ppd); return; }
    const hor = R.horizon, nAz = hor.nAz, step = hor.step;

    /* 1. fasce di terreno: profili raccordati, dal lontano (chiaro) al vicino (scuro) */
    const profAt = (pr, az) => {
      const f = wrap360(az) / step, i0 = Math.floor(f), t = f - i0;
      return pr[i0 % nAz] * (1 - t) + pr[(i0 + 1) % nAz] * t;
    };
    const dTarget = refDistance(hor, c, half);
    if (!dRef) dRef = dTarget;
    else if (Math.abs(dTarget - dRef) > dTarget * 0.005) { dRef += (dTarget - dRef) * 0.15; drawReq = true; }
    else dRef = dTarget;
    for (let k = hor.prof.length - 1; k >= 0; k--) {
      const lo = hor.profLo[k], hi = hor.profHi[k];
      const pr = hor.prof[k];
      const t = hi >= dRef ? 1 : (lo + hi) / 2 / dRef;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 2) {
        const y = yOf(profAt(pr, c + (x - W / 2) / ppd));
        ctx.lineTo(x, Math.max(-5, Math.min(H, y)));
      }
      ctx.lineTo(W, H); ctx.closePath();
      ctx.fillStyle = landCol(t); ctx.fill();
    }
    /* 2. linee delle creste (più marcate vicino, più tenui lontano) */
    ctx.lineWidth = 1;
    for (const rg of hor.ridges) {
      const pts = rg.pts;
      const a0 = pts[0] * step, a1 = pts[pts.length - 2] * step;
      if (Math.abs(wrap180((a0 + a1) / 2 - c)) > half + Math.abs(a1 - a0) / 2 + 2) continue;
      const t = Math.min(1, Math.log(Math.max(rg.d, 500) / 500) / Math.log(D.MAXD / 500));
      ctx.strokeStyle = 'rgba(0,4,10,' + (0.6 - 0.4 * t).toFixed(2) + ')';    /* blu scuro, più scuro del terreno vicino */
      ctx.beginPath();
      let pen = false, lastX = 0;
      for (let k = 0; k < pts.length; k += 2) {
        const x = W / 2 + wrap180(pts[k] * step - c) * ppd, y = yOf(pts[k + 1]);
        if (pen && Math.abs(x - lastX) > W / 2) pen = false;
        if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
        lastX = x;
      }
      ctx.stroke();
    }
    /* 3. linea del cielo, interpolata */
    ctx.strokeStyle = '#4db2ff'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const f = wrap360(c + (x - W / 2) / ppd) / step, i0 = Math.floor(f), tt = f - i0;
      const v = hor.far[i0 % nAz] * (1 - tt) + hor.far[(i0 + 1) % nAz] * tt;
      if (x === 0) ctx.moveTo(x, yOf(v)); else ctx.lineTo(x, yOf(v));
    }
    ctx.stroke();

    /* 4. vette nell'inquadratura */
    const inView = [];
    /* vetta cercata: sempre disegnata e col nome in alto, anche se coperta o esclusa da "Densità vette" */
    const fid = find.peak ? find.peak.id : null;
    const list = fid !== null && !R.visible.some(p => p.id === fid) ? R.visible.concat(find.peak) : R.visible;
    let found = null;
    for (const p of list) {
      const dl = wrap180(p.az - c);
      if (Math.abs(dl) > half + 1) continue;
      const x = W / 2 + dl * ppd, y = yOf(p.elev);
      if (y < 30 || y > bottom - 2) continue;
      const it = { x, y, peak: p, l1: p.name, l2: label2(p), prio: p.id === fid ? 2e12 : p === st.sel ? 1e12 : prio(p) };
      if (p.id === fid) found = it;
      inView.push(it);
    }
    inView.sort((a, b) => b.prio - a.prio);
    const cand = inView;
    /* 4a. etichette in alto, in diagonale: vette sul profilo o vicine */
    const sky = cand.filter(it => it.peak.sky || it === found);
    let yBase = sky.length ? Math.min(...sky.map(it => it.y)) - 14 : H * 0.4;
    yBase = clamp(yBase, 150, H * 0.6);
    const acc = [];
    for (const it of sky) {
      if (acc.some(a => Math.abs(a.x - it.x) < 17)) continue;
      acc.push(it);
    }
    ctx.lineWidth = 1;
    for (const it of acc) {
      const yb = Math.min(yBase, it.y - 16);
      ctx.strokeStyle = it.peak === st.sel ? '#ffffff' : 'rgba(255,255,255,.6)';
      ctx.beginPath(); ctx.moveTo(it.x, yb + 2); ctx.lineTo(it.x, it.y - 5); ctx.stroke();
      ctx.save(); ctx.translate(it.x + 3, yb); ctx.rotate(ANG);
      ctx.font = '600 13px system-ui, sans-serif';
      const w1 = ctx.measureText(it.l1).width;
      ctx.font = '11px system-ui, sans-serif';
      const ele = G.num(Math.round(it.peak.ele)) + ' m';
      const w2 = ctx.measureText(ele).width;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(6,18,31,.8)'; ctx.lineJoin = 'round';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.strokeText(it.l1, 0, 0); ctx.fillStyle = it.peak === st.sel ? '#4db2ff' : '#ffffff'; ctx.fillText(it.l1, 0, 0);
      ctx.font = '11px system-ui, sans-serif';
      ctx.strokeText(ele, w1 + 5, 0); ctx.fillStyle = '#4db2ff'; ctx.fillText(ele, w1 + 5, 0);
      ctx.restore();
      st.hits.push({ rot: true, x: it.x + 3, y: yb, w: w1 + w2 + 8, peak: it.peak });
    }
    /* 4b. le altre: riquadro vicino alla vetta, senza sovrapporsi */
    const others = cand.filter(it => !it.peak.sky || !acc.includes(it)).filter(it => !acc.includes(it));
    const pills = placePills(ctx, others, W, yBase + 6, found ? [{ x: found.x - 13, y: found.y - 13, w: 26, h: 26 }] : [], 3);
    for (const p of pills) st.hits.push({ x: p.x, y: p.y, w: p.w, h: p.h, peak: p.it.peak });
    /* 4c. tutti i punti, toccabili */
    for (const it of inView) {
      ctx.fillStyle = '#4db2ff';
      ctx.beginPath(); ctx.arc(it.x, it.y, 3, 0, Math.PI * 2); ctx.fill();
      if (it.peak === st.sel) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(it.x, it.y, 8, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
      }
      st.dots.push({ x: it.x, y: it.y, peak: it.peak });
    }
    drawPills(ctx, pills, 0.92);          /* sopra i punti, così le scritte si leggono */
    if (found) {                          /* cerchio bianco, tratteggiato se la vetta è coperta */
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
      if (found.peak.hidden) ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(found.x, found.y, 11, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 1;
    }
    drawScale(ctx, W, H, c, ppd);
  }

  function drawScale(ctx, W, H, c, ppd) {
    const yb = H - 34;
    ctx.fillStyle = '#0b0d10'; ctx.fillRect(0, yb, W, 34);
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, yb + 0.5); ctx.lineTo(W, yb + 0.5); ctx.stroke();
    const half = W / 2 / ppd;
    const stepDeg = ppd > 30 ? 1 : 5;
    const start = Math.ceil((c - half) / stepDeg) * stepDeg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let a = start; a <= c + half; a += stepDeg) {
      const x = W / 2 + (a - c) * ppd;
      const ai = Math.round(a);
      const major = ((ai % 45) + 45) % 45 === 0;
      const mid15 = ((ai % 15) + 15) % 15 === 0 || (stepDeg === 1 && ai % 5 === 0);
      ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,.45)';
      ctx.beginPath(); ctx.moveTo(x, yb); ctx.lineTo(x, yb + (major ? 9 : mid15 ? 6 : 4)); ctx.stroke();
      if (major) {
        ctx.fillStyle = '#ffffff'; ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillText(G.t('card')[Math.round(wrap360(ai) / 45) % 8], x, yb + 12);
      } else if (mid15 && Math.abs(x - W / 2) > 40) {
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(String(Math.round(wrap360(ai))), x, yb + 12);
      }
    }
    const txt = G.dir16(c) + ' ' + G.num(wrap360(c), 0) + '°';
    ctx.font = '600 13px system-ui, sans-serif';
    const w = ctx.measureText(txt).width + 14;
    ctx.fillStyle = '#ffffff'; roundRect(ctx, W / 2 - w / 2, yb + 9, w, 20, 6); ctx.fill();
    ctx.fillStyle = '#00101f'; ctx.textBaseline = 'middle'; ctx.fillText(txt, W / 2, yb + 19.5);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  /* tocco: prima le etichette (anche quelle inclinate), poi il punto più vicino (entro 22 px) */
  function hitTest(hits, x, y, dots) {
    for (const q of hits) {
      if (q.rot) {
        const dx = x - q.x, dy = y - q.y;
        const u = dx * COS_A + dy * SIN_A, v = -dx * SIN_A + dy * COS_A;
        if (u >= -4 && u <= q.w + 4 && v >= -16 && v <= 6) return q.peak;
      } else if (x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) return q.peak;
    }
    let best = null, bd = 22;
    for (const d of (dots || [])) { const k = Math.hypot(d.x - x, d.y - y); if (k < bd) { bd = k; best = d.peak; } }
    return best;
  }

  /* =================================================================
     GESTI SUL PANORAMA
     Un dito: in verticale guarda in alto o in basso; in orizzontale ruota
     solo in modalità Manuale. Due dita: zoom. La modalità Bussola/Manuale
     si cambia SOLO con il pulsante.
     ================================================================= */
  const ptrs = new Map();
  let drag = null, pinch = null;
  pano.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { pano.setPointerCapture(e.pointerId); } catch (er) { }
    if (ptrs.size === 1) {
      drag = { x: e.clientX, y: e.clientY, c: st.center, v: st.vPan, moved: false };
    } else if (ptrs.size === 2) {
      drag = null;
      const [a, b] = Array.from(ptrs.values());
      const r = pano.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const gm = panoGeom(pano.clientWidth, pano.clientHeight);
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: st.zoom,
        az: st.center + (mx - pano.clientWidth / 2) / gm.ppd, ang: gm.angOf(my) };
    }
  });
  pano.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const W = pano.clientWidth;
    if (pinch && ptrs.size >= 2) {
      const [a, b] = Array.from(ptrs.values());
      const r = pano.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      setZoomAt(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, pinch.az, pinch.ang, mx, my);
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) {
      if (!st.follow) st.center = wrap360(drag.c - dx / (basePpd(W) * st.zoom));
      st.vPan = drag.v + dy;
      requestDraw();
    }
  });
  function endPtr(e) {
    const wasTap = drag && !drag.moved && ptrs.size === 1;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (wasTap && e.type === 'pointerup') {
      const r = pano.getBoundingClientRect();
      const hit = hitTest(st.hits, e.clientX - r.left, e.clientY - r.top, st.dots);
      if (hit) openCard(hit); else closeCard();
    }
    if (ptrs.size === 1) {
      const p = Array.from(ptrs.values())[0];
      drag = { x: p.x, y: p.y, c: st.center, v: st.vPan, moved: true };
    } else if (ptrs.size === 0) drag = null;
  }
  pano.addEventListener('pointerup', endPtr);
  pano.addEventListener('pointercancel', endPtr);
  /* zoom minimo per questo schermo: su quelli molto larghi si ferma prima, per non far vedere due volte la stessa montagna */
  function zoomMin() {
    const W = pano.clientWidth;
    return Math.max(ZMIN, Math.min(1, Math.ceil(W / (360 * basePpd(W)) * 10) / 10));
  }
  /* zoom mantenendo fermo il punto sotto le dita (in Bussola resta fermo il centro) */
  function setZoomAt(z, az, ang, mx, my) {
    const W = pano.clientWidth, H = pano.clientHeight;
    st.zoom = clamp(z, zoomMin(), ZMAX);
    const gm = panoGeom(W, H);
    if (!st.follow) st.center = wrap360(az - (mx - W / 2) / gm.ppd);
    st.vPan += my - gm.yOf(ang);
    panoGeom(W, H);
    renderZoom(); requestDraw();
  }
  function zoomStep(f) {
    const W = pano.clientWidth, H = pano.clientHeight;
    const gm = panoGeom(W, H);
    /* da 1 in giù: passi di 0,1 e vista ricentrata */
    let low = 0;
    if (f < 1) { if (st.zoom <= 1.01) low = st.zoom - 0.1; else if (st.zoom * f <= 1.01) low = 1; }
    else if (st.zoom < 0.95) low = st.zoom + 0.1;
    if (low) { st.zoom = clamp(Math.round(low * 10) / 10, zoomMin(), 1); st.vPan = 0; renderZoom(); requestDraw(); return; }
    /* i pulsanti ingrandiscono sul crinale davanti a te (linea del cielo al centro) */
    zoomOnRidge(st.zoom * f, gm);
  }
  /* zoom z con il crinale al centro della vista portato a poco più di metà schermo */
  function zoomOnRidge(z, gm) {
    let ang = gm.angOf((gm.topT + gm.bottom) / 2);
    const R = st.res;
    if (R) {
      const hor = R.horizon, f0 = wrap360(st.center) / hor.step, i0 = Math.floor(f0), t = f0 - i0;
      ang = hor.far[i0 % hor.nAz] * (1 - t) + hor.far[(i0 + 1) % hor.nAz] * t;
    }
    setZoomAt(z, st.center, ang, pano.clientWidth / 2, gm.bottom * 0.58);
  }
  /* Proporzioni reali: spento = altezze accentuate fino a 6 volte. Lo zoom non cambia */
  function renderReal() { $('#btnReal').classList.toggle('on', set.real); $('#btnReal').setAttribute('aria-pressed', set.real); }
  $('#btnReal').addEventListener('click', () => {
    set.real = !set.real; save(); renderReal();
    zoomOnRidge(st.zoom, panoGeom(pano.clientWidth, pano.clientHeight));
  });
  function renderZoom() { $('#zoomVal').textContent = (Math.round(st.zoom * 10) / 10).toString().replace('.', G.lang === 'it' ? ',' : '.') + '×'; }
  $('#btnZoomIn').addEventListener('click', () => zoomStep(1.6));
  $('#btnZoomOut').addEventListener('click', () => zoomStep(1 / 1.6));
  function setFollow(on) {
    st.follow = on;
    $('#btnFollow').classList.toggle('on', on);
    const m = $('#modeLabel'); m.textContent = G.t(on ? 'mode.compass' : 'mode.manual'); m.classList.toggle('on', on);
  }
  $('#btnFollow').addEventListener('click', () => { setFollow(!st.follow); requestDraw(); });

  /* =================================================================
     RICERCA VETTA (solo Panorama): tra tutte le vette entro 250 km, col nome
     mostrato o con gli altri nomi di OpenStreetMap. Una freccia ai lati dice
     da che parte girarsi; sparisce quando la vetta è nell'inquadratura.
     La ricerca resta attiva finché non si tocca di nuovo la lente.
     ================================================================= */
  const FIND_MAX = 50;                         /* risultati elencati */
  const ALT_NAME = /^(name:|alt_name|old_name|loc_name|official_name|short_name)/;
  let findGen = 0;
  /* senza maiuscole, accenti, apostrofi e trattini */
  const plainName = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const nameCache = new WeakMap();
  /* nomi di una vetta: prima quello mostrato, poi gli altri, senza doppioni */
  function namesOf(p) {
    let l = nameCache.get(p);
    if (!l) {
      l = [];
      const tg = p.tags || {}, add = v => { const k = plainName(v); if (k && !l.some(x => x.k === k)) l.push({ k, v: v.trim() }); };
      if (tg.name) add(tg.name);
      for (const t in tg) if (ALT_NAME.test(t)) String(tg[t]).split(';').forEach(add);
      nameCache.set(p, l);
    }
    return l;
  }
  /* 0 = nome uguale, 1 = inizia così, 2 = inizia così una parola, 3 = contenuto, 4 = parole sparse, -1 = no */
  function matchRank(k, q) {
    if (k === q) return 0;
    const i = k.indexOf(q);
    if (i === 0) return 1;
    if (i > 0) return (' ' + k).includes(' ' + q) ? 2 : 3;
    return q.includes(' ') && q.split(' ').every(w => k.includes(w)) ? 4 : -1;
  }
  function searchPeaks(q) {
    const out = [];
    for (const p of st.peaksRaw || []) {
      if (!p.tags || !p.tags.name) continue;
      let r = -1, alt = null;
      namesOf(p).forEach((n, i) => {
        const m = matchRank(n.k, q);
        if (m >= 0 && (r < 0 || m < r)) { r = m; alt = i ? n.v : null; }
      });
      if (r < 0) continue;
      const d = D.distance(st.base.lat, st.base.lon, p.lat, p.lon);
      if (d > D.MAXD || d < 50) continue;
      out.push({ p, r, alt, d });
    }
    return out.sort((a, b) => a.r - b.r || a.d - b.d);
  }
  function renderFindList() {
    const box = $('#findList'), msg = $('#findMsg'), q = plainName($('#inFind').value);
    box.textContent = '';
    if (!st.base || !(st.peaksRaw || []).length) { msg.textContent = G.t('find.nodata'); return []; }
    if (q.length < 2) { msg.textContent = G.t('find.min'); return []; }
    const res = searchPeaks(q), notes = [];
    if (!res.length) notes.push(G.t('find.none'));
    if (res.length > FIND_MAX) notes.push(G.t('find.more', { n: FIND_MAX, t: G.num(res.length) }));
    if (pk.active) notes.push(G.t('find.loading'));
    msg.textContent = notes.join(' ');
    for (const f of res.slice(0, FIND_MAX)) {
      const b = document.createElement('button'); b.className = 'pk';
      const l = document.createElement('div'), n = document.createElement('div'), s = document.createElement('div'), a = document.createElement('div');
      n.className = 'n'; n.textContent = f.p.tags.name + (f.alt ? ' (' + f.alt + ')' : '');
      const ele = parseFloat(String(f.p.tags.ele || '').replace(',', '.'));
      s.className = 's'; s.textContent = (isFinite(ele) ? G.num(Math.round(ele)) + ' m · ' : '') + G.num(f.d / 1000, 1) + ' km';
      const az = D.bearing(st.base.lat, st.base.lon, f.p.lat, f.p.lon);
      a.className = 'az'; a.textContent = G.dir16(az) + ' ' + G.num(az, 0) + '°';
      l.appendChild(n); l.appendChild(s); b.appendChild(l); b.appendChild(a);
      b.addEventListener('click', () => chooseFind(f.p));
      box.appendChild(b);
    }
    return res;
  }
  function renderFindBtn() { $('#btnFind').classList.toggle('on', find.open || !!find.raw); }
  /* l'elenco non finisce sotto la tastiera */
  function fitFind() {
    const v = window.visualViewport, b = $('#findBox');
    if (!find.open || !v) return;
    const room = v.offsetTop + v.height - b.getBoundingClientRect().top - 8;
    b.style.maxHeight = Math.max(120, Math.min(room, b.parentNode.clientHeight - b.offsetTop - 42)) + 'px';
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitFind);
  let passoFind = null;
  function openFind() {
    closeCard();
    find.open = true; $('#inFind').value = ''; $('#inFind').placeholder = G.t('find.ph');
    $('#findBox').classList.add('on'); renderFindBtn(); renderFindList(); fitFind();
    passoFind = App.apriPasso(() => {
      passoFind = null; find.open = false;
      $('#inFind').blur(); $('#findBox').classList.remove('on'); $('#findList').textContent = '';
      renderFindBtn();
    });
    $('#inFind').focus();
  }
  function closeFind() { if (passoFind) App.chiudiPasso(passoFind); }
  function endFind() {
    findGen++; find.raw = find.peak = find.res = null;
    renderFindBtn(); renderStatus(); requestDraw();
  }
  function chooseFind(p) {
    closeFind();
    find.raw = p; find.peak = find.res = null;
    renderFindBtn(); updateFind(true);
  }
  /* dati della vetta cercata dal punto e dall'elevazione attuali; scelta = appena scelta dall'elenco */
  async function updateFind(scelta) {
    if (!find.raw || st.page === 'camera') return;
    const R = st.res, gen = ++findGen;
    if (!R) { find.peak = null; requestDraw(); return; }
    const p = R.visible.find(x => x.id === find.raw.id) || await D.onePeak(st.dem, R.obs, R.horizon, find.raw);
    if (gen !== findGen || !find.raw) return;
    if (!p) { endFind(); return; }                         /* spostandosi è uscita dai 250 km */
    find.peak = p;
    if (scelta) find.res = null;
    if (scelta && !st.follow) st.center = p.az;
    if (find.res !== R) {
      /* scelta nuova, altra elevazione o altro luogo: la vista si alza o si abbassa solo se la vetta resterebbe fuori */
      find.res = R;
      const gm = panoGeom(pano.clientWidth, pano.clientHeight), y = gm.yOf(p.elev);
      if (y < 170 || y > gm.bottom - 60) st.vPan += gm.bottom * 0.58 - y;
    }
    renderStatus(); requestDraw();
  }
  /* half = metà dei gradi inquadrati */
  function showArrows(half) {
    const dl = find.peak ? wrap180(find.peak.az - st.center) : 0, out = !!find.peak && Math.abs(dl) > half;
    $('#frecSx').classList.toggle('on', out && dl < 0);
    $('#frecDx').classList.toggle('on', out && dl > 0);
  }
  $('#btnFind').addEventListener('click', () => { if (find.open) closeFind(); else if (find.raw) endFind(); else openFind(); });
  $('#inFind').addEventListener('input', renderFindList);
  $('#inFind').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const res = renderFindList();
    if (res.length === 1) chooseFind(res[0].p); else $('#inFind').blur();
  });

  /* =================================================================
     SCHEDA DETTAGLI: riassunto in basso, si allarga trascinandola in su
     ================================================================= */
  function buildDetail(body, p) {
    body.textContent = '';
    const tbl = document.createElement('table'); tbl.className = 'dt';
    const add = (k, v) => {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = k;
      const b = document.createElement('td'); b.textContent = v;
      tr.appendChild(a); tr.appendChild(b); tbl.appendChild(tr);
    };
    const tg = p.tags || {};
    const alt = [];
    for (const k in tg) if (ALT_NAME.test(k) && tg[k] !== p.name) alt.push(tg[k] + (k.startsWith('name:') ? ' (' + k.slice(5) + ')' : ''));
    add(G.t('det.type'), tg.natural === 'volcano' ? G.t('type.volcano') : G.t('type.peak'));
    if (alt.length) add(G.t('det.altnames'), alt.join(', '));
    add(G.t('det.ele'), p.eleOsm !== null ? G.num(p.eleOsm, 0) + ' m' : G.t('det.nd'));
    add(G.t('det.eledem'), G.num(Math.round(p.eleDem)) + ' m');
    add(G.t('det.dist'), G.num(p.d / 1000, 1) + ' km');
    add(G.t('det.az'), G.num(p.az, 1) + '° (' + G.dir16(p.az) + ')');
    add(G.t('det.elev'), (p.elev >= 0 ? '+' : '') + G.num(p.elev, 2) + '°');
    add(G.t('det.diff'), (p.diff >= 0 ? '+' : '') + G.num(Math.round(p.diff)) + ' m');
    add(G.t('det.prom'), p.prom !== null ? G.num(p.prom, 0) + ' m' : G.t('det.nd'));
    add(G.t('det.coord'), p.lat.toFixed(5) + ', ' + p.lon.toFixed(5));
    body.appendChild(tbl);
    const h1 = document.createElement('div'); h1.className = 'subh'; h1.textContent = G.t('det.links');
    body.appendChild(h1);
    const links = document.createElement('table'); links.className = 'dt';
    const addL = (k, v, href) => {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = k;
      const b = document.createElement('td'); const l = document.createElement('a');
      l.href = href; l.target = '_blank'; l.rel = 'noopener'; l.textContent = v; b.appendChild(l);
      tr.appendChild(a); tr.appendChild(b); links.appendChild(tr);
    };
    addL('OpenStreetMap', 'node/' + p.id, 'https://www.openstreetmap.org/node/' + encodeURIComponent(p.id));
    if (tg.wikipedia) {
      const m = String(tg.wikipedia).match(/^([a-z\-]+):(.+)$/);
      if (m) addL('Wikipedia', tg.wikipedia, 'https://' + m[1] + '.wikipedia.org/wiki/' + encodeURIComponent(m[2].replace(/ /g, '_')));
    }
    if (tg.wikidata && /^Q\d+$/.test(tg.wikidata)) addL('Wikidata', tg.wikidata, 'https://www.wikidata.org/wiki/' + tg.wikidata);
    addL('Maps', p.lat.toFixed(5) + ', ' + p.lon.toFixed(5), 'https://www.google.com/maps/search/?api=1&query=' + p.lat.toFixed(6) + ',' + p.lon.toFixed(6));
    body.appendChild(links);
    const h2 = document.createElement('div'); h2.className = 'subh'; h2.textContent = G.t('det.tags');
    body.appendChild(h2);
    const tt = document.createElement('table'); tt.className = 'dt tags';
    Object.keys(tg).sort().forEach(k => {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = k;
      const b = document.createElement('td'); b.textContent = tg[k];
      tr.appendChild(a); tr.appendChild(b); tt.appendChild(tr);
    });
    body.appendChild(tt);
  }
  /* ---------- Foto della vetta da Wikimedia Commons ----------
     Si cerca il file: dato wikimedia_commons o image di OpenStreetMap, altrimenti la foto
     principale (P18) della scheda Wikidata. Poi da Commons: miniatura, autore e licenza. */
  const photoCache = new Map();
  const plain = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  async function peakPhoto(p) {
    if (photoCache.has(p.id)) return photoCache.get(p.id);
    const tg = p.tags || {};
    let file = null;
    try {
      if (tg.wikimedia_commons && /^File:/i.test(tg.wikimedia_commons)) file = tg.wikimedia_commons.slice(5);
      else if (tg.image) {
        const m = String(tg.image).match(/commons\.wikimedia\.org\/wiki\/File:([^?#]+)/i);
        if (m) file = decodeURIComponent(m[1]);
      }
      if (!file && /^Q\d+$/.test(tg.wikidata || '')) {
        const r = await fetch('https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&origin=*&property=P18&entity=' + tg.wikidata);
        const j = await r.json();
        const c = j.claims && j.claims.P18 && j.claims.P18[0];
        if (c && c.mainsnak && c.mainsnak.datavalue) file = c.mainsnak.datavalue.value;
      }
      if (!file) { photoCache.set(p.id, null); return null; }
      const r2 = await fetch('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800&titles=' +
        encodeURIComponent('File:' + file.replace(/ /g, '_')));
      const j2 = await r2.json();
      const pg = j2.query && j2.query.pages && Object.values(j2.query.pages)[0];
      const ii = pg && pg.imageinfo && pg.imageinfo[0];
      if (!ii || !ii.thumburl) { photoCache.set(p.id, null); return null; }
      const md = ii.extmetadata || {};
      const ph = {
        thumb: ii.thumburl, page: ii.descriptionurl || ('https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file)),
        artist: plain(md.Artist && md.Artist.value), license: plain(md.LicenseShortName && md.LicenseShortName.value)
      };
      photoCache.set(p.id, ph);
      return ph;
    } catch (e) { return null; }      /* senza connessione: niente foto, la scheda resta com'è */
  }
  function showPhoto(p, ph) {
    if (st.sel !== p || !ph) return;
    const th = $('#cardThumb'); th.src = ph.thumb; th.hidden = false;
    const fig = document.createElement('figure'); fig.className = 'photo';
    const a = document.createElement('a'); a.href = ph.page; a.target = '_blank'; a.rel = 'noopener';
    const img = document.createElement('img'); img.src = ph.thumb; img.alt = p.name; img.loading = 'lazy';
    a.appendChild(img); fig.appendChild(a);
    const cap = document.createElement('figcaption');
    cap.textContent = G.t('det.photo.by', { a: ph.artist || G.t('det.photo.na'), l: ph.license || '?' });
    fig.appendChild(cap);
    const body = $('#cardBody'); body.insertBefore(fig, body.firstChild);
  }
  let passoCard = null;
  function openCard(p) {
    st.sel = p;
    const h = $('#cardName'); h.textContent = p.name + ' ';
    const sp = document.createElement('span'); sp.textContent = G.num(Math.round(p.ele)) + ' m'; h.appendChild(sp);
    $('#cardLine').textContent = G.num(p.d / 1000, 1) + ' km · ' + G.dir16(p.az) + ' ' + G.num(p.az, 1) + '° · ' + (p.diff >= 0 ? '+' : '') + G.num(Math.round(p.diff)) + ' m';
    $('#cardLine2').textContent = p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + ' · ' + G.t('card.more');
    buildDetail($('#cardBody'), p);
    $('#cardBody').scrollTop = 0;
    $('#cardThumb').hidden = true; $('#cardThumb').removeAttribute('src');
    peakPhoto(p).then(ph => showPhoto(p, ph));
    $('#card').classList.remove('open');
    $('#card').classList.add('on');
    if (!passoCard) passoCard = App.apriPasso(() => {
      passoCard = null; st.sel = null;
      $('#card').classList.remove('on', 'open');
      requestDraw();
    });
    requestDraw();
  }
  function closeCard() { if (passoCard) App.chiudiPasso(passoCard); }
  $('#btnCardClose').addEventListener('click', e => { e.stopPropagation(); closeCard(); });
  let cardDrag = null;
  $('#cardHead').addEventListener('pointerdown', e => { cardDrag = { y: e.clientY }; });
  $('#cardHead').addEventListener('pointerup', e => {
    if (!cardDrag) return;
    const dy = e.clientY - cardDrag.y; cardDrag = null;
    const card = $('#card');
    if (dy < -25) card.classList.add('open');
    else if (dy > 25) { if (card.classList.contains('open')) card.classList.remove('open'); else closeCard(); }
    else card.classList.toggle('open');
  });

  /* =================================================================
     FOTOCAMERA CON NOMI SOVRAPPOSTI (elevazione 0)
     ================================================================= */
  const video = $('#video'), overlay = $('#overlay');
  async function startCamera() {
    if (st.camStream) return;
    $('#camMsg').textContent = '';
    try {
      st.camStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      if (st.page !== 'camera') { stopCamera(); return; }
      video.srcObject = st.camStream;
      try { await video.play(); } catch (e) { }
    } catch (e) {
      st.camStream = null;
      $('#camMsg').textContent = G.t('cam.denied');
    }
  }
  function stopCamera() {
    if (st.camStream) { st.camStream.getTracks().forEach(t => t.stop()); st.camStream = null; }
    video.srcObject = null;
  }
  function focal(W, H, giro) {
    if (giro) [W, H] = [H, W];
    const fov = set.fov * DEG;
    const vw = video.videoWidth, vh = video.videoHeight;
    let L = Math.max(W, H);
    if (vw && vh) { const s = Math.max(W / vw, H / vh); L = s * Math.max(vw, vh); }
    return (L / 2) / Math.tan(fov / 2);
  }
  /* proiezione dalla direzione (azimut vero, angolo) al punto sullo schermo della fotocamera */
  function camProjector(W, H, corr, incl, giro) {       /* corr, incl: correzioni di direzione e inclinazione da usare al posto di quelle attuali; giro: vedi st.giro */
    if (corr === undefined) corr = correction();
    if (incl === undefined) incl = set.incl + st.inclA;
    const f = focal(W, H, giro);
    const th = (S.screenAngle() + (giro || 0)) * DEG, cT = Math.cos(th), sT = Math.sin(th);
    const X = S.X, Y = S.Y, Zv = S.Z;
    const proj = (azTrue, el) => {
      const a = (azTrue - corr) * DEG, e = (el - incl) * DEG, ce = Math.cos(e);
      const t0 = Math.sin(a) * ce, t1 = Math.cos(a) * ce, t2 = Math.sin(e);
      const dx = t0 * X[0] + t1 * X[1] + t2 * X[2];
      const dy = t0 * Y[0] + t1 * Y[1] + t2 * Y[2];
      const dz = t0 * Zv[0] + t1 * Zv[1] + t2 * Zv[2];
      if (dz > -0.05) return null;
      const sx = dx * cT - dy * sT, su = dx * sT + dy * cT;
      return [W / 2 + f * sx / -dz, H / 2 - f * su / -dz];
    };
    /* proiezione inversa: dal punto sullo schermo ad azimut magnetico e angolo, senza correzioni, telefono inclinato compreso */
    const dirAt = (x, y) => {
      const sx = (x - W / 2) / f, su = (H / 2 - y) / f;
      const dx = sx * cT + su * sT, dy = su * cT - sx * sT;
      const t = [0, 1, 2].map(i => dx * X[i] + dy * Y[i] - Zv[i]);
      return { az: wrap360(Math.atan2(t[0], t[1]) / DEG), el: Math.atan2(t[2], Math.hypot(t[0], t[1])) / DEG };
    };
    return { proj, dirAt, f, corr, incl };
  }
  /* Se lo schermo resta fermo mentre il telefono è girato, tutto il disegno si fa in un foglio dritto (larghezza e altezza
     scambiate) che poi si ruota. drittoWH: misure del foglio; ruotaFoglio: dal foglio allo schermo; dritto: dal tocco al foglio */
  function drittoWH() { const W = overlay.clientWidth, H = overlay.clientHeight; return st.giro ? [H, W] : [W, H]; }
  function ruotaFoglio(ctx, W, H) {        /* W, H: misure dello schermo */
    if (st.giro === 90) { ctx.translate(W, 0); ctx.rotate(Math.PI / 2); }
    else if (st.giro === 270) { ctx.translate(0, H); ctx.rotate(-Math.PI / 2); }
  }
  function dritto(e) {
    const r = overlay.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return st.giro === 90 ? { x: y, y: r.width - x } : st.giro === 270 ? { x: r.height - y, y: x } : { x, y };
  }

  /* ---------- Misure sull'immagine (js/immagine.js) ----------
     Solo a telefono quasi fermo, così il ritardo della fotocamera non conta. Cinque volte al secondo la deriva, circa due il profilo */
  const IMG_LATO = 320, IMG_VEL = 3;         /* lato lungo del fotogramma (pixel); gradi al secondo */
  const img = { t: 0, mosso: 0, tp: 0, rif: null, somma: 0, l: [], ok: -1e9, cv: null, ctx: null };
  function fotogramma(W, H) {
    const s = IMG_LATO / Math.max(W, H), w = Math.round(W * s), h = Math.round(H * s), vw = video.videoWidth, vh = video.videoHeight;
    if (!img.cv) { img.cv = document.createElement('canvas'); img.ctx = img.cv.getContext('2d', { willReadFrequently: true }); }
    if (img.cv.width !== w || img.cv.height !== h) { img.cv.width = w; img.cv.height = h; img.rif = null; }
    const k = Math.max(w / vw, h / vh);
    img.ctx.drawImage(video, (w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k);
    return { w, h, d: img.ctx.getImageData(0, 0, w, h).data };
  }
  function misuraImmagine(t) {
    if (!S.ok || S.scarto === null || al || cal.on || !st.camStream || !video.videoWidth || video.readyState < 2) { img.rif = null; return; }
    if (S.vel > IMG_VEL) { img.mosso = t; return; }
    if (t - img.mosso < 400) return;
    const W = overlay.clientWidth, H = overlay.clientHeight; if (!W || !H) return;
    const f = fotogramma(W, H), kx = f.w / W, ky = f.h / H;
    const scala = C => ({
      proj: (a, e) => { const q = C.proj(a, e); return q && [q[0] * kx, q[1] * ky]; },
      dirAt: (x, y) => C.dirAt(x / kx, y / ky)
    });
    /* deriva: non in movimento (funivia, auto), dove anche i punti lontani si spostano davvero */
    const P0 = scala(camProjector(W, H, 0, 0));
    if (S.pos && S.pos.vel > 1) img.rif = null;
    else {
      if (img.rif) {
        const c = S.corretta(); img.rif.forEach(p => { p.dir.az -= c - img.somma; }); img.somma = c;      /* correzioni della bussola nel frattempo */
        const m = G.immagine.deriva(img.rif, f, P0);
        if (m === null || Math.abs(m) > 1.5) img.rif = null; else S.deriva(clamp(m * 0.5, -0.1, 0.1));
      }
      if (!img.rif) { const r = G.immagine.punti(f, P0); img.somma = S.corretta(); img.rif = r.length >= 8 ? r : null; }
    }
    /* profilo: tre misure concordi prima di crederci */
    if (t - img.tp < 500 || !st.res || st.res.elev !== 0) return;
    img.tp = t;
    const C = camProjector(W, H), P1 = scala(C), az0 = wrap360(C.dirAt(W / 2, H / 2).az + C.corr);
    const el0 = C.dirAt(W / 2, H / 2).el + C.incl, a = C.proj(az0 - 1, el0), b = C.proj(az0 + 1, el0);
    if (!a || !b || Math.abs(el0) > 25) return;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = Math.abs(b[0] - a[0]) / L, uy = Math.abs(b[1] - a[1]) / L;
    const mezzo = Math.atan(Math.min(W / 2 / (ux || 1e-9), H / 2 / (uy || 1e-9)) / C.f) / DEG;
    const r = G.immagine.profilo(f, P1.proj, st.res.horizon, az0, mezzo);
    while (img.l.length && t - img.l[0].t > 8000) img.l.shift();
    if (!r) return;
    img.l.push({ t, v: r.az + S.corretta(), e: st.inclA - r.el });
    const u = img.l.slice(-3); if (u.length < 3) return;
    const ds = u.map(x => wrap180(x.v - u[0].v)), es = u.map(x => x.e), dist = l => Math.max(...l) - Math.min(...l), med = l => l.slice().sort((p, q) => p - q)[1];
    if (dist(ds) > 0.8 || dist(es) > 0.8) return;
    if (!S.misura(wrap180(u[0].v + med(ds) - S.corretta()), 0.6)) return;
    st.inclA += (med(es) - st.inclA) * 0.5; img.ok = t; requestDraw();
  }
  /* linea del cielo sopra la fotocamera */
  function drawProfile(ctx, hor, proj, headTrue, span) {
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    let pen = false;
    for (let az = headTrue - span; az <= headTrue + span; az += 0.5) {
      const i = Math.round(wrap360(az) / hor.step) % hor.nAz;
      const q = proj(az, hor.far[i]);
      if (!q) { pen = false; continue; }
      if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
    }
    ctx.stroke();
  }
  /* profilo delle montagne, punti e nomi sopra la fotocamera (schermo e foto) */
  function drawCamLayer(ctx, W, H, topLimit) {
    const R = st.res;
    if (!R || R.elev !== 0 || !S.ok) return { placed: [], items: [] };
    const v = S.view();
    const { proj, corr } = camProjector(W, H, undefined, undefined, st.giro);
    const headTrue = wrap360(v.heading + corr);
    const hor = R.horizon;
    const span = set.fov * 0.9 + 10;
    drawProfile(ctx, hor, proj, headTrue, span);
    const items = [];
    for (const p of R.visible) {
      if (Math.abs(wrap180(p.az - headTrue)) > span) continue;
      const q = proj(p.az, p.elev);
      if (!q || q[0] < -20 || q[0] > W + 20 || q[1] < 0 || q[1] > H + 20) continue;
      items.push({ x: q[0], y: q[1], l1: p.name, l2: label2(p), prio: p === st.sel ? 1e12 : prio(p), peak: p });
    }
    items.sort((a, b) => b.prio - a.prio);
    const placed = placePills(ctx, items, W, topLimit, [], 6);
    drawPills(ctx, placed, 0.82);
    for (const it of items) {
      ctx.fillStyle = '#4db2ff'; ctx.beginPath(); ctx.arc(it.x, it.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    return { placed, items };
  }
  function drawCam() {
    const foglio = fitCanvas(overlay), ctx = foglio.ctx, [W, H] = drittoWH();
    ctx.clearRect(0, 0, foglio.W, foglio.H);
    st.camRects = []; st.camDots = [];
    const hud = $('#camHud');
    if (!S.ok) { hud.textContent = '—'; return; }
    const v = S.view(), off = al ? al.val : set.offset, inc = al ? al.valI : set.incl, pitch = v.pitch + inc + (al ? 0 : st.inclA);
    const headTrue = wrap360(v.heading + correction() - set.offset + off);
    hud.textContent = G.dir16(headTrue) + ' ' + G.num(headTrue, 0) + '° · ' + signed(pitch) + '°' + corrTxt(off, inc) +
      (!al && performance.now() - img.ok < 10000 ? ' · ' + G.t('st.prof') : '');
    ctx.save(); ruotaFoglio(ctx, foglio.W, foglio.H);
    if (al) { drawAlign(ctx, W, H, headTrue); ctx.restore(); return; }
    const { placed, items } = drawCamLayer(ctx, W, H, st.giro && (st.giro === 90) === (set.lato === 'dx') ? 104 : 48);
    ctx.restore();
    st.camRects = placed.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h, peak: p.it.peak }));
    st.camDots = items.map(it => ({ x: it.x, y: it.y, peak: it.peak }));
  }

  /* ---------- Scatto: immagine della fotocamera con bussola, profilo, nomi, logo e dati ---------- */
  function drawLogo(ctx, x, y, size) {
    /* "il" sottile, il resto in grassetto, tutto bianco; la O è una lente nera col bordo azzurro */
    ctx.save();
    const car = ' ' + size + 'px system-ui, -apple-system, Roboto, sans-serif';
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * 0.25;
    ctx.font = '400' + car; ctx.fillText('il', x, y);
    const w0 = ctx.measureText('il ').width;
    ctx.font = '800' + car; ctx.fillText('bald', x + w0, y);
    const w1 = w0 + ctx.measureText('bald').width;
    const r = size * 0.493, cx = x + w1 + size * 0.053 + r, cy = y - size * 0.3;
    ctx.strokeStyle = '#4db2ff'; ctx.lineWidth = size * 0.156;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 0.072; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * 0.25; ctx.fillStyle = '#ffffff';
    ctx.fillText('cchiale', cx + r + size * 0.043, y);
    ctx.restore();
  }
  function drawCamCompass(ctx, W, H, headTrue, f) {
    /* striscia della bussola in basso, bianca, come sotto il panorama */
    const hgt = 40, yb = H - hgt;
    ctx.fillStyle = 'rgba(6,18,31,.78)'; ctx.fillRect(0, yb, W, hgt);
    const ppd = f * Math.tan(DEG);
    const half = W / 2 / ppd, stepDeg = ppd > 30 ? 1 : 5;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineWidth = 1;
    for (let a = Math.ceil((headTrue - half) / stepDeg) * stepDeg; a <= headTrue + half; a += stepDeg) {
      const x = W / 2 + (a - headTrue) * ppd, ai = Math.round(a);
      const major = ((ai % 45) + 45) % 45 === 0, mid = ((ai % 15) + 15) % 15 === 0;
      ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,.6)';
      ctx.beginPath(); ctx.moveTo(x, yb); ctx.lineTo(x, yb + (major ? 10 : mid ? 7 : 4)); ctx.stroke();
      if (major) { ctx.fillStyle = '#ffffff'; ctx.font = '600 13px system-ui, sans-serif'; ctx.fillText(G.t('card')[Math.round(wrap360(ai) / 45) % 8], x, yb + 14); }
      else if (mid && Math.abs(x - W / 2) > 44) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '12px system-ui, sans-serif'; ctx.fillText(String(Math.round(wrap360(ai))), x, yb + 14); }
    }
    const txt = G.dir16(headTrue) + ' ' + G.num(headTrue, 0) + '°';
    ctx.font = '700 14px system-ui, sans-serif';
    const w = ctx.measureText(txt).width + 16;
    ctx.fillStyle = '#ffffff'; roundRect(ctx, W / 2 - w / 2, yb + 10, w, 22, 6); ctx.fill();
    ctx.fillStyle = '#00101f'; ctx.textBaseline = 'middle'; ctx.fillText(txt, W / 2, yb + 21.5);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  async function takePhoto() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!st.camStream || !vw || !vh) { camNote('shot.nocam'); return; }
    const Ws = overlay.clientWidth, Hs = overlay.clientHeight, [W, H] = drittoWH();      /* schermo, e foto: sempre dritta */
    /* stessa inquadratura dello schermo (video "a riempire"), alla risoluzione della fotocamera */
    const sc = Math.max(Ws / vw, Hs / vh), F = Math.min(1 / sc, 4);
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * F); cv.height = Math.round(H * F);
    const ctx = cv.getContext('2d');
    ctx.scale(F, F);
    ctx.save();
    if (st.giro === 90) { ctx.translate(0, H); ctx.rotate(-Math.PI / 2); } else if (st.giro === 270) { ctx.translate(W, 0); ctx.rotate(Math.PI / 2); }
    ctx.drawImage(video, (Ws - vw * sc) / 2, (Hs - vh * sc) / 2, vw * sc, vh * sc);
    ctx.restore();
    const v = S.ok ? S.view() : null;
    const headTrue = v ? wrap360(v.heading + correction()) : 0;
    if (v) drawCamLayer(ctx, W, H, 110);
    if (v) drawCamCompass(ctx, W, H, headTrue, focal(W, H, st.giro));
    /* logo e dati in alto a sinistra */
    drawLogo(ctx, 14, 34, 22);
    const lines = [fmtDate(Date.now())];
    const p = curPos();
    if (p) lines.push(p.lat.toFixed(5) + ', ' + p.lon.toFixed(5));
    if (st.base) lines.push(G.t('st.alt', { m: G.num(Math.round(st.base.ground - D.EYE)) }));
    if (v) lines.push(G.dir16(headTrue) + ' ' + G.num(headTrue, 0) + '° · ' + signed(v.pitch + set.incl + st.inclA) + '°');
    ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 4;
    lines.forEach((t, k) => ctx.fillText(t, 16, 56 + k * 16));
    ctx.shadowBlur = 0;
    const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) { camNote('shot.err'); return; }
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const name = 'il-baldocchiale-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.jpg';
    flash();
    /* iPhone: pannello Condividi (da lì "Salva immagine" va nel Rullino); altrove: scaricamento */
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const file = typeof File === 'function' ? new File([blob], name, { type: 'image/jpeg' }) : null;
    if (ios && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'il baldOcchiale' }); camNote('shot.ok'); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    camNote('shot.ok');
  }
  function flash() {
    const f = $('#camFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  $('#btnShot').addEventListener('click', e => { e.stopPropagation(); takePhoto(); });

  /* ---------- Allineamento su una vetta ----------
     Pressione lunga su un nome, poi si trascina sulla cima reale. Immagine e bussola restano attive: il nome segue
     il dispositivo a ogni lettura dei sensori e il trascinamento cambia solo la correzione, così il movimento
     della mano non entra nel calcolo. Si può trascinare da qualsiasi punto dello schermo, per non coprire la cima.
     Si salvano la direzione e l'inclinazione. */
  const PRESS_MS = 500, OFF_MAX = 20;
  let passoAl = null, press = null, pressed = false;           /* pressed: il "click" che segue la pressione lunga va ignorato */
  function camNote(k, vars) {
    const m = $('#camMsg'), t = G.t(k, vars);
    m.textContent = t;
    setTimeout(() => { if (m.textContent === t) m.textContent = ''; }, 5000);
  }
  function startAlign(p, ptr) {
    if (!S.ok || !st.camStream || !video.videoWidth) return;
    const [W, H] = drittoWH();
    const q = camProjector(W, H, undefined, undefined, st.giro).proj(p.az, p.elev);
    if (!q) return;
    if (Math.abs(q[0] - W / 2) > W / 6) { camNote('al.center'); return; }      /* ai lati l'errore del campo visivo falserebbe il risultato */
    closeCard();
    /* direzione: raw = correzione esatta, val = al decimo; inclinazione: rawI e valI */
    al = { peak: p, raw: set.offset, val: set.offset, rawI: set.incl + st.inclA, valI: Math.round((set.incl + st.inclA) * 10) / 10 || 0, ptr };
    $('#page-camera').classList.add('allinea');
    passoAl = App.apriPasso(() => {
      passoAl = null; al = null;
      $('#page-camera').classList.remove('allinea');
      requestDraw();
    });
    renderAlign(); requestDraw();
  }
  function endAlign() {
    clearTimeout(press && press.t); press = null;
    if (passoAl) App.chiudiPasso(passoAl);
  }
  const alOver = () => Math.abs(al.val) > OFF_MAX || Math.abs(al.valI) > OFF_MAX;
  function renderAlign() {
    const drag = !!al.ptr, over = alOver();
    $('#alignBar').classList.toggle('pronto', !drag);
    $('#btnAlignYes').disabled = over;
    $('#alignMsg').textContent = drag ? G.t('al.drag') : G.t(over ? 'al.limit' : 'al.value', { v: signed(al.val), i: signed(al.valI) });
  }
  const alignProj = (W, H) => camProjector(W, H, correction() - set.offset + al.raw, al.rawI, st.giro);
  const alignPoint = pr => pr.proj(al.peak.az, al.peak.elev);     /* dove sta adesso il nome sullo schermo */
  function moveAlign(x, y) {
    const [W, H] = drittoWH(), pr = alignProj(W, H), q = alignPoint(pr);
    const dx = x - al.ptr.x, dy = y - al.ptr.y;
    al.ptr.x = x; al.ptr.y = y;
    if (!q) return;
    const n = pr.dirAt(clamp(q[0] + dx, 0, W), clamp(q[1] + dy, 0, H));
    al.raw = wrap180(al.peak.az - n.az - (correction() - set.offset));
    al.val = Math.round(al.raw * 10) / 10 || 0;
    al.rawI = al.peak.elev - n.el;
    al.valI = Math.round(al.rawI * 10) / 10 || 0;
    renderAlign(); requestDraw();
  }
  function drawAlign(ctx, W, H, headTrue) {
    const pr = alignProj(W, H), q = alignPoint(pr);
    if (st.res && st.res.elev === 0) drawProfile(ctx, st.res.horizon, pr.proj, headTrue, set.fov * 0.9 + 10);
    if (!q || q[0] < -20 || q[0] > W + 20) return;
    const [ax, ay] = q;
    const it = { x: ax, y: ay - 10, l1: al.peak.name, l2: label2(al.peak), peak: al.peak };
    drawPills(ctx, placePills(ctx, [it], W, -100, [], 1), 0.82);
    /* mirino: anello aperto al centro, per vedere la cima */
    for (const [c, w] of [['rgba(6,18,31,.8)', 5], ['#ffffff', 2]]) {
      ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath(); ctx.arc(ax, ay, 11, 0, Math.PI * 2);
      for (const [a, b] of [[-1, 0], [1, 0], [0, 1]]) { ctx.moveTo(ax + a * 4, ay + b * 4); ctx.lineTo(ax + a * 17, ay + b * 17); }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }
  overlay.addEventListener('pointerdown', e => {
    const d = dritto(e);
    if (al) {
      if (al.ptr) return;
      try { overlay.setPointerCapture(e.pointerId); } catch (er) { }
      al.ptr = { id: e.pointerId, x: d.x, y: d.y }; renderAlign();
      return;
    }
    pressed = false;
    clearTimeout(press && press.t); press = null;
    if (!e.isPrimary) return;
    const p = hitTest(st.camRects, d.x, d.y);
    if (!p) return;
    press = { id: e.pointerId, x: d.x, y: d.y, x0: d.x, y0: d.y };
    press.t = setTimeout(() => {
      const q = press; press = null; pressed = true;
      try { overlay.setPointerCapture(q.id); } catch (er) { }
      startAlign(p, { id: q.id, x: q.x, y: q.y });
    }, PRESS_MS);
  });
  overlay.addEventListener('pointermove', e => {
    const d = dritto(e);
    if (al) { if (al.ptr && al.ptr.id === e.pointerId) moveAlign(d.x, d.y); return; }
    if (!press || press.id !== e.pointerId) return;
    press.x = d.x; press.y = d.y;
    if (Math.hypot(press.x - press.x0, press.y - press.y0) > 10) { clearTimeout(press.t); press = null; }
  });
  function alignUp(e) {
    clearTimeout(press && press.t); press = null;
    if (al && al.ptr && al.ptr.id === e.pointerId) { al.ptr = null; renderAlign(); }
  }
  overlay.addEventListener('pointerup', alignUp);
  overlay.addEventListener('pointercancel', alignUp);
  $('#btnAlignNo').addEventListener('click', endAlign);
  $('#btnAlignYes').addEventListener('click', () => {
    if (!al || alOver()) return;
    setOffset(al.val); setIncl(al.valI); st.inclA = 0; S.blocca(); img.l = []; img.ok = -1e9; endAlign();
    camNote('al.done', { v: signed(set.offset), i: signed(set.incl) });
  });

  overlay.addEventListener('click', e => {
    if (al || pressed) { pressed = false; return; }
    const d = dritto(e), hit = hitTest(st.camRects, d.x, d.y, st.camDots);
    if (hit) openCard(hit); else closeCard();
  });

  /* =================================================================
     CALIBRAZIONE DELLA BUSSOLA: a ogni apertura (non se la pagina è stata ricaricata), dopo lo splash e quando la bussola
     dà i dati, oppure da Setup con "Ricalibra bussola". Finisce quando:
     1. il dispositivo è ruotato abbastanza attorno a ciascuno dei suoi tre assi;
     2. la bussola concorda col giroscopio in ogni posizione (senza giroscopio basta il punto 1).
     ================================================================= */
  const CAL_DEG = 720, CAL_MIN = 25;           /* gradi richiesti per asse; sotto CAL_MIN gradi al secondo non si conta */
  const CAL_SEC = 6, CAL_N = 40, CAL_TOL = 6;   /* verifica: letture degli ultimi secondi, quante almeno, scarto accettato (±gradi) */
  const cal = { done: ricaricata(), on: false };
  let passoCal = null;
  function resetCalib() {
    Object.assign(cal, { done: false, acc: [0, 0, 0], prev: null, t: 0, l: [] });
    $('#calFill').style.width = '0'; $('#calBar').setAttribute('aria-valuenow', 0); $('#calText').textContent = G.t('cal.text');
  }
  /* scarto tra bussola e giroscopio negli ultimi secondi: metà della fascia che contiene l'80% delle letture; null = letture
     insufficienti. La bussola arriva un po' in ritardo sul giroscopio: il ritardo si stima dalle letture e si toglie */
  function calScarto(t) {
    while (cal.l.length && t - cal.l[0].t > CAL_SEC * 1000) cal.l.shift();
    cal.l.push({ t, v: S.scarto, w: S.velZ });
    const N = cal.l.length; if (N < CAL_N) return null;
    const y = cal.l.map(x => wrap180(x.v - cal.l[0].v)), my = y.reduce((p, x) => p + x, 0) / N, mw = cal.l.reduce((p, x) => p + x.w, 0) / N;
    let sxy = 0, sxx = 1e-6;
    cal.l.forEach((x, i) => { sxy += (x.w - mw) * (y[i] - my); sxx += (x.w - mw) * (x.w - mw); });
    const rit = clamp(sxy / sxx, -0.15, 0.15);              /* secondi */
    const v = cal.l.map((x, i) => y[i] - rit * x.w).sort((p, q) => p - q);
    cal.med = cal.l[0].v + v[N >> 1];
    return (v[Math.round((N - 1) * 0.9)] - v[Math.round((N - 1) * 0.1)]) / 2;
  }
  function calibra() {
    if (!cal.on && (!S.ok || $('#splash'))) return;
    if (!cal.on) { resetCalib(); cal.on = true; $('#calib').classList.add('on');
      passoCal = App.apriPasso(() => { passoCal = null; cal.done = true; cal.fine = null; cal.on = false; $('#calib').classList.remove('on'); }); }
    const now = { X: S.X, Y: S.Y, Z: S.Z }, t = S.stamp;
    if (cal.prev && t - cal.t < 40) return;
    if (cal.prev && t - cal.t < 500) {
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], p = cal.prev;
      const w = [dot(now.Y, p.Z), dot(now.Z, p.X), dot(now.X, p.Y)];
      w.forEach((v, i) => {
        const g = Math.abs(Math.asin(clamp(v, -1, 1))) / DEG;
        if (g / (t - cal.t) * 1000 > CAL_MIN) cal.acc[i] = Math.min(CAL_DEG, cal.acc[i] + g);
      });
      const mov = (cal.acc[0] + cal.acc[1] + cal.acc[2]) / (3 * CAL_DEG), giro = S.scarto !== null, sc = giro ? calScarto(t) : null;
      const ok = mov >= 1 && (!giro || (sc !== null && sc <= CAL_TOL));
      const f = Math.round(ok ? 100 : mov * (giro ? 90 : 99));
      $('#calFill').style.width = f + '%'; $('#calBar').setAttribute('aria-valuenow', f);
      if (ok) {
        cal.done = true;
        if (giro) { S.riparti(cal.med); img.l = []; }      /* la bussola vale quanto la media di tutte le posizioni, non quanto l'ultima lettura */
        $('#calText').textContent = giro ? G.t('cal.done', { v: G.num(Math.max(sc, 0.1), 1) }) : G.t('cal.moved');
        const fine = cal.fine = {}; setTimeout(() => { if (cal.fine === fine) endCalib(); }, 2000);
      } else if (mov >= 1 && sc !== null) $('#calText').textContent = G.t('cal.unstable');
    }
    cal.prev = now; cal.t = t;
  }
  function endCalib() { if (passoCal) App.chiudiPasso(passoCal); }
  $('#btnCalSkip').addEventListener('click', endCalib);
  $('#btnRecal').addEventListener('click', () => { cal.fine = null; cal.done = false; });      /* la finestra si apre al fotogramma successivo */

  /* =================================================================
     CICLO DI DISEGNO (solo per la pagina visibile)
     ================================================================= */
  let drawReq = false, lastDraw = 0, lastStamp = -1;
  /* ogni fotogramma se il telefono ce la fa; altrimenti meno spesso, lasciando libero circa un terzo del tempo */
  let lastLoop = 0, costo = 5, pausa = 10;
  function disegna(f) {
    const t0 = performance.now(); f();
    costo += (performance.now() - t0 - costo) * 0.1; pausa = Math.max(10, costo * 1.5);
  }
  function requestDraw() { drawReq = true; }
  function loop(t) {
    requestAnimationFrame(loop);
    if (document.hidden) return;
    try { passo(t); } finally { lastLoop = t; }
  }
  function passo(t) {
    if (!cal.done) calibra();
    segui(t);
    if (S.ok && $('#sensorGate').classList.contains('on')) updateGate();
    if (st.page === 'panorama') {
      if (st.follow && S.ok) {
        /* la direzione è già stabile (giroscopio + bussola): il panorama la segue di continuo, senza soglie */
        const diff = wrap180(S.view().heading + correction() - st.center);
        if (Math.abs(diff) > 0.04) {
          st.center = wrap360(st.center + diff * (1 - Math.exp(-Math.min(200, t - lastLoop) / 60)));
          drawReq = true;
        }
      }
      if (drawReq && t - lastDraw > pausa) { drawReq = false; lastDraw = t; disegna(drawPano); }
    } else if (st.page === 'camera') {
      if ((S.stamp !== lastStamp || drawReq) && t - lastDraw > pausa) {
        lastStamp = S.stamp; drawReq = false; lastDraw = t; disegna(drawCam);
      }
      if (t - img.t > 200) { img.t = t; misuraImmagine(t); }
      const m = $('#camMsg');
      const ready = st.res && st.res.elev === 0;
      if (st.camStream && !ready && m.textContent !== G.t('cam.loading')) m.textContent = G.t('cam.loading');
      else if (st.camStream && ready && m.textContent === G.t('cam.loading')) m.textContent = '';
    }
  }
  window.addEventListener('resize', requestDraw);
  if (screen.orientation) screen.orientation.addEventListener('change', requestDraw);
  /* ---------- Rotazione ----------
     L'app segue come si tiene il telefono (gravità). Se lo schermo non gira da solo (rotazione automatica spenta, oppure app
     installata quando il manifest la teneva in verticale) si chiede al sistema di girarlo; se non lo permette, nella
     Fotocamera si girano nomi, profilo, scritte e foto (st.giro). */
  const VERSO = { 0: 'portrait-primary', 90: 'landscape-primary', 270: 'landscape-secondary' };
  const rot = { a: 0, t: 0, chiesto: null, no: !(screen.orientation && screen.orientation.lock) };
  const chiedi = o => { try { return screen.orientation.lock(o); } catch (e) { return Promise.reject(e); } };
  if (!rot.no && matchMedia('(display-mode: standalone)').matches) chiedi('any').catch(() => { });
  function setGiro(g) {
    if (g === st.giro) return;
    st.giro = g; endAlign();
    const c = $('#page-camera').classList; c.toggle('g90', g === 90); c.toggle('g270', g === 270);
    requestDraw();
  }
  function segui(t) {
    if (!S.ok) return;
    const sch = S.screenAngle(), tipo = screen.orientation && screen.orientation.type;
    if (tipo && /^portrait/.test(tipo) !== (sch % 180 === 0)) return;           /* tablet e PC: lo schermo nasce orizzontale */
    /* quasi in piano non si capisce: resta com'era. Si cambia quando il telefono è entro 35° dalla nuova posizione */
    if (Math.abs(S.Z[2]) < 0.85) {
      const g = wrap360(Math.atan2(S.X[2], S.Y[2]) / DEG), n = [0, 90, 270].find(x => Math.abs(wrap180(g - x)) < 35);
      if (n !== undefined && n !== rot.a) { rot.a = n; rot.t = t; rot.chiesto = null; }
    }
    if (t - rot.t < 400) return;
    if (rot.a === sch) { setGiro(0); return; }
    if (sch === 180) return;
    if (!rot.no && rot.chiesto === null) {
      const a = rot.a; rot.chiesto = t;
      chiedi(VERSO[a]).catch(() => { rot.no = true; });
    }
    if (rot.no || t - rot.chiesto > 1200) setGiro(wrap360(rot.a - sch));
  }

  /* =================================================================
     SETUP
     ================================================================= */
  function segSet(id, v) { document.querySelectorAll('#' + id + ' button').forEach(b => { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  async function refreshSetup() {
    segSet('segLang', set.lang);
    segSet('segCache', set.cacheMB);
    segSet('segQty', set.qty);
    segSet('segLato', set.lato);
    const cp = curPos();
    const p = cp || { lat: 45.7, lon: 10.8 };
    $('#noteArea').textContent = G.t('setup.area', { mb: G.num(D.estimateMB(p.lat, p.lon), 0) });
    const dec = declination(p);
    $('#noteDecl').textContent = G.t('setup.decl', { v: (dec >= 0 ? '+' : '') + G.num(dec, 1) });
    $('#btnRecal').disabled = !S.ok;
    $('#rngOffset').value = set.offset;
    $('#valOffset').textContent = signed(set.offset) + '°';
    $('#rngIncl').value = set.incl;
    $('#valIncl').textContent = signed(set.incl) + '°';
    renderFov();
    $('#notePeaksDate').textContent = st.peaksTs ? fmtDate(st.peaksTs) : '';
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    $('#boxInstall').hidden = !!standalone || st.installed;
    $('#btnInstall').hidden = !st.installEvt;
    $('#noteInstall').textContent = st.installEvt ? '' : G.t(ios ? 'setup.install.ios' : 'setup.install.other');
    const used = await D.cacheUsage();
    $('#noteCache').textContent = G.t('setup.cache.used', { mb: G.num(used.free / 1048576, 1), max: set.cacheMB }) +
      ' · ' + G.t('setup.cache.fav', { mb: G.num(used.fav / 1048576, 1) });
  }
  document.querySelectorAll('#segLang button').forEach(b => b.addEventListener('click', () => {
    set.lang = b.dataset.v; G.lang = set.lang; save(); G.applyI18n(); setFollow(st.follow); renderZoom(); renderElev();
    if (st.res) setStatus(G.t('st.ready', { n: st.res.visible.length })); else renderStatus();
    refreshSetup(); requestDraw();
  }));
  /* i controlli del Panorama partono sotto la scritta in alto, su quante righe è */
  new ResizeObserver(() => {
    const s = $('#statusPano');
    if (s.offsetHeight) $('.panowrap').style.setProperty('--ctl-top', s.offsetTop + s.offsetHeight + 8 + 'px');
    fitFind();
  }).observe($('#statusPano'));
  /* lato dei controlli del Panorama e della Fotocamera */
  function renderLato() { ['.panowrap', '#page-camera'].forEach(q => $(q).classList.toggle('a-sx', set.lato === 'sx')); }
  /* campo visivo: lo stesso valore nel cursore della Fotocamera e in quello del Setup */
  function renderFov() {
    ['#rngFov', '#camFov'].forEach(q => { $(q).value = set.fov; });
    ['#valFov', '#camFovVal'].forEach(q => { $(q).textContent = set.fov + '°'; });
  }
  function setFov(v) { set.fov = v; save(); renderFov(); requestDraw(); }
  document.querySelectorAll('#segLato button').forEach(b => b.addEventListener('click', () => { set.lato = b.dataset.v; save(); renderLato(); refreshSetup(); }));
  document.querySelectorAll('#segQty button').forEach(b => b.addEventListener('click', () => {
    const v = parseFloat(b.dataset.v);
    if (v === set.qty) return;
    set.qty = v; save(); refreshSetup();
    if (st.base && st.peaksRaw) { closeCard(); refreshPeaks(); }
  }));
  document.querySelectorAll('#segCache button').forEach(b => b.addEventListener('click', async () => {
    set.cacheMB = parseInt(b.dataset.v, 10); save();
    try { await D.enforceLimit(set.cacheMB * 1048576, null); } catch (e) { }
    refreshSetup();
  }));
  $('#rngOffset').addEventListener('input', e => { setOffset(parseFloat(e.target.value)); refreshSetup(); });
  $('#btnOffsetReset').addEventListener('click', () => { setOffset(DEF.offset); setIncl(DEF.incl); st.inclA = 0; refreshSetup(); });
  $('#rngIncl').addEventListener('input', e => { setIncl(parseFloat(e.target.value)); refreshSetup(); });
  ['#rngFov', '#camFov'].forEach(q => $(q).addEventListener('input', e => setFov(parseInt(e.target.value, 10))));
  $('#btnFovReset').addEventListener('click', () => setFov(DEF.fov));
  renderFov();
  $('#btnClear').addEventListener('click', async () => {
    try { await D.clearCache(); } catch (e) { }
    await refreshSetup();
    $('#noteCache').textContent += ' · ' + G.t('setup.cache.cleared');
  });

  /* ---------- Tutorial: si chiude con "indietro" o toccando il titolo ---------- */
  let passoTutorial = null;
  App.chiudiTutorial = () => { if (passoTutorial) App.chiudiPasso(passoTutorial); };       /* la chiama anche js/manuale.js */
  $('#btnTutorial').addEventListener('click', () => {
    if (passoTutorial) return;
    const f = document.createElement('iframe');
    f.src = 'manualebaldocchiale.html'; f.title = 'Tutorial';
    $('#tutorial').appendChild(f); $('#tutorial').classList.add('on');
    passoTutorial = App.apriPasso(() => { passoTutorial = null; const t = $('#tutorial'); t.classList.remove('on'); t.textContent = ''; });
  });

  /* ---------- Installazione ---------- */
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); st.installEvt = e; if (st.page === 'setup') refreshSetup(); });
  window.addEventListener('appinstalled', () => { st.installed = true; st.installEvt = null; if (st.page === 'setup') refreshSetup(); });
  $('#btnInstall').addEventListener('click', async () => {
    if (!st.installEvt) return;
    st.installEvt.prompt();
    try { await st.installEvt.userChoice; } catch (e) { }
    st.installEvt = null; refreshSetup();
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { }); });
  }

  /* ---------- Bussola: permesso su iPhone ---------- */
  function updateGate() {
    const show = S.needPerm && !S.ok && (st.page === 'panorama' || st.page === 'camera');
    $('#sensorGate').classList.toggle('on', show);
  }
  $('#btnSensor').addEventListener('click', async () => {
    const ok = await S.requestPermission();
    updateGate();
    if (ok && S.ios) setTimeout(() => { if (!S.iosCalibrated) $('#camMsg').textContent = G.t('sensor.ioscal'); }, 1500);
  });
  /* se dopo qualche secondo non arriva nessuna bussola, il panorama parte in Manuale */
  setTimeout(() => { if (!S.ok && !S.needPerm) { setFollow(false); st.noCompass = true; renderStatus(); } }, 4000);

  /* =================================================================
     PREFERITI: luoghi scaricati in anticipo, anteprima, file .mntbld
     ================================================================= */
  let favBusy = false;
  function favMsg(t, err) { const m = $('#favMsg'); m.textContent = t || ''; m.classList.toggle('err', !!err); }
  async function renderFav() {
    const box = $('#favList');
    box.textContent = '';
    if (!places.length) {
      const e = document.createElement('p'); e.className = 'note'; e.textContent = G.t('fav.empty'); box.appendChild(e);
      return;
    }
    for (const pl of places) {
      const card = document.createElement('div');
      card.className = 'fav' + (st.preview && st.preview.id === pl.id ? ' active' : '');
      const h = document.createElement('h3'); h.textContent = pl.name;
      const c = document.createElement('div'); c.className = 'coords'; c.textContent = pl.lat.toFixed(5) + ', ' + pl.lon.toFixed(5);
      const i = document.createElement('div'); i.className = 'info';
      i.textContent = G.t('fav.info', { mb: G.num((pl.size || 0) / 1048576, 1), d: fmtDate(pl.ts) });
      const acts = document.createElement('div'); acts.className = 'acts';
      const bP = document.createElement('button'); bP.className = 'btn primary'; bP.textContent = G.t('fav.preview');
      bP.addEventListener('click', () => startPreview(pl));
      const bE = document.createElement('button'); bE.className = 'btn'; bE.textContent = G.t('fav.export');
      bE.addEventListener('click', () => exportFav(pl));
      const bD = document.createElement('button'); bD.className = 'btn'; bD.textContent = G.t('fav.delete');
      bD.addEventListener('click', () => askConfirm(G.t('fav.del.q', { n: pl.name }), () => deleteFav(pl)));
      acts.appendChild(bP); acts.appendChild(bE); acts.appendChild(bD);
      card.appendChild(h); card.appendChild(c); card.appendChild(i); card.appendChild(acts);
      box.appendChild(card);
    }
  }
  function startPreview(pl) {
    st.preview = pl; resetData();
    vai('panorama');
    renderStatus(); pipeline();
  }
  function stopPreview() {
    st.preview = null; resetData();
    renderStatus(); requestDraw(); pipeline();
  }
  async function deleteFav(pl) {
    try { await D.unpinPlace(pl.id); } catch (e) { }
    places = places.filter(x => x.id !== pl.id); savePlaces();
    if (st.preview && st.preview.id === pl.id) stopPreview();
    try { await D.enforceLimit(set.cacheMB * 1048576, null); } catch (e) { }
    renderFav();
  }
  function safeName(n) { return (n || 'luogo').replace(/[^A-Za-z0-9À-ÿ _.-]/g, '').trim().replace(/\s+/g, '-') || 'luogo'; }
  async function exportFav(pl) {
    try {
      const blob = await D.exportPlace(pl);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = safeName(pl.name) + '.mntbld';
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    } catch (e) { favMsg(G.t('fav.dl.err'), true); }
  }
  $('#btnFavImport').addEventListener('click', () => $('#fileBld').click());
  $('#fileBld').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const pl = await D.importBld(f, 'pl' + Date.now());
      pl.size = await D.placeSize(pl.id);
      places.push(pl); savePlaces();
      favMsg(G.t('fav.import.ok', { n: pl.name }));
    } catch (err) { favMsg(G.t('fav.import.err'), true); }
    renderFav();
  });

  /* ---------- Nuovo luogo: mappa (Leaflet) o coordinate ---------- */
  let map = null, marker = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    return new Promise((res, rej) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
      const js = document.createElement('script');
      js.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      js.onload = res; js.onerror = rej;
      document.head.appendChild(js);
    });
  }
  function parseCoord(v) {
    const n = parseFloat(String(v).trim().replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function readCoords() {
    const la = parseCoord($('#inLat').value), lo = parseCoord($('#inLon').value);
    if (la === null || lo === null || Math.abs(la) > 85 || Math.abs(lo) > 180) return null;
    return { lat: la, lon: lo };
  }
  function updateEst() {
    const c = readCoords();
    $('#addEst').textContent = c ? G.t('fav.est', { mb: G.num(D.estimateMB(c.lat, c.lon), 0) }) : '';
    if (c && map) {
      if (!marker) marker = window.L.marker([c.lat, c.lon]).addTo(map); else marker.setLatLng([c.lat, c.lon]);
    }
  }
  /* incollando "45.7, 10.8" nella latitudine si riempiono entrambi i campi */
  function splitPair() {
    const v = $('#inLat').value.trim();
    const m = v.match(/^(-?\d+(?:[.,]\d+)?)\s*(?:;|\s|,\s)\s*(-?\d+(?:[.,]\d+)?)$/) ||
              v.match(/^(-?\d+\.\d+),(-?\d+\.\d+)$/);
    if (m) { $('#inLat').value = m[1]; $('#inLon').value = m[2]; }
  }
  $('#inLat').addEventListener('input', e => { if (e.inputType === 'insertFromPaste') splitPair(); updateEst(); });
  $('#inLat').addEventListener('change', () => { splitPair(); updateEst(); });
  $('#inLon').addEventListener('input', updateEst);
  let passoAdd = null;
  function chiusoAdd() {
    passoAdd = null;
    if (favBusy) setTimeout(() => { passoAdd = App.apriPasso(chiusoAdd); }, 0);      /* durante il download resta aperto */
    else $('#addPlace').classList.remove('on');
  }
  function closeAdd() { if (!favBusy && passoAdd) App.chiudiPasso(passoAdd); }
  async function openAdd() {
    $('#inName').value = ''; $('#addMsg').textContent = '';
    const p = S.pos;
    $('#inLat').value = p ? p.lat.toFixed(5) : '';
    $('#inLon').value = p ? p.lon.toFixed(5) : '';
    $('#addPlace').classList.add('on');
    passoAdd = App.apriPasso(chiusoAdd);
    updateEst();
    try {
      await loadLeaflet();
      const L = window.L;
      const c = readCoords() || { lat: 45.7, lon: 10.8 };
      if (!map) {
        map = L.map('map', { zoomControl: true, attributionControl: true }).setView([c.lat, c.lon], 11);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 17, attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);
        map.on('click', e => {
          $('#inLat').value = e.latlng.lat.toFixed(5);
          $('#inLon').value = (((e.latlng.lng + 540) % 360) - 180).toFixed(5);
          updateEst();
        });
      } else map.setView([c.lat, c.lon], map.getZoom());
      setTimeout(() => map.invalidateSize(), 50);
      updateEst();
    } catch (e) {
      $('#addHint').textContent = G.t('fav.nomap');
    }
  }
  $('#btnFavAdd').addEventListener('click', openAdd);
  $('#btnAddClose').addEventListener('click', closeAdd);
  $('#btnAddCancel').addEventListener('click', closeAdd);
  $('#btnAddGo').addEventListener('click', async () => {
    if (favBusy) return;
    const c = readCoords();
    const name = $('#inName').value.trim();
    if (!name) { $('#addMsg').textContent = G.t('fav.noname'); return; }
    if (!c) { $('#addMsg').textContent = G.t('fav.badcoord'); return; }
    $('#addMsg').textContent = '';
    const pl = { id: 'pl' + Date.now(), name, lat: c.lat, lon: c.lon, r: D.FETCH_R, ts: Date.now(), size: 0 };
    favBusy = true;
    $('#btnAddGo').disabled = true;
    try {
      $('#addEst').textContent = G.t('fav.dl.peaks', { n: name }); setProgress(0.02);
      pl.size = await D.downloadPlace(pl, (phase, a, b) => {
        if (phase === 'peaks') { $('#addEst').textContent = G.t('fav.dl.peaks2', { n: name, a, b }); setProgress(0.3 * a / b); }
        else { $('#addEst').textContent = G.t('fav.dl', { n: name, a, b }); setProgress(0.3 + 0.7 * a / b); }
      });
      places.push(pl); savePlaces();
      favBusy = false; $('#btnAddGo').disabled = false; setProgress(null);
      closeAdd();
      favMsg(G.t('fav.dl.ok', { n: name }));
      renderFav();
    } catch (e) {
      try { await D.unpinPlace(pl.id); } catch (e2) { }
      favBusy = false; $('#btnAddGo').disabled = false; setProgress(null);
      $('#addMsg').textContent = G.t('fav.dl.err');
      updateEst();
    }
  });

  /* =================================================================
     AVVIO
     ================================================================= */
  G.applyI18n();
  setFollow(true); renderZoom(); renderReal(); renderElev(); renderLato();
  accendi(); showPage(st.tab);
  setStatus(G.t('st.waitgps'));
  S.init(); updateGate();
  S.startGPS();
  requestAnimationFrame(loop);
})(window.BALDOCCHIALE);
