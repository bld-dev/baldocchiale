/* config.js - dati del baldOcchiale, letti dalle pagine e dal service worker (sw.js).

   NUOVA VERSIONE: cambiare numero e data qui e il numero in tutti i "?v=" delle pagine e di sw.js (cerca e sostituisci
   1.01.039 in tutta la cartella, tranne data/). Splash e Setup si aggiornano da soli.
   Il numero è sempre dispari: 1.01.039, 1.01.041 ... */
self.CONFIG = {
  id: 'baldocchiale',        /* nome della copia salvata per l'uso senza rete */
  nome: 'il baldOcchiale',   /* nome negli avvisi */
  versione: '1.01.039',
  data: '31.12.2026',
  pagine: ['', 'index.html'] /* pagine in cui l'ultimo "indietro" chiede "Vuoi chiudere il baldOcchiale?" ('' = indirizzo della cartella) */
};
