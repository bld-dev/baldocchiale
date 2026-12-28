/* =====================================================================
   il baldOcchiale — sensors.js
   Orientamento del telefono (bussola + inclinazione) e posizione GPS.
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
    onPos: null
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

  function onAbsolute(e) {
    if (e.alpha === null || e.alpha === undefined) return;
    feed(matrix(e.alpha, e.beta || 0, e.gamma || 0));
  }

  /* iPhone: alpha non è riferito al nord; si usa webkitCompassHeading.
     A telefono in piano la bussola indica il lato alto del telefono:
     da lì si ricava (e si aggiorna) lo scostamento tra alpha e il nord. */
  function onIOS(e) {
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
    feed(matrix(e.alpha + iosOffset, b, g));
  }

  function onRelative(e) {
    if (e.webkitCompassHeading !== undefined && e.webkitCompassHeading !== null) { S.ios = true; onIOS(e); return; }
    if (e.absolute && e.alpha !== null) onAbsolute(e);
  }

  let attached = false;
  function attach() {
    if (attached) return;
    attached = true;
    if ('ondeviceorientationabsolute' in window) {
      window.addEventListener('deviceorientationabsolute', onAbsolute);
    } else {
      window.addEventListener('deviceorientation', onRelative);
    }
  }

  S.init = function () {
    /* si ascolta subito: dove serve il permesso (iPhone) gli eventi
       arrivano solo dopo il tocco su "Attiva bussola" */
    attach();
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      S.needPerm = true;
    }
  };
  S.requestPermission = async function () {
    try {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r === 'granted') { S.needPerm = false; return true; }
    } catch (e) { }
    return false;
  };

  /* direzione e inclinazione: fotocamera posteriore (-Z) o lato alto (Y) se in piano */
  /* in piano / in verticale con isteresi: niente scatti avanti e indietro vicino al limite */
  let flatState = false;
  S.view = function () {
    const cam = [-S.Z[0], -S.Z[1], -S.Z[2]];
    const az = Math.abs(cam[2]);
    if (!flatState && az > 0.9) flatState = true;
    else if (flatState && az < 0.75) flatState = false;
    const flat = flatState;
    const v = flat ? S.Y : cam;
    return { heading: headingOf(v), pitch: Math.asin(Math.max(-1, Math.min(1, cam[2]))) / DEG, flat };
  };

  /* angolo di rotazione dello schermo (0, 90, 180, 270) */
  S.screenAngle = function () {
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
      S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude, ts: p.timestamp };
      S.onPos && S.onPos(S.pos);
    }, err => {
      S.posError = err.code;
      S.onPos && S.onPos(null);
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  };

  G.sensors = S;
})(window.BALDOCCHIALE);
