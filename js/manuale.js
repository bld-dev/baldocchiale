/* manuale.js - disegna il Tutorial con i testi di js/manualebaldocchiale.js, nella lingua scelta in Setup. Per cambiare i testi si modifica quel file, non questo. */
(function (d) {
    'use strict';
    var M = window.MANUALE, L = (function () { try { return JSON.parse(localStorage.getItem('baldocchiale.settings') || '{}').lang === 'en' ? 'en' : 'it'; } catch (e) { return 'it'; } })(), N = L === 'en' ? 1 : 0, out = d.getElementById('manuale');
    function t(c) { return c[N] || c[0]; }                       /* manca l'inglese: resta l'italiano */
    function riga(r) {
        if (r.sotto) return '<h3>' + t(r.sotto) + '</h3>';
        if (r.passi) return '<div class="passi"><b>' + t(r.passi) + '</b><ol>' + r.lista.map(function (x, i) { return '<li><i>' + (i + 1) + '</i><span>' + t(x) + '</span></li>'; }).join('') + '</ol></div>';
        if (r.vai) return '<a class="btn" href="' + r.vai + '">' + t(r.testo) + '</a>';
        if (r.nome) return '<div class="comando">' + (r.icona ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + r.icona + '</svg>' : '') + '<div><b class="n">' + t(r.nome) + '</b><p>' + t(r.testo) + '</p></div></div>';
        return '<p class="testo">' + t(r.testo) + '</p>';
    }
    var p = M.presentazione;
    out.innerHTML = '<div class="box"><h1>' + t(p.titolo) + '</h1>' + p.testo.map(function (x) { return '<p class="testo">' + t(x) + '</p>'; }).join('') + '<ul class="punti">' + p.punti.map(function (x) { return '<li>' + t(x) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="box"><h2 class="section-title">Tutorial</h2><nav class="indice">' + M.sezioni.map(function (s, i) { return '<button type="button" class="btn" data-n="' + i + '">' + t(s.titolo) + '</button>'; }).join('') + '</nav></div>' +
        M.sezioni.map(function (s, i) { return '<section class="box"><h2 class="section-title" id="s' + i + '">' + t(s.titolo) + '</h2>' + s.righe.map(riga).join('') + '</section>'; }).join('') +
        '<p class="man-v">' + t(['Tutorial del ', 'Tutorial for il ']) + M.tool.replace(/^il /, '') + ' v' + M.versione + '</p>';
    d.documentElement.lang = L;
    /* indice: scorre alla sezione senza aggiungere voci alla cronologia, cosi' "indietro" esce subito dal manuale */
    out.querySelectorAll('.indice .btn').forEach(function (b) { b.addEventListener('click', function () {
        d.getElementById('s' + b.dataset.n).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }); });
    /* aperto dal Setup dell'app (riquadro a tutto schermo): il titolo lo chiude e l'app resta com'era */
    if (window.parent !== window) {
        var chiudi = function () { window.parent.App.chiudiTutorial(); };
        d.querySelector('.testata').addEventListener('click', function (e) { if (e.target.closest('a')) { e.preventDefault(); chiudi(); } });
        /* Android: dopo un tocco qui dentro il comando indietro arriva a questa pagina, non all'app che la contiene */
        if (/Android/i.test(navigator.userAgent) && window.CloseWatcher) try { new CloseWatcher().onclose = chiudi; } catch (e) { }
    }
})(document);
