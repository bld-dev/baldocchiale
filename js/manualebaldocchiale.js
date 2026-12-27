/* manualebaldocchiale.js - TESTI del manuale del baldOcchiale (presentazione e istruzioni). La pagina manualebaldocchiale.html li mostra e basta:
   per aggiornare il manuale si modifica solo questo file.

   COME SI AGGIORNA
   - Ogni testo e' una coppia: [`italiano`, `inglese`]. La lingua e' quella scelta nel Setup.
   - Quando cambia una funzione: si cerca la sua voce nella sezione e si riscrive la coppia.
   - Funzione nuova: si aggiunge una riga { nome, testo } nella sezione giusta. Funzione tolta: si cancella la sua riga.
   - Sezione nuova: si copia un blocco { titolo, righe } intero. L'indice in cima alla pagina si aggiorna da solo.
   - Alla fine si cambia il numero di versione dell'app, come scritto in js/config.js.

   TIPI DI RIGA
     { testo: [it, en] }                          paragrafo
     { sotto: [it, en] }                          titoletto
     { nome: [it, en], testo: [it, en] }          comando con la sua spiegazione; "icona" (facoltativa) = disegno del pulsante
     { passi: [it, en], lista: [[it, en], ...] }  istruzioni numerate
     { vai: 'pagina.html', testo: [it, en] }      pulsante verso un'altra pagina dell'app
   Nei testi si puo' usare <b>...</b> per i nomi dei pulsanti. */
