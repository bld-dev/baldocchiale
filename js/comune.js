/* comune.js - parti comuni all'app e al Tutorial: scheda aperta da ritrovare dopo una ricarica, animazione al tocco dei pulsanti,
   niente menu del browser con la pressione lunga, numero di versione. Si carica subito dopo js/config.js. */

/* true se la pagina è stata ricaricata: niente splash e si resta sulla scheda che era aperta */
function ricaricata() {
  var n = performance.getEntriesByType('navigation')[0];
  return !!n && n.type === 'reload';
}
function ricordaScheda(n) { try { sessionStorage.setItem(CONFIG.id + '/scheda', n); } catch (e) { } }
/* scheda da mostrare all'apertura: quella che era aperta se la pagina è stata ricaricata, altrimenti la prima */
function schedaIniziale(quante) {
  var n = 0;
  try {
    if (ricaricata()) n = parseInt(sessionStorage.getItem(CONFIG.id + '/scheda'), 10) || 0;
    else sessionStorage.removeItem(CONFIG.id + '/scheda');
  } catch (e) { }
  return n < quante ? n : 0;
}

/* animazione al tocco dei pulsanti (css: .is-tapped) */
document.addEventListener('click', function (e) {
  var t = e.target.closest('a[href], button');
  if (!t || t.disabled) return;
  t.classList.remove('is-tapped'); void t.offsetWidth; t.classList.add('is-tapped');
});
document.addEventListener('contextmenu', function (e) { if (!e.target.closest('input, textarea')) e.preventDefault(); });

/* scrive il numero di versione dove c'è data-versione */
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('[data-versione]').forEach(function (e) { e.textContent = 'v' + CONFIG.versione; });
});

/* Misure dello schermo come classi di <html>, al posto delle media query: valgono anche quando è l'app a ruotarsi.
   giro: 0, 90, 180 o 270 (js/baldocchiale.js, "Rotazione"). oriz / vert = orientamento; b380, b560, b630, b720 = altezza fino a tot pixel */
function misuraSchermo(giro) {
  var h = document.documentElement, W = window.innerWidth, H = window.innerHeight, c = h.classList;
  if (giro === undefined) giro = c.contains('g90') ? 90 : c.contains('g180') ? 180 : c.contains('g270') ? 270 : 0;
  c.toggle('g90', giro === 90); c.toggle('g180', giro === 180); c.toggle('g270', giro === 270);
  h.style.setProperty('--sw', W + 'px'); h.style.setProperty('--sh', H + 'px');
  if (giro % 180) { var x = W; W = H; H = x; }
  c.toggle('oriz', W > H); c.toggle('vert', W <= H);
  [380, 560, 630, 720].forEach(function (a) { c.toggle('b' + a, H <= a); });
}
misuraSchermo();
window.addEventListener('resize', function () { misuraSchermo(); });
