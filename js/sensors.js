/* =====================================================================
   il baldOcchiale — sensors.js
   Orientamento del telefono (bussola + inclinazione) e posizione GPS.
   L'orientamento si calcola qui, unendo i sensori:
   - giroscopio: ogni rotazione, subito e senza scatti;
   - orientamento relativo del sistema (giroscopio e accelerometro già
     uniti e compensati dal telefono, senza bussola): toglie la deriva del
     giroscopio;
   - accelerometro (livella): la verticale, quindi l'orizzonte;
   - bussola: SOLO la direzione, come media di tutte le letture. La sua
     inclinazione non si usa, perché con disturbi magnetici può inclinare
     tutto l'orizzonte;
   - immagine della fotocamera (js/immagine.js): deriva residua e confronto
     col profilo delle montagne.
   Regola: a telefono fermo la direzione non cambia. La correzione della
   bussola si applica solo mentre il telefono gira, in proporzione.
   Se manca il giroscopio o l'accelerometro si usa quello che c'è.
   Gli assi del telefono sono espressi nel sistema Est-Nord-Alto
   riferito al nord MAGNETICO; la correzione verso il nord vero
   (declinazione + correzione manuale) la applica baldocchiale.js.
   ===================================================================== */
'use strict';
window.BALDOCCHIALE = window.BALDOCCHIALE || {};

