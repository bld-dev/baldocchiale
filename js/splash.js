/* splash.js - schermata iniziale del baldOcchiale: entra ed esce in dissolvenza e lascia vedere l'app, che intanto è già partita sotto.
   Se la pagina è stata ricaricata lo splash non c'è (lo toglie index.html). */
(function (d) {
  'use strict';
  function caso(a, b) { return a + Math.random() * (b - a); }
  var ENTRA = 1000, ESCE = 1000;                      /* millisecondi */
  var CARICA = 5000 * caso(.8, 1.2);
  var box = d.getElementById('splash'), sp = d.getElementById('sp'), barra = d.getElementById('spCarica'), pieno = d.getElementById('spPieno');
  if (!box) return;
  /* lingua scelta in Setup: predefinito italiano */
  var lang = 'it';
  try { lang = (JSON.parse(localStorage.getItem('baldocchiale.settings') || '{}').lang) || 'it'; } catch (e) { }
  d.getElementById('spVer').textContent = 'v' + CONFIG.versione;
  if (lang === 'en') { d.getElementById('spDa').textContent = 'Brought into focus by'; barra.setAttribute('aria-label', 'Loading'); }

  function andamento() {
    var p0 = caso(10, 30), t0 = CARICA * p0 * caso(.0087, .0107), n = 3 + Math.floor(Math.random() * 3), i;
    var stop = [], passi = [], ferme = [], corse = [], somma = 0, resto = CARICA - t0, fermo = resto * caso(.42, .55), l = [{ t: 0, p: 0 }, { t: t0, p: p0 }];
    stop.push(p0);
    for (i = 1; i < n; i++) stop.push(p0 + (97 - p0) * (i + caso(-.32, .32)) / n);
    for (i = 0; i < n; i++) { ferme.push(caso(.4, 1.6)); somma += ferme[i]; }
    ferme = ferme.map(function (x) { return x / somma * fermo; }); somma = 0;
    for (i = 0; i < n; i++) { passi.push((i + 1 < n ? stop[i + 1] : 100) - stop[i]); corse.push(passi[i] * caso(.6, 1.5)); somma += corse[i]; }
    var t = t0;
    for (i = 0; i < n; i++) {
      t += ferme[i]; l.push({ t: t, p: stop[i] });
      t += corse[i] / somma * (resto - fermo); l.push({ t: t, p: stop[i] + passi[i] });
    }
    l[l.length - 1] = { t: CARICA, p: 100 };
    return l;
  }
  function mostra(p) { pieno.style.width = p + '%'; barra.setAttribute('aria-valuenow', Math.round(p)); }
  function carica(fine) {
    var l = andamento(), i = 0, via = null;
    requestAnimationFrame(function passo(ora) {
      if (via === null) via = ora;
      var t = ora - via;
      if (t >= CARICA) { mostra(100); fine(); return; }
      while (l[i + 1].t <= t) i++;
      mostra(l[i].p + (l[i + 1].p - l[i].p) * (t - l[i].t) / (l[i + 1].t - l[i].t));
      requestAnimationFrame(passo);
    });
  }
  function sfuma(el, da, a, ms, fine) {
    var x = el.animate([{ opacity: da }, { opacity: a }], { duration: ms, easing: 'ease', fill: 'forwards' });
    x.onfinish = fine;
  }
  function fine() { box.classList.add('via'); box.remove(); }
  function lettera() {
    var m = d.querySelector('.sp-titolo svg').getScreenCTM(), a = new DOMPoint(135, 2211.84).matrixTransform(m), b = new DOMPoint(1167, 3715.84).matrixTransform(m);
    return { left: a.x, top: a.y, right: b.x, bottom: b.y };
  }
  var uscito = false;
  function esci() {
    if (uscito) return;
    uscito = true;
    sfuma(box, 1, 0, ESCE, fine);
  }
  box.addEventListener('click', function (e) {
    var r = lettera();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) esci();
  });
  sfuma(sp, 0, 1, ENTRA, function () { if (!uscito) carica(esci); });
})(document);
