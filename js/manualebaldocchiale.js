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
    versione: '1.01.059',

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
                    [`Calibra la bussola: muovi il dispositivo disegnando un 8 e ruotando il polso, finché la barra è piena. La finestra si chiude da sola quando il movimento è sufficiente e la bussola concorda con il giroscopio; con <b>Salta</b> la chiudi subito. Compare a ogni apertura, non se ricarichi la pagina, e si riapre da Setup con <b>Ricalibra bussola</b>.`, `Calibrate the compass: move the device in a figure 8, turning your wrist, until the bar is full. The window closes by itself when the movement is sufficient and the compass agrees with the gyroscope; <b>Skip</b> closes it at once. It appears every time you open the app, not when you reload the page, and can be reopened from Setup with <b>Recalibrate compass</b>.`],
                    [`Gira su te stesso: il panorama ti segue.`, `Turn around: the panorama follows you.`]
                ] },
                { nome: [`Le schede`, `The tabs`], testo: [`Panorama, Fotocamera e Preferiti si aprono dalla barra, in basso in verticale e a sinistra in orizzontale. L'app si gira seguendo il dispositivo, anche con la rotazione automatica spenta. Il Setup si apre dalla rotella delle impostazioni; toccandola di nuovo si chiude.`, `Panorama, Camera and Favourites open from the bar, at the bottom in portrait and on the left in landscape. The app turns with the device, even with auto-rotate off. Setup opens from the settings gear; tap it again to close.`] },
                { nome: [`Indietro`, `Back`], testo: [`Chiude ciò che è aperto: Setup, Tutorial, dettagli, ricerca o una finestra. Se non c'è niente di aperto, chiede conferma prima di chiudere <b>il baldOcchiale</b>. Le schede si cambiano solo dalla barra.`, `Closes whatever is open: Setup, Tutorial, details, search or a window. If nothing is open, it asks before closing <b>il baldOcchiale</b>. Tabs are changed only from the bar.`] },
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
                { nome: [`Proporzioni reali (1:1)`, `True scale (1:1)`], testo: [`Spento, le altezze sono accentuate fino a 6 volte rispetto alle larghezze: le montagne lontane si distinguono bene, ma sembrano più strette e appuntite. Acceso, altezze e larghezze hanno la stessa scala, come le vedi dal vivo: conviene aumentare lo zoom. La scelta resta salvata e lo zoom non cambia.`, `When off, heights are exaggerated up to 6 times compared with widths: distant mountains stand out, but look narrower and more pointed. When on, heights and widths have the same scale, as you see them in reality: it helps to increase the zoom. The choice is saved and the zoom does not change.`] },
                { icona: `<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>`, nome: [`Ricerca vetta`, `Peak search`], testo: [`Tocca la lente e scrivi il nome, o una parte: cerca tra tutte le vette entro 250 km, anche con i nomi alternativi e in altre lingue. Scelta la vetta, in Bussola una freccia al lato dello schermo indica da che parte ruotare e sparisce quando la vetta è nell'inquadratura; in Manuale il panorama si centra da solo. La vetta ha sempre il nome e un cerchio bianco. Se è coperta il cerchio è tratteggiato e in alto compare un avviso. La ricerca resta attiva, con la lente evidenziata, finché non tocchi di nuovo la lente.`, `Tap the magnifying glass and type the name, or part of it: it searches all peaks within 250 km, including alternative names and names in other languages. Once you choose a peak, in Compass an arrow at the side of the screen shows which way to turn and disappears when the peak is in view; in Manual the panorama centers by itself. The peak always has its name and a white circle. If it is hidden the circle is dashed and a notice appears at the top. The search stays active, with the magnifying glass highlighted, until you tap the magnifying glass again.`] },
                { icona: `<path d="M6 11l6-6 6 6M6 14l6 6 6-6"/>`, nome: [`Elevazione`, `Elevation`], testo: [`Mostra come sarebbe la vista da più in alto: 50, 100, 200, 500, 1000 o 2000 metri sopra il terreno. Alzandoti compaiono le montagne che ora sono coperte. In basso leggi anche l'altitudine raggiunta.`, `Shows what the view would be like from higher up: 50, 100, 200, 500, 1000 or 2000 metres above the ground. As you rise, mountains that are now hidden appear. The altitude reached is shown at the bottom.`] },
                { nome: [`La riga in alto`, `The line at the top`], testo: [`Dice quante vette sono visibili, i lavori in corso, la precisione del GPS, la tua altitudine e, se attiva, la correzione manuale declinazione.`, `Shows how many peaks are visible, work in progress, GPS accuracy, your altitude and, if active, the manual declination correction.`] }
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
                { testo: [`Tieni il dispositivo davanti a te, in verticale o in orizzontale, e inquadra le montagne: sopra l'immagine compaiono il profilo azzurro, i punti e i nomi. In alto leggi la direzione, l'inclinazione e, se attive, le correzioni manuali di declinazione (decl.) e inclinazione (incl.). Qui l'elevazione è sempre quella vera, da terra.`, `Hold the device in front of you, in portrait or landscape, and point it at the mountains: the light blue outline, the dots and the names appear over the picture. Direction, tilt and, if active, the manual declination (decl.) and tilt corrections are shown at the top. Here the elevation is always the real one, from the ground.`] },
                { nome: [`Correzione automatica`, `Automatic correction`], testo: [`Tieni fermo il dispositivo sulle montagne per un paio di secondi: l'app confronta la linea del cielo nell'immagine con il profilo calcolato e, se li riconosce, corregge da sola direzione e altezza appena ti muovi: a dispositivo fermo non si sposta niente. In alto compare <b>profilo ✓</b>. Servono cielo sgombro dietro le creste e montagne oltre 3 km; nel dubbio non corregge niente. Le immagini restano sul dispositivo.`, `Hold the device still on the mountains for a couple of seconds: the app compares the skyline in the image with the computed outline and, if it recognizes it, corrects direction and height by itself as soon as you move: nothing shifts while the device is still. <b>skyline ✓</b> appears at the top. It needs clear sky behind the ridges and mountains beyond 3 km; when in doubt it corrects nothing. The images stay on the device.`] },
                { passi: [`Se i nomi non combaciano`, `If the names are off`], lista: [
                    [`Allontanati da auto, ringhiere e altri metalli, poi muovi il dispositivo disegnando un 8: tara la bussola. Su iPhone tienilo anche un attimo in piano.`, `Move away from cars, railings and other metal, then move the device in a figure 8: this calibrates the compass. On iPhone also hold it flat for a moment.`],
                    [`Se sono tutti spostati di lato, in alto o in basso, esegui l'allineamento su una vetta, spiegato qui sotto. In alternativa usa <b>Correzione manuale declinazione</b> in Setup: aumentala se i nomi sono troppo a destra, diminuiscila se sono troppo a sinistra. Per l'altezza usa <b>Correzione manuale inclinazione</b>: aumentala se i nomi sono troppo in alto, diminuiscila se sono troppo in basso.`, `If they are all shifted sideways, up or down, align on a peak, as explained below. Alternatively use <b>Manual declination correction</b> in Setup: increase it if the names are too far right, decrease it if they are too far left. For the height use <b>Manual tilt correction</b>: increase it if the names are too high, decrease it if they are too low.`],
                    [`Se al centro combaciano ma ai lati no, regola il <b>Campo visivo</b> con il cursore verticale a lato dell'immagine: aumentalo se i nomi sono più larghi delle montagne, diminuiscilo se sono più stretti.`, `If they match in the center but not at the sides, adjust the <b>Field of view</b> with the vertical slider at the side of the image: increase it if the names are wider than the mountains, decrease it if they are narrower.`]
                ] },
                { passi: [`Allineamento su una vetta`, `Aligning on a peak`], lista: [
                    [`Inquadra una montagna che riconosci, con il nome nel terzo centrale dell'immagine.`, `Point at a mountain you recognize, with its name in the central third of the image.`],
                    [`Tieni premuto il nome finché compare il mirino. Immagine e bussola restano attive: non serve tenere il dispositivo perfettamente fermo.`, `Press and hold the name until the crosshair appears. Image and compass stay live: you do not need to hold the device perfectly still.`],
                    [`Trascinalo finché il mirino è sulla cima reale. Puoi alzare il dito e trascinare di nuovo da qualsiasi punto dello schermo, così non copri la cima.`, `Drag it until the crosshair is on the actual summit. You can lift your finger and drag again from anywhere on the screen, so you do not cover the summit.`],
                    [`Tocca <b>Applica</b>: le correzioni di declinazione e inclinazione, al decimo di grado, valgono per tutte le vette. <b>Annulla</b> lascia tutto com'era.`, `Tap <b>Apply</b>: the declination and tilt corrections, to a tenth of a degree, apply to all peaks. <b>Cancel</b> leaves everything as it was.`]
                ] },
                { nome: [`Validità dell'allineamento`, `Validity of the alignment`], testo: [`Corregge la direzione e l'altezza dei nomi e resta salvato finché non lo azzeri con <b>Ripristina</b> in Setup. L'errore della bussola cambia con il luogo e con i metalli vicini: ripeti l'allineamento quando ti sposti. Scegli una vetta distante, se possibile oltre 5 km: a meno di qualche km l'altezza dipende molto dalla precisione del modello del terreno, e la correzione sposterebbe anche le vette lontane. Se la cima reale era lontana dal centro dell'immagine, ripetilo con la cima al centro: è più preciso. Oltre ±20° la correzione non viene accettata: ricalibra prima la bussola.`, `It corrects the direction and the height of the names and stays saved until you clear it with <b>Reset</b> in Setup. Compass error changes with the location and with nearby metal: repeat the alignment when you move. Choose a distant peak, beyond 5 km if possible: within a few km the height depends heavily on the accuracy of the terrain model, and the correction would also shift the distant peaks. If the actual summit was far from the center of the image, repeat it with the summit in the center: it is more accurate. Beyond ±20° the correction is not accepted: recalibrate the compass first.`] },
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
                { nome: [`Installa`, `Install`], testo: [`Compare solo se l'app non è installata. Mette <b>il baldOcchiale</b> tra le app del dispositivo. Su iPhone usa Condividi, poi Aggiungi alla schermata Home.`, `Shown only if the app is not installed. Adds <b>il baldOcchiale</b> to the device's apps. On iPhone use Share, then Add to Home Screen.`] },
                { nome: [`Tutorial`, `Tutorial`], testo: [`Apre queste pagine.`, `Opens these pages.`] },
                { nome: [`Posizione dei controlli`, `Control position`], testo: [`Mette i controlli del Panorama e il campo visivo della Fotocamera a destra o a sinistra dello schermo.`, `Places the Panorama controls and the Camera field of view on the right or left of the screen.`] },
                { nome: [`Densità vette`, `Peak density`], testo: [`Con 1 vedi tutte le vette vicine e, oltre i 30 km, solo le principali. Con 0,5 sono circa la metà, con 1,5 circa il 50% in più. Restano sempre le più importanti.`, `With 1 you see all nearby peaks and, beyond 30 km, only the main ones. With 0.5 about half, with 1.5 about 50% more. The most important ones always stay.`] },
                { nome: [`Cache dei dati`, `Data cache`], testo: [`Lo spazio per le zone già viste: 50, 100 o 200 MB. Quando è pieno si cancellano le zone usate meno di recente. I Preferiti non contano nel limite e non vengono toccati, nemmeno da <b>Svuota cache</b>.`, `The space for areas you have already seen: 50, 100 or 200 MB. When it is full, the least recently used areas are deleted. Favourites do not count towards the limit and are never touched, not even by <b>Clear cache</b>.`] },
                { nome: [`Bussola`, `Compass`], testo: [`La direzione segue il giroscopio, quindi a dispositivo fermo non cambia; la bussola la corregge solo mentre ti giri, con la media di tutte le sue letture. L'orizzonte unisce giroscopio e accelerometro: i disturbi magnetici non lo inclinano. La bussola indica il nord magnetico, che non è quello vero. La differenza (declinazione magnetica) si corregge da sola in tutto il mondo. <b>Correzione manuale declinazione</b>, da −20 a +20 gradi a passi di 0,1, compensa l'errore residuo del sensore. <b>Correzione manuale inclinazione</b>, con gli stessi limiti, sposta in altezza i nomi e il profilo, solo nella Fotocamera. Le imposti qui o con l'allineamento nella Fotocamera. <b>Ricalibra bussola</b> riapre la finestra di calibrazione. <b>Ripristina</b> le riporta entrambe a zero.`, `The direction follows the gyroscope, so it does not change while the device is still; the compass corrects it only while you turn, using the average of all its readings. The horizon combines gyroscope and accelerometer: magnetic interference does not tilt it. The compass points to magnetic north, which is not true north. The difference (magnetic declination) is corrected automatically worldwide. <b>Manual declination correction</b>, from −20 to +20 degrees in steps of 0.1, compensates for the remaining sensor error. <b>Manual tilt correction</b>, with the same limits, shifts the names and the outline up or down, in the Camera only. Set them here or by aligning on a peak in the Camera. <b>Recalibrate compass</b> reopens the calibration window. <b>Reset</b> sets both back to zero.`] },
                { nome: [`Campo visivo della fotocamera`, `Camera field of view`], testo: [`Da 40 a 90 gradi, di partenza 65. È lo stesso valore del cursore nella Fotocamera. Va regolato una volta per ogni dispositivo, solo se serve.`, `From 40 to 90 degrees, 65 to start with. It is the same value as the slider in the Camera. Adjust it once for each device, only if needed.`] },
                { nome: [`Lingua`, `Language`], testo: [`Italiano o inglese.`, `Italian or English.`] },
                { nome: [`Versione e crediti`, `Version and credits`], testo: [`Numero di versione e fonti di vette, terreno, mappa e foto.`, `Version number and sources of peaks, terrain, map and photos.`] }
            ]
        },
        {
            titolo: [`Se qualcosa non va`, `If something goes wrong`],
            righe: [
                { nome: [`La posizione non arriva`, `No position`], testo: [`Controlla che la localizzazione sia attiva e permessa sia al browser sia al sito. Al chiuso il GPS può non rispondere: vai all'aperto o vicino a una finestra e tocca <b>Riprova</b>.`, `Check that location is on and allowed for both the browser and the site. Indoors the GPS may not answer: go outside or near a window and tap <b>Retry</b>.`] },
                { nome: [`Le vette tardano ad arrivare`, `Peaks are slow to arrive`], testo: [`Quelle di Italia e Alpi arrivano in fretta dal sito. Per il resto del mondo si usano server pubblici, che possono essere lenti: intanto il panorama si riempie, cominciando dalle più vicine.`, `Those for Italy and the Alps arrive quickly from the site. For the rest of the world public servers are used, which can be slow: meanwhile the panorama fills in, starting with the nearest.`] },
                { nome: [`"Mancano riquadri di vette"`, `"Peak areas missing"`], testo: [`Una parte non è stata scaricata. Riapri <b>il baldOcchiale</b> con una connessione migliore.`, `Some areas were not downloaded. Reopen <b>il baldOcchiale</b> with a better connection.`] },
                { nome: [`Una montagna non ha il nome`, `A mountain has no name`], testo: [`Prova a ingrandire o a scegliere 1,5 in <b>Densità vette</b>. Se manca ancora, potrebbe non esserci in OpenStreetMap.`, `Try zooming in or choosing 1.5 in <b>Peak density</b>. If it is still missing, it may not be in OpenStreetMap.`] }
            ]
        }
    ]
};
