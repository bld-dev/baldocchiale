/* chiusura.js - comando "indietro" e chiusura dell'app.
   App.t(testo)            traduce le scritte (la sostituisce js/baldocchiale.js)
   App.apriPasso(chiudi)   da chiamare quando si apre qualcosa: "indietro" lo chiude con la funzione "chiudi"
   App.chiudiPasso(passo)  da chiamare quando lo chiude un pulsante o l'app
   App.indietro()          true se c'era ancora qualcosa da chiudere
   Quando non c'è più niente di aperto, "indietro" chiede "Vuoi chiudere il baldOcchiale?". */
(function (w, d) {
  'use strict';
  var A = w.App = { t: function (s) { return s; } };
  var calmo = w.matchMedia('(prefers-reduced-motion: reduce)');
  var android = /Android/i.test(navigator.userAgent) && !!w.CloseWatcher;
  var inUscita = false;                   /* true da quando comincia la dissolvenza in uscita */

  A.durata = function () {
    if (calmo.matches) return 0;
    var v = getComputedStyle(d.body).getPropertyValue('--fade-out').trim();
    return parseFloat(v) * (/ms$/.test(v) ? 1 : 1000) || 0;
  };
  /* sfuma la pagina, poi esegue "poi" */
  function esci(poi) {
    if (inUscita) return;
    inUscita = true;
    var ms = A.durata();
    d.body.classList.add('fade-out');
    setTimeout(poi, ms);
  }

  /* ================= CHIUSURA DELL'APP =================
     Se la pagina prima nella cronologia è una di CONFIG.pagine, indietro ci torna normalmente. Altrimenti si chiede conferma.
     Android: CloseWatcher, che riceve il comando indietro del dispositivo.
     Altri browser: una voce in più nella cronologia, aggiunta al primo tocco (senza tocchi i browser non lo permettono). */
  var RADICE = new URL('./', location.href).href;         /* cartella dell'app */
  var spia = null, guardia = false, avviso = null;

  function pulito(u) { return String(u || '').split(/[?#]/)[0]; }
  function dellApp(u) { return u.indexOf(RADICE) === 0 && CONFIG.pagine.indexOf(u.slice(RADICE.length)) >= 0; }
  /* indirizzo della pagina precedente, saltando le voci di questa stessa pagina */
  function precedente() {
    var n = w.navigation;
    if (!n || !n.entries || !n.currentEntry) return pulito(d.referrer);
    var l = n.entries(), i = n.currentEntry.index, qui = pulito(location.href);
    while (i > 0) { i--; if (pulito(l[i].url) !== qui) return pulito(l[i].url); }
    return '';
  }
  function ultimoIndietro() { return dellApp(pulito(location.href)) && !dellApp(precedente()); }

  function arma() {
    if (spia || (avviso && avviso.open) || !ultimoIndietro()) return;
    if (android) {
      try { spia = new w.CloseWatcher(); spia.onclose = function () { spia = null; chiedi(); }; return; } catch (e) { spia = null; }
    }
    if (history.state && history.state.chiudi) { guardia = true; return; }
    function metti() {
      d.removeEventListener('click', metti, true);
      if (!guardia && !inUscita) { guardia = true; history.pushState({ chiudi: 1 }, ''); }
    }
    if (navigator.userActivation && navigator.userActivation.isActive) metti(); else d.addEventListener('click', metti, true);
  }
  w.addEventListener('popstate', function () { if (guardia && !(history.state && history.state.chiudi)) { guardia = false; chiedi(); } });

  function chiedi() {
    if (inUscita) return;
    if (A.indietro()) { arma(); return; }                    /* c'era ancora qualcosa da chiudere */
    if (!avviso) {
      avviso = d.createElement('dialog'); avviso.className = 'chiudi-app';
      avviso.innerHTML = '<p></p><div><button type="button" value="no"></button><button type="button" value="si"></button></div>';
      d.body.appendChild(avviso);
      avviso.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) avviso.close(b.value); });
      avviso.addEventListener('close', function () { if (avviso.returnValue === 'si') chiudi(); else arma(); });
    }
    /* le scritte si rimettono ogni volta: la lingua può essere cambiata */
    avviso.querySelector('p').innerHTML = A.t('Vuoi chiudere ' + CONFIG.nome + '?').replace(CONFIG.nome, '<b>' + CONFIG.nome + '</b>');
    avviso.querySelector('[value=no]').textContent = A.t('Annulla');
    avviso.querySelector('[value=si]').textContent = A.t('Chiudi');
    avviso.returnValue = '';
    if (!avviso.open) avviso.showModal();
  }
  /* quanti passi indietro nella cronologia bisogna fare per tornare alla pagina da cui si era arrivati; 0 = non c'è */
  function passiIndietro() {
    var n = w.navigation;
    /* browser senza l'elenco della cronologia: la pagina di provenienza è quella prima; non si conta la voce messa da "arma" */
    if (!n || !n.entries || !n.currentEntry) return history.length > (android ? 1 : 2) ? 1 : 0;
    var l = n.entries(), qui = n.currentEntry.index, i = qui;
    while (i > 0 && String(l[i - 1].url || '').indexOf(RADICE) === 0) i--;        /* i = prima voce dell'app */
    /* l'elenco ha solo le pagine di questo sito: se ce ne sono altre, history.length è più grande */
    return i > 0 || history.length > l.length ? qui - i + 1 : 0;
  }
  function chiudi() {
    var passi = passiIndietro();
    if (!passi) { chiudiApp(); return; }
    esci(function () {
      /* se dopo un po' si è ancora qui, dietro non c'era niente */
      var riserva = setTimeout(function () { inUscita = false; d.body.classList.remove('fade-out'); chiudiApp(); }, 5000);
      w.addEventListener('pagehide', function () { clearTimeout(riserva); }, { once: true });
      history.go(-passi);
    });
  }
  /* chiude l'app o la scheda. Il browser non sempre lo permette a uno script: allora la chiude l'indietro successivo */
  function chiudiApp() {
    w.close();
    setTimeout(function () {
      var m = d.createElement('div'); m.className = 'chiudi-ancora'; m.setAttribute('role', 'status');
      m.textContent = A.t('Premi ancora Indietro per uscire');
      d.body.appendChild(m);
      setTimeout(function () { m.remove(); arma(); }, 4000);
    }, 300);
  }

  if (d.readyState === 'complete') arma(); else w.addEventListener('load', arma);
  /* ritorno con "indietro": il browser può riprendere la pagina com'era, quindi la si fa ricomparire */
  w.addEventListener('pageshow', function (e) {
    inUscita = false;
    d.querySelectorAll('.is-tapped').forEach(function (x) { x.classList.remove('is-tapped'); });
    if (!e.persisted) return;
    arma();
    d.body.classList.remove('fade-out');
  });

  /* ================= COSE APERTE (Setup, Tutorial, dettagli, ricerca ...) =================
     Ogni cosa che si apre si mette in cima a "strada" con la sua funzione di chiusura; indietro chiude l'ultima. */
  var AVVIO = Date.now(), strada = [], sospesi = [];
  var daTogliere = 0, inRitorno = false;                                 /* voci da togliere dalla cronologia; true finché non è fatto */
  function spiaPasso(p) {
    /* senza un tocco recente i browser non lo permettono, o uniscono questo passo a quello prima: allora si aspetta il prossimo tocco.
       Se intanto arriva un indietro, lo passa qui lo script della chiusura (App.indietro) */
    if (navigator.userActivation && !navigator.userActivation.isActive) {
      d.addEventListener('click', function () { if (strada.indexOf(p) >= 0) spiaPasso(p); }, { once: true, capture: true });
      return;
    }
    if (!android && inRitorno) { sospesi.push(p); return; }              /* si sta ancora tornando indietro: la voce si aggiunge dopo */
    if (!android && !guardia) arma();                                     /* la voce dell'avviso di chiusura deve stare sotto a questa */
    if (!android) { history.pushState({ chiudi: 1, passo: strada.indexOf(p) + 1, id: AVVIO }, ''); p.voce = true; return; }
    try { p.w = new w.CloseWatcher(); p.w.onclose = function () { p.w = null; togli(p); }; } catch (e) { }
  }
  function spegni(q) { if (q.w) { var x = q.w; q.w = null; x.destroy(); } }
  A.apriPasso = function (chiudi) { var p = { chiudi: chiudi }; strada.push(p); spiaPasso(p); return p; };
  /* chiude p e tutto quello che è stato aperto dopo */
  function togli(p) {
    var i = strada.indexOf(p); if (i < 0) return;
    strada.splice(i).reverse().forEach(function (q) { spegni(q); q.chiudi(); });
  }
  A.indietro = function () {
    var p = strada[strada.length - 1];
    if (!p || p.w || p.voce) return false;
    togli(p); return true;
  };
  /* chiusura chiesta da un pulsante o dall'app: solo p, togliendo anche la sua voce dalla cronologia */
  A.chiudiPasso = function (p) {
    var i = strada.indexOf(p); if (i < 0) return;
    strada.splice(i, 1); spegni(p); p.chiudi();
    if (!p.voce) return;
    daTogliere++;
    if (!inRitorno) { inRitorno = true; setTimeout(torna, 0); }          /* più chiusure insieme: un solo passo indietro */
  };
  function torna() { var n = daTogliere; daTogliere = 0; history.go(-n); }
  if (!android) w.addEventListener('popstate', function (e) {
    if (inRitorno) {
      if (daTogliere) { torna(); return; }
      inRitorno = false;
      sospesi.splice(0).forEach(function (p) { if (strada.indexOf(p) >= 0) spiaPasso(p); });
      return;
    }
    var s = e.state || {}, n = s.passo || 0;
    if (n && s.id !== AVVIO) { history.go(-n); return; }                     /* voci di prima di un ricaricamento: si saltano */
    if (strada.length > n) togli(strada[n]);
  });
})(window, document);