(function (G) {
  const DEG = Math.PI / 180;
  const S = {
    ok: false,            /* arrivano dati di orientamento con riferimento al nord */
    needPerm: false,      /* iPhone: serve il tocco su "Attiva bussola" */
    ios: false,
    iosCalibrated: false,
    X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1],   /* assi del telefono (smussati) */
    stamp: 0,
    pos: null,            /* {lat, lon, acc, alt, ts} */
    posError: null,
    onPos: null,
    velZ: 0,              /* velocità di rotazione attorno alla verticale, gradi al secondo */
    vel: 0,               /* velocità di rotazione netta (senza il tremolio della mano), gradi al secondo */
    scarto: null          /* direzione della bussola meno quella del solo giroscopio, gradi: se la bussola è calibrata resta costante */
  };
  let iosOffset = null;   /* differenza tra alpha di iOS e il nord */
  let raw = null;

  function matrix(a, b, g) {
    const cA = Math.cos(a * DEG), sA = Math.sin(a * DEG);
    const cB = Math.cos(b * DEG), sB = Math.sin(b * DEG);
    const cG = Math.cos(g * DEG), sG = Math.sin(g * DEG);
    return {
      X: [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG],
      Y: [-cB * sA, cA * cB, sB],
      Z: [cG * sA * sB + cA * sG, sA * sG - cA * cG * sB, cB * cG]
    };
  }
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function headingOf(v) { return (Math.atan2(v[0], v[1]) / DEG + 360) % 360; }

  /* se i dati si fermano subito dopo una rotazione, si ripete l'ultimo finche' la direzione non ci arriva del tutto */
  let tFine = 0;
  function feed(m, volte) {
    volte = volte || 0; clearTimeout(tFine);
    if (volte < 12) tFine = setTimeout(() => feed(m, volte + 1), 40);
    /* smussamento a tempo (0,06 s): con dati fitti toglie il tremolio, con dati radi si va subito al valore nuovo.
       Con una percentuale fissa, se i dati si fermavano la bussola restava a metà strada */
    const now = performance.now(), k = S.ok ? 1 - Math.exp(-(now - S.stamp) / 60) : 1;
    const mix = (o, n) => [o[0] + (n[0] - o[0]) * k, o[1] + (n[1] - o[1]) * k, o[2] + (n[2] - o[2]) * k];
    let Zs = norm(mix(S.Z, m.Z));
    let Ys = mix(S.Y, m.Y);
    let Xs = norm(cross(Ys, Zs));
    Ys = norm(cross(Zs, Xs));
    S.X = Xs; S.Y = Ys; S.Z = Zs;
    S.ok = true;
    S.stamp = now;
  }

  /* ---------- Unione dei sensori ----------
     Costanti di tempo in secondi: più sono alte, più conta il giroscopio e meno il tremolio degli altri due */
  const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const T_LIV = 1, T_BUS = 4, T_AVVIO = 0.15, AVVIO = 1;
  const ASSESTA = 4;                       /* secondi dopo l'avvio in cui la correzione si applica anche da fermi */
  /* stima della correzione di direzione (filtro di Kalman): err = correzione mancante, P = sua varianza (gradi al quadrato) */
  const P_AVVIO = 400, P_DERIVA = 0.002;   /* deriva del riferimento: gradi al quadrato al secondo */
  const R_BUS = 500;                       /* bussola: 10 gradi di errore, che resta simile per circa 5 secondi */
  const GIRO_MIN = 4, GIRO_QUOTA = 0.12;   /* sotto GIRO_MIN gradi al secondo non si corregge; sopra, al massimo 12 gradi ogni 100 ruotati */
  let err = 0, P = P_AVVIO, tCmp = 0, tLontana = 0, libero = 0, bloccata = false;
  let wLP = [0, 0, 0], dRel = null, relRif = null;
  const GRAV = 9.81;
  let tMot = -1e9, tEv = null, avvio = 0, dYaw = null, somma = 0, haGiro = false;      /* dYaw: correzione di direzione ancora da applicare (radianti) */
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /* ruota gli assi del telefono di q radianti attorno a n (asse nel sistema Est-Nord-Alto, lunghezza 1) */
  function ruota(n, q) {
    const c = Math.cos(q), t = Math.sin(q);
    const f = v => { const x = cross(n, v), k = dot(n, v) * (1 - c); return [v[0] * c + x[0] * t + n[0] * k, v[1] * c + x[1] * t + n[1] * k, v[2] * c + x[2] * t + n[2] * k]; };
    const Z = norm(f(S.Z)), X = norm(cross(f(S.Y), Z));
    S.Z = Z; S.X = X; S.Y = cross(Z, X);
  }
  /* bussola: rotazione attorno alla verticale che porta gli assi attuali su quelli misurati */
  function bussola(m) {
    if (performance.now() - tMot > 500) { dYaw = null; feed(m); return; }      /* niente accelerometro: solo bussola, come dato di riserva */
    if (!S.ok) { S.X = m.X; S.Y = m.Y; S.Z = m.Z; avvio = 0; S.ok = true; }
    const e = (r, c) => m.X[r] * S.X[c] + m.Y[r] * S.Y[c] + m.Z[r] * S.Z[c];
    dYaw = Math.atan2(e(1, 0) - e(0, 1), e(0, 0) + e(1, 1));
    S.scarto = haGiro ? (somma + dYaw) / DEG : null;
    /* ogni lettura entra nella media. Durante le rotazioni veloci no: la bussola arriva in ritardo */
    const now = performance.now(), dt = Math.min(0.2, (now - tCmp) / 1000); tCmp = now;
    if (!haGiro || avvio < AVVIO || Math.abs(S.velZ) > 60) return;
    const inn = gira(dYaw / DEG - err), a = Math.abs(inn);
    /* lettura molto diversa dalla media: disturbo magnetico, conta meno. Se resta così a lungo era sbagliata la media */
    if (a < 20) tLontana = now;
    else if (!bloccata && now - tLontana > 6000) { P = P_AVVIO; tLontana = now; }
    const K = P * dt / (R_BUS + P * dt) * (P > 200 ? 1 : Math.min(1, 6 / (a || 1)));
    err = gira(err + K * inn); P *= 1 - K;
  }
  const gira = a => ((a + 540) % 360 + 360) % 360 - 180;
  /* orientamento relativo del sistema: quanto il giroscopio integrato qui si è scostato da quello compensato dal telefono */
  function relativo(m) {
    if (!S.ok || avvio < AVVIO || S.vel > 20) { dRel = null; return; }
    const e = (r, c) => m.X[r] * S.X[c] + m.Y[r] * S.Y[c] + m.Z[r] * S.Z[c];
    const k = Math.atan2(e(1, 0) - e(0, 1), e(0, 0) + e(1, 1)) + somma;
    if (relRif === null) relRif = k;
    let d = gira((k - relRif) / DEG);
    if (Math.abs(d) > 8) { relRif = k; d = 0; }          /* il riferimento è ripartito da un altro zero */
    dRel = d;
  }
  /* rotazione attorno alla verticale, in gradi (positiva = antioraria vista dall'alto, come alpha) */
  function gradi(q) { ruota([0, 0, 1], q * DEG); }
  /* correzioni di direzione applicate finora, in gradi */
  S.corretta = () => somma / DEG;
  /* dall'immagine: deriva residua. Non è una correzione della bussola, quindi si sposta anche il riferimento relativo */
  S.deriva = function (q) { gradi(q); if (relRif !== null) relRif -= q * DEG; if (dYaw !== null) dYaw -= q * DEG; };
  /* dall'immagine: errore di direzione misurato sul profilo delle montagne, con la sua incertezza (gradi). Si applica anche da fermi */
  S.misura = function (q, sigma) {
    if (bloccata || !haGiro) return false;
    const K = P / (P + sigma * sigma);
    err = gira(err + K * gira(q - err)); P *= 1 - K; libero = performance.now() + 2500;
    return true;
  };
  /* allineamento fatto a mano: la direzione attuale è quella giusta, la bussola non la cambia più fino alla prossima ripartenza */
  S.blocca = function () { err = 0; P = 0.1; bloccata = true; libero = 0; };
  /* bussola appena calibrata: si riparte dalla media delle letture fatte in tutte le posizioni (stesso valore di "scarto") */
  S.riparti = function (scarto) { err = gira(scarto - somma / DEG); P = 25; bloccata = false; libero = performance.now() + 4000; };
  function onMotion(e) {
    const g = e.accelerationIncludingGravity, r = e.rotationRate;
    if (!g || g.x === null || g.x === undefined || !isFinite(g.x + g.y + g.z)) return;
    const now = performance.now(), t = e.timeStamp || now;
    if (now - tMot > 500) { avvio = 0; tEv = null; clearTimeout(tFine); err = 0; P = P_AVVIO; bloccata = false; relRif = dRel = null; }      /* primo dato, o ripresa dopo una pausa */
    tMot = now;
    const dt = tEv === null ? 0 : Math.max(0, Math.min(0.1, (t - tEv) / 1000)); tEv = t;
    if (!S.ok || !dt) return;
    avvio += dt;
    /* 1. giroscopio: alpha, beta e gamma di rotationRate sono le rotazioni attorno a X, Y e Z, in gradi al secondo */
    const giro = !!r && r.alpha !== null && isFinite(r.alpha + r.beta + r.gamma);
    let vel = 0, velZ = 0;
    haGiro = giro;
    if (giro) {
      const w = [0, 1, 2].map(i => (r.alpha * S.X[i] + r.beta * S.Y[i] + r.gamma * S.Z[i]) * DEG);
      vel = Math.hypot(w[0], w[1], w[2]); velZ = w[2] / DEG;
      const kl = 1 - Math.exp(-dt / 0.4); wLP = wLP.map((o, i) => o + (w[i] / DEG - o) * kl);
      S.vel = Math.hypot(wLP[0], wLP[1], wLP[2]);
      if (vel > 1e-6) ruota([w[0] / vel, w[1] / vel, w[2] / vel], vel * dt);
    }
    const veloce = !giro || avvio < AVVIO;                    /* si parte già sui valori misurati */
    /* 2. livella: la gravità misurata deve puntare in alto. Conta meno se il telefono sta accelerando */
    const k = IOS ? -1 : 1, mod = Math.hypot(g.x, g.y, g.z);   /* Safari dà le accelerazioni col segno opposto */
    const peso = veloce ? 1 : Math.max(0, 1 - Math.abs(mod - GRAV) / 1.5);
    if (mod > 1 && peso) {
      const u = [0, 1, 2].map(i => k * (g.x * S.X[i] + g.y * S.Y[i] + g.z * S.Z[i]) / mod);
      const n = [u[1], -u[0], 0], sn = Math.hypot(n[0], n[1]);
      if (sn > 1e-6) ruota([n[0] / sn, n[1] / sn, 0], Math.atan2(sn, u[2]) * (1 - Math.exp(-dt / (veloce ? T_AVVIO : T_LIV))) * peso);
    }
    /* 3. deriva del giroscopio: si toglie col riferimento relativo del sistema */
    if (giro && dRel) {
      const q = Math.max(-dt, Math.min(dt, dRel * (1 - Math.exp(-dt / 2))));      /* al massimo 1 grado al secondo */
      gradi(q); dRel -= q; if (dYaw !== null) dYaw -= q * DEG;      /* err non cambia: la deriva non c'entra con la bussola */
    }
    /* 4. direzione: solo attorno alla verticale */
    if (veloce) {
      if (dYaw !== null) { const q = dYaw * (1 - Math.exp(-dt / (giro ? T_AVVIO : T_BUS))); ruota([0, 0, 1], q); dYaw -= q; somma += q; }
      err = 0;
    } else {
      P = Math.min(P_AVVIO, P + P_DERIVA * dt);
      const aperta = avvio < ASSESTA || now < libero, vz = Math.abs(wLP[2]);
      let q = err * (1 - Math.exp(-dt / 0.7));
      if (!aperta) { const mx = vz > GIRO_MIN ? GIRO_QUOTA * vz * dt : 0; q = Math.max(-mx, Math.min(mx, q)); }
      if (q) { gradi(q); err -= q; somma += q * DEG; if (dYaw !== null) dYaw -= q * DEG; }
    }
    S.velZ = velZ; S.stamp = now;
  }

  function onAbsolute(e) {
    if (e.alpha === null || e.alpha === undefined) return;
    bussola(matrix(e.alpha, e.beta || 0, e.gamma || 0));
  }

  /* iPhone: alpha non è riferito al nord; si usa webkitCompassHeading.
     A telefono in piano la bussola indica il lato alto del telefono:
     da lì si ricava (e si aggiorna) lo scostamento tra alpha e il nord. */
  function onIOS(e) {
    if (e.alpha !== null && e.alpha !== undefined) relativo(matrix(e.alpha, e.beta || 0, e.gamma || 0));      /* alpha di iOS è già relativo, senza bussola */
    if (e.alpha === null || e.webkitCompassHeading === undefined || e.webkitCompassHeading === null) return;
    const b = e.beta || 0, g = e.gamma || 0;
    const m0 = matrix(e.alpha, b, g);
    const flat = Math.abs(b) < 35 && Math.abs(g) < 35;
    let off;
    if (flat) {
      off = headingOf(m0.Y) - e.webkitCompassHeading;
      S.iosCalibrated = true;
    } else {
      const cam = [-m0.Z[0], -m0.Z[1], -m0.Z[2]];
      off = headingOf(cam) - e.webkitCompassHeading;
    }
    if (iosOffset === null || flat || !S.iosCalibrated) {
      if (iosOffset === null) iosOffset = off;
      else {
        let d = ((off - iosOffset + 540) % 360) - 180;
        iosOffset += d * (flat ? 0.1 : 0.05);
      }
    }
    /* ruotare il sistema di -offset equivale a sommare l'offset ad alpha */
    bussola(matrix(e.alpha + iosOffset, b, g));
  }

  function onRelative(e) {
    if (e.webkitCompassHeading !== undefined && e.webkitCompassHeading !== null) { S.ios = true; onIOS(e); return; }
    if (e.absolute && e.alpha !== null) onAbsolute(e);
  }

  let attached = false;
  function attach() {
    if (attached) return;
    attached = true;
    window.addEventListener('devicemotion', onMotion);
    if ('ondeviceorientationabsolute' in window) {
      window.addEventListener('deviceorientationabsolute', onAbsolute);
      window.addEventListener('deviceorientation', e => {
        if (!e.absolute && e.alpha !== null && e.alpha !== undefined) relativo(matrix(e.alpha, e.beta || 0, e.gamma || 0));
      });
    } else {
      window.addEventListener('deviceorientation', onRelative);
    }
  }

  S.init = function () {
    /* si ascolta subito: dove serve il permesso (iPhone) gli eventi
       arrivano solo dopo il tocco su "Attiva bussola" */
    attach();
    S.needPerm = PERM().length > 0;
  };
  /* iPhone: orientamento e movimento hanno ognuno il suo permesso, si chiedono con un tocco solo */
  const PERM = () => [window.DeviceOrientationEvent, window.DeviceMotionEvent].filter(E => E && typeof E.requestPermission === 'function');
  S.requestPermission = async function () {
    try {
      const l = await Promise.all(PERM().map(E => E.requestPermission()));
      if (l.every(x => x === 'granted')) { S.needPerm = false; return true; }
    } catch (e) { }
    return false;
  };

  /* direzione e inclinazione della fotocamera posteriore (-Z). Con il telefono quasi in piano la direzione passa
     gradualmente al lato alto dello schermo, senza salti */
  S.view = function () {
    const cam = [-S.Z[0], -S.Z[1], -S.Z[2]], a = S.screenAngle() * DEG, c = Math.cos(a), t = Math.sin(a);
    const p = Math.max(0, Math.min(1, (Math.abs(cam[2]) - 0.7) / 0.2)), q = p * p * (3 - 2 * p), v = cam[2] > 0 ? -1 : 1;
    const lung = (x, y) => Math.hypot(x, y) || 1;
    const ax = (S.Y[0] * c + S.X[0] * t) * v, ay = (S.Y[1] * c + S.X[1] * t) * v, la = lung(ax, ay), lc = lung(cam[0], cam[1]);
    return { heading: headingOf([cam[0] / lc * (1 - q) + ax / la * q, cam[1] / lc * (1 - q) + ay / la * q]),
      pitch: Math.asin(Math.max(-1, Math.min(1, cam[2]))) / DEG };
  };

  /* rotazione fatta dall'app quando lo schermo non ruota da solo: 0, 90 o 270 (js/baldocchiale.js, "Rotazione") */
  S.giro = 0;
  /* angolo del disegno rispetto al telefono: schermo più rotazione dell'app */
  S.screenAngle = () => (S.schermo() + S.giro) % 360;
  /* angolo di rotazione dello schermo (0, 90, 180, 270) */
  S.schermo = function () {
    let a = 0;
    if (screen.orientation && typeof screen.orientation.angle === 'number') a = screen.orientation.angle;
    else if (typeof window.orientation === 'number') a = window.orientation;
    return ((a % 360) + 360) % 360;
  };

  /* errori: 1 = permesso negato, 2 = posizione non disponibile, 3 = il GPS non risponde in tempo,
     'none' = il browser non ha la geolocalizzazione */
  let watchId = null;
  S.startGPS = function () {
    if (!('geolocation' in navigator)) { S.posError = 'none'; S.onPos && S.onPos(null); return; }
    if (watchId !== null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) { } watchId = null; }
    watchId = navigator.geolocation.watchPosition(p => {
      S.posError = null;
      S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude, vel: p.coords.speed, ts: p.timestamp };
      S.onPos && S.onPos(S.pos);
    }, err => {
      S.posError = err.code;
      S.onPos && S.onPos(null);
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  };

  G.sensors = S;
})(window.BALDOCCHIALE);