window.MANUALE = {
    tool: 'il baldOcchiale',
    versione: '1.01.031',

    presentazione: {
        titolo: [`Che montagna è quella?`, `Which mountain is that?`],
        testo: [
            [`<b>il baldOcchiale</b> mostra i nomi delle montagne attorno a te. Usa la posizione e la bussola del dispositivo, calcola il profilo del terreno fino a 250 km.`,
             `<b>il baldOcchiale</b> shows the names of the mountains around you. It uses the device's position and compass and works out the shape of the terrain up to 250 km away.`]
        ],
        punti: [
            [`<b>Panorama</b> Le montagne disegnate a tutto schermo, a 360 gradi.`, `<b>Panorama</b> The mountains drawn full screen, all the way around.`],
            [`<b>Fotocamera</b> I nomi sopra quello che inquadri, da salvare in una foto.`, `<b>Camera</b> The names over what you are pointing at, to save in a photo.`],
            [`<b>Dettagli</b> Altitudine, distanza, direzione, foto e collegamenti di ogni vetta.`, `<b>Details</b> Elevation, distance, direction, photo and links for every peak.`],
            [`<b>Preferiti</b> Scarichi un luogo a casa e lo usi in montagna senza connessione.`, `<b>Favourites</b> Download a place at home and use it in the mountains without a connection.`]
        ]
    },

    sezioni: [
        {
            titolo: [`Per iniziare`, `Getting started`],
            righe: [
                { passi: [`La prima volta`, `The first time`], lista: [
                    [`Attiva la localizzazione del dispositivo e apri <b>il baldOcchiale</b>.`, `Turn on the device's location and open <b>il baldOcchiale</b>.`],
                    [`Permetti l'uso della posizione. Su iPhone tocca anche <b>Attiva bussola</b>.`, `Allow access to your position. On iPhone also tap <b>Enable compass</b>.`],
                    [`Aspetta che finiscano i calcoli: in alto leggi a che punto sono. La prima volta in una zona si scaricano terreno e vette, quindi serve la connessione.`, `Wait for the calculations to finish: the progress is shown at the top. The first time in an area it downloads terrain and peaks, so you need a connection.`],
                    [`Gira su te stesso: il panorama ti segue.`, `Turn around: the panorama follows you.`]
                ] },
                { nome: [`Le schede`, `The tabs`], testo: [`Panorama, Fotocamera e Preferiti si aprono dalla barra, in basso in verticale e a sinistra in orizzontale. Il Setup si apre dalla rotella delle impostazioni; toccandola di nuovo si chiude.`, `Panorama, Camera and Favourites open from the bar, at the bottom in portrait and on the left in landscape. Setup opens from the settings gear; tap it again to close.`] },
                { nome: [`Indietro`, `Back`], testo: [`Chiude i dettagli aperti o porta alla scheda di prima. All'ultimo passo chiede conferma prima di chiudere.`, `Closes any open details or takes you to the previous tab. At the last step it asks before closing.`] },
                { nome: [`Quando ti sposti`, `When you move`], testo: [`Oltre i 300 metri il panorama si ricalcola da solo per la nuova posizione.`, `Beyond 300 metres the panorama is recalculated by itself for the new position.`] },
                { nome: [`Quanto è preciso`, `How accurate it is`], testo: [`Le vette visibili sono calcolate dalla forma del terreno. Nuvole, foschia, alberi e case non sono considerati: una montagna con il nome può essere nascosta. Non usarlo come unico strumento per orientarti in montagna.`, `Visible peaks are worked out from the shape of the terrain. Clouds, haze, trees and houses are not considered: a named mountain may be hidden. Do not use it as your only means of finding your way in the mountains.`] }
            ]
        },
        {
            titolo: [`Panorama`, `Panorama`],
            righe: [
                { nome: [`I colori`, `The colors`], testo: [`Il terreno vicino è blu scuro e schiarisce con la distanza. La montagna più lontana nell'inquadratura è bianca.`, `Nearby terrain is dark blue and gets lighter with distance. The farthest mountain in view is white.`] },
                { nome: [`I nomi`, `The names`], testo: [`In diagonale, in alto, ci sono le vette sulla linea del cielo o appena sotto. Le altre hanno un riquadro vicino alla cima, con altitudine e distanza. Quando manca lo spazio resta solo il punto azzurro, che si può toccare.`, `Diagonal names at the top are peaks on the skyline or just below it. The others have a box near the summit, with elevation and distance. When there is no room only the light blue dot remains, and you can tap it.`] },
                { nome: [`La striscia in basso`, `The strip at the bottom`], testo: [`È la bussola, in gradi. Nel riquadro bianco c'è la direzione al centro dello schermo.`, `This is the compass, in degrees. The white box shows the direction at the center of the screen.`] },
                { icona: `<circle cx="12" cy="12" r="9"/><path class="pieno-i" d="M12 5l2.6 7H9.4z"/><path d="M12 19l-2.6-7h5.2z"/>`, nome: [`Bussola e Manuale`, `Compass and Manual`], testo: [`In <b>Bussola</b> il panorama segue il dispositivo. Toccando il pulsante passi a <b>Manuale</b> e lo giri col dito. Si cambia solo da qui. Se il dispositivo non ha la bussola si parte in Manuale.`, `In <b>Compass</b> the panorama follows the device. Tap the button to switch to <b>Manual</b> and turn it with your finger. This is the only way to change it. If the device has no compass it starts in Manual.`] },
                { nome: [`Un dito`, `One finger`], testo: [`In verticale alza o abbassa la vista, sempre. In orizzontale gira il panorama, solo in Manuale.`, `Up and down moves the view, always. Left and right turns the panorama, only in Manual.`] },
                { nome: [`Zoom`, `Zoom`], testo: [`Con due dita o con + e −, da 0,5 a 12 volte. Sotto 1× vedi un panorama più largo e i pulsanti vanno a passi di 0,1. Tornando a 1× la vista si ricentra.`, `With two fingers or with + and −, from 0.5 to 12 times. Below 1× you see a wider panorama and the buttons go in steps of 0.1. Going back to 1× re-centers the view.`] },
                { icona: `<path d="M6 11l6-6 6 6M6 14l6 6 6-6"/>`, nome: [`Elevazione`, `Elevation`], testo: [`Mostra come sarebbe la vista da più in alto: 50, 100, 200, 500, 1000 o 2000 metri sopra il terreno. Alzandoti compaiono le montagne che ora sono coperte. In basso leggi anche l'altitudine raggiunta.`, `Shows what the view would be like from higher up: 50, 100, 200, 500, 1000 or 2000 metres above the ground. As you rise, mountains that are now hidden appear. The altitude reached is shown at the bottom.`] },
                { nome: [`La riga in alto`, `The line at the top`], testo: [`Dice quante vette sono visibili, i lavori in corso, la precisione del GPS e la tua altitudine.`, `Shows how many peaks are visible, work in progress, GPS accuracy and your altitude.`] }
            ]
        },
        {
            titolo: [`Dettagli di una vetta`, `Peak details`],
            righe: [
                { testo: [`Tocca un nome o un punto, nel Panorama o nella Fotocamera. In basso compare il riassunto: trascinalo in su, o toccalo, per vedere tutto. Trascinalo in giù per chiuderlo.`, `Tap a name or a dot, in the Panorama or the Camera. A summary appears at the bottom: drag it up, or tap it, to see everything. Drag it down to close it.`] },
                { nome: [`Le due altitudini`, `The two elevations`], testo: [`La prima è quella scritta in OpenStreetMap, di solito la più precisa. La seconda è letta dal modello del terreno, che sulle cime strette può essere più bassa.`, `The first is the one recorded in OpenStreetMap, usually the more precise. The second is read from the terrain model, which can be lower on narrow summits.`] },
                { nome: [`Azimut`, `Azimuth`], testo: [`La direzione della vetta in gradi: 0 è nord, 90 est, 180 sud, 270 ovest.`, `The direction of the peak in degrees: 0 is north, 90 east, 180 south, 270 west.`] },
                { nome: [`Angolo di elevazione`, `Elevation angle`], testo: [`Quanto devi alzare lo sguardo rispetto all'orizzonte. Con il segno meno la vetta è sotto l'orizzonte.`, `How far you need to look up from the horizon. With a minus sign the peak is below the horizon.`] },
                { nome: [`Dislivello da te`, `Height above you`], testo: [`Quanto la vetta è più alta o più bassa del punto da cui guardi. Se hai alzato l'elevazione, conta da lì.`, `How much higher or lower the peak is than the point you are looking from. If you raised the elevation, it counts from there.`] },
                { nome: [`Prominenza`, `Prominence`], testo: [`Di quanto la vetta spicca su ciò che la circonda. C'è solo se è scritta in OpenStreetMap.`, `How much the peak stands out from its surroundings. Shown only if it is recorded in OpenStreetMap.`] },
                { nome: [`Foto e collegamenti`, `Photo and links`], testo: [`La foto arriva da Wikimedia Commons, quando esiste e c'è connessione. I collegamenti portano a OpenStreetMap, Wikipedia, Wikidata e Maps.`, `The photo comes from Wikimedia Commons, when there is one and you are connected. The links open OpenStreetMap, Wikipedia, Wikidata and Maps.`] }
            ]
        },
        {
            titolo: [`Fotocamera`, `Camera`],
            righe: [
                { testo: [`Tieni il dispositivo davanti a te e inquadra le montagne: sopra l'immagine compaiono il profilo azzurro, i punti e i nomi. In alto leggi la direzione e l'inclinazione. Qui l'elevazione è sempre quella vera, da terra.`, `Hold the device in front of you and point it at the mountains: the light blue outline, the dots and the names appear over the picture. Direction and tilt are shown at the top. Here the elevation is always the real one, from the ground.`] },
                { passi: [`Se i nomi non combaciano`, `If the names are off`], lista: [
                    [`Allontanati da auto, ringhiere e altri metalli, poi muovi il dispositivo disegnando un 8: tara la bussola. Su iPhone tienilo anche un attimo in piano.`, `Move away from cars, railings and other metal, then move the device in a figure 8: this calibrates the compass. On iPhone also hold it flat for a moment.`],
                    [`Se sono tutti spostati di lato, usa <b>Correzione manuale</b> in Setup: aumentala se i nomi sono troppo a destra, diminuiscila se sono troppo a sinistra.`, `If they are all shifted sideways, use <b>Manual correction</b> in Setup: increase it if the names are too far right, decrease it if they are too far left.`],
                    [`Se al centro combaciano ma ai lati no, regola <b>Campo visivo della fotocamera</b>: aumentalo se i nomi sono più larghi delle montagne, diminuiscilo se sono più stretti.`, `If they match in the center but not at the sides, adjust <b>Camera field of view</b>: increase it if the names are wider than the mountains, decrease it if they are narrower.`]
                ] },
                { icona: `<circle cx="12" cy="12" r="9.500"/><circle class="pieno-i" cx="12" cy="12" r="6"/>`, nome: [`Scatto`, `Shutter`], testo: [`Salva l'immagine con profilo, nomi, bussola e logo. Su Android va nei file scaricati. Su iPhone si apre Condividi: scegli Salva immagine.`, `Saves the picture with outline, names, compass and logo. On Android it goes to your downloads. On iPhone the Share panel opens: choose Save Image.`] },
                { nome: [`Prima di condividere la foto`, `Before sharing the photo`], testo: [`Nell'immagine sono scritte anche data, ora, altitudine e coordinate del punto in cui eri.`, `The picture also shows the date, time, altitude and coordinates of where you were.`] }
            ]
        },
        {
            titolo: [`Preferiti`, `Favourites`],
            righe: [
                { testo: [`Sono luoghi scaricati in anticipo, da usare dove non c'è connessione. Contengono terreno e vette fino a 250 km.`, `These are places downloaded in advance, to use where there is no connection. They contain terrain and peaks up to 250 km.`] },
                { passi: [`Salvare un luogo`, `Saving a place`], lista: [
                    [`Con una buona connessione tocca <b>Aggiungi luogo</b>.`, `With a good connection tap <b>Add place</b>.`],
                    [`Tocca il punto sulla mappa, oppure scrivi o incolla le coordinate. Puoi incollarle insieme nella casella della latitudine.`, `Tap the point on the map, or type or paste the coordinates. You can paste both together in the latitude box.`],
                    [`Scrivi un nome, leggi quanti MB servono e tocca <b>Scarica</b>. Resta su questa schermata fino alla fine.`, `Enter a name, check how many MB are needed and tap <b>Download</b>. Stay on this screen until it finishes.`]
                ] },
                { nome: [`Sul posto`, `On site`], testo: [`Apri <b>il baldOcchiale</b> come sempre: vicino al luogo salvato usa da solo i dati già scaricati. C'è un margine di circa 10 km.`, `Open <b>il baldOcchiale</b> as usual: near the saved place it uses the downloaded data by itself. There is a margin of about 10 km.`] },
                { nome: [`Anteprima`, `Preview`], testo: [`Mostra il panorama da quel luogo anche se sei altrove. Per tornare tocca <b>Torna al GPS</b>, in alto nel Panorama.`, `Shows the panorama from that place even if you are elsewhere. To return tap <b>Back to GPS</b>, at the top of the Panorama.`] },
                { nome: [`Esporta .mntbld`, `Export .mntbld`], testo: [`Salva il luogo in un file, per tenerlo da parte o darlo a qualcuno.`, `Saves the place to a file, to keep it or give it to someone.`] },
                { nome: [`Importa file .mntbld`, `Import .mntbld file`], testo: [`Aggiunge un luogo da un file ricevuto, senza scaricare niente.`, `Adds a place from a file you received, without downloading anything.`] },
                { nome: [`Elimina`, `Delete`], testo: [`Toglie il luogo, dopo una conferma.`, `Removes the place, after confirmation.`] }
            ]
        },
        {
            titolo: [`Setup`, `Setup`],
            righe: [
                { testo: [`Ogni scelta vale subito e resta salvata.`, `Every choice applies at once and is saved.`] },
                { nome: [`Lingua`, `Language`], testo: [`Italiano o inglese.`, `Italian or English.`] },
                { nome: [`Tutorial`, `Tutorial`], testo: [`Apre queste pagine.`, `Opens these pages.`] },
                { nome: [`Quantità di vette`, `Number of peaks`], testo: [`Con 1 vedi tutte le vette vicine e, oltre i 30 km, solo le principali. Con 0,5 sono circa la metà, con 1,5 circa il 50% in più. Restano sempre le più importanti.`, `With 1 you see all nearby peaks and, beyond 30 km, only the main ones. With 0.5 about half, with 1.5 about 50% more. The most important ones always stay.`] },
                { nome: [`Cache dei dati`, `Data cache`], testo: [`Lo spazio per le zone già viste: 50, 100 o 200 MB. Quando è pieno si cancellano le zone usate meno di recente. I Preferiti non contano nel limite e non vengono toccati, nemmeno da <b>Svuota cache</b>.`, `The space for areas you have already seen: 50, 100 or 200 MB. When it is full, the least recently used areas are deleted. Favourites do not count towards the limit and are never touched, not even by <b>Clear cache</b>.`] },
                { nome: [`Bussola`, `Compass`], testo: [`La bussola indica il nord magnetico, che non è quello vero. In Italia la differenza si corregge da sola, altrove usa <b>Correzione manuale</b>, da −20 a +20 gradi. <b>Ripristina</b> riporta a zero.`, `The compass points to magnetic north, which is not true north. In Italy the difference is corrected automatically, elsewhere use <b>Manual correction</b>, from −20 to +20 degrees. <b>Reset</b> sets it back to zero.`] },
                { nome: [`Campo visivo della fotocamera`, `Camera field of view`], testo: [`Da 40 a 90 gradi, di partenza 65. Va regolato una volta per ogni dispositivo, solo se serve.`, `From 40 to 90 degrees, 65 to start with. Adjust it once for each device, only if needed.`] },
                { nome: [`Installa`, `Install`], testo: [`Mette <b>il baldOcchiale</b> tra le app del dispositivo. Su iPhone usa Condividi, poi Aggiungi alla schermata Home.`, `Adds <b>il baldOcchiale</b> to the device's apps. On iPhone use Share, then Add to Home Screen.`] }
            ]
        },
        {
            titolo: [`Se qualcosa non va`, `If something goes wrong`],
            righe: [
                { nome: [`La posizione non arriva`, `No position`], testo: [`Controlla che la localizzazione sia attiva e permessa sia al browser sia al sito. Al chiuso il GPS può non rispondere: vai all'aperto o vicino a una finestra e tocca <b>Riprova</b>.`, `Check that location is on and allowed for both the browser and the site. Indoors the GPS may not answer: go outside or near a window and tap <b>Retry</b>.`] },
                { nome: [`Le vette tardano ad arrivare`, `Peaks are slow to arrive`], testo: [`Quelle di Italia e Alpi arrivano in fretta dal sito. Per il resto del mondo si usano server pubblici, che possono essere lenti: intanto il panorama si riempie, cominciando dalle più vicine.`, `Those for Italy and the Alps arrive quickly from the site. For the rest of the world public servers are used, which can be slow: meanwhile the panorama fills in, starting with the nearest.`] },
                { nome: [`"Mancano riquadri di vette"`, `"Peak areas missing"`], testo: [`Una parte non è stata scaricata. Riapri <b>il baldOcchiale</b> con una connessione migliore.`, `Some areas were not downloaded. Reopen <b>il baldOcchiale</b> with a better connection.`] },
                { nome: [`Una montagna non ha il nome`, `A mountain has no name`], testo: [`Prova a ingrandire o a scegliere 1,5 in <b>Quantità di vette</b>. Se manca ancora, potrebbe non esserci in OpenStreetMap.`, `Try zooming in or choosing 1.5 in <b>Number of peaks</b>. If it is still missing, it may not be in OpenStreetMap.`] }
            ]
        }
    ]
};
