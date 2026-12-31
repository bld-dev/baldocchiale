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
