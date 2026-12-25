#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
il baldOcchiale — vette dai file di Geofabrik

Cosa fa, da solo, in quest'ordine:
  1. scarica da Geofabrik gli estratti di OpenStreetMap di Italia e Alpi
     (se ci sono già nella cartella non li riscarica; un download interrotto riprende)
  2. con osmium tiene solo le vette e i vulcani (natural=peak / natural=volcano)
  3. crea la cartella  apps/baldocchiale/data/vette/  con un file per ogni riquadro di 1°
     (solo vette con nome, con tutti i dati OpenStreetMap) e  apps/baldocchiale/data/index.json
  4. crea anche lo zip  baldocchiale-vette.zip  con la stessa cartella

Uso:
  python3 vette_baldocchiale.py
        Italia e Alpi (36-49 N, 5-19 E)
  python3 vette_baldocchiale.py --regione asia/nepal
        una qualsiasi regione di Geofabrik, anche fuori dall'Europa: il percorso è quello
        dell'indirizzo su download.geofabrik.de senza "-latest.osm.pbf"
        (esempi: asia/nepal, south-america/peru, north-america/canada/british-columbia,
         africa/tanzania). Si possono mettere più --regione nello stesso comando.

  python3 vette_baldocchiale.py --base data --regione asia/nepal
        come sopra, ma le vette gia' presenti si leggono da una cartella "data" invece che dal sito
        (lo usa GitHub: Actions -> Scarica vette)

L'elenco index.json viene letto dal sito e la nuova area viene AGGIUNTA a quella che c'è:
nello zip ci sono solo i riquadri di questa volta più l'elenco completo aggiornato.
Un riquadro già presente sul sito (per esempio al confine tra due regioni) viene scaricato e UNITO
alle vette nuove: non si perde nulla. Se il sito non risponde lo script si ferma senza scrivere niente.

Serve: osmium-tool  (sudo apt install osmium-tool)  e  wget  (di solito c'è già)
"""
import json
import os
import urllib.request
import shutil
import subprocess
import sys
import time

# ---------------------------------------------------------------- IMPOSTAZIONI
FONTI = [
    ("italy-latest.osm.pbf", "https://download.geofabrik.de/europe/italy-latest.osm.pbf"),
    ("alps-latest.osm.pbf", "https://download.geofabrik.de/europe/alps-latest.osm.pbf"),
]
AREA = {"s": 36, "w": 5, "n": 49, "e": 19}      # Italia e Alpi, gradi interi (solo senza --regione)
DATI_SITO = "https://www.baldofabioscotti.it/apps/baldocchiale/data/"
BASE = None                                        # con --base: cartella "data" da cui leggere al posto del sito
USCITA = os.path.join("apps", "baldocchiale", "data")    # stessa struttura del sito
ZIP = "baldocchiale-vette"                         # nome dello zip (senza .zip)


# ---------------------------------------------------------------- TECNICA
def passo(t):
    print("\n=== " + t, flush=True)


def ora():
    return time.strftime("%d.%m.%Y - %H:%M:%S")


def esegui(cmd):
    print("  $ " + " ".join(cmd), flush=True)
    r = subprocess.run(cmd)
    if r.returncode != 0:
        sys.exit("ERRORE: il comando non è riuscito (codice %d)." % r.returncode)


def controlla_programmi(serve_osmium):
    if serve_osmium and not shutil.which("osmium"):
        sys.exit("ERRORE: manca osmium. Installalo con:\n  sudo apt install osmium-tool")
    if not shutil.which("wget"):
        sys.exit("ERRORE: manca wget. Installalo con:\n  sudo apt install wget")


def scarica():
    passo("1/4  Download da Geofabrik (riprende se interrotto)")
    for nome, url in FONTI:
        # Geofabrik usa due forme di indirizzo: .../corse-latest.osm.pbf e .../corse/corse-latest.osm.pbf
        base, altro = url.rsplit("/", 1)
        altro = base + "/" + altro.replace("-latest.osm.pbf", "") + "/" + altro
        for u in (url, altro):
            print("  $ wget " + u, flush=True)
            if subprocess.run(["wget", "-c", "--progress=dot:giga", "-O", nome, u]).returncode == 0:
                break
            if os.path.exists(nome) and os.path.getsize(nome) == 0:
                os.remove(nome)
        else:
            sys.exit("ERRORE: non riesco a scaricare %s. Controlla il nome della regione su download.geofabrik.de." % nome)


def filtra():
    passo("2/4  Estrazione delle vette con osmium (qualche minuto per file)")
    usciti = []
    for nome, _ in FONTI:
        base = nome.replace("-latest.osm.pbf", "")
        filtrato = base + "-vette.osm.pbf"
        geo = base + "-vette.geojsonseq"
        esegui(["osmium", "tags-filter", "--overwrite", nome, "n/natural=peak,volcano", "-o", filtrato])
        esegui(["osmium", "export", "--overwrite", "-a", "id", "-f", "geojsonseq", filtrato, "-o", geo])
        usciti.append(geo)
    return usciti


def leggi_vette(file_geo):
    """Legge i file GeoJSONSeq di osmium; tiene solo le vette con nome nell'area."""
    vette = {}
    for f in file_geo:
        n = 0
        with open(f, "r", encoding="utf-8") as fh:
            for riga in fh:
                riga = riga.strip().lstrip("\x1e")
                if not riga:
                    continue
                try:
                    o = json.loads(riga)
                except ValueError:
                    continue
                g = o.get("geometry") or {}
                if g.get("type") != "Point":
                    continue
                lon, lat = g["coordinates"][0], g["coordinates"][1]
                if AREA and not (AREA["s"] <= lat < AREA["n"] and AREA["w"] <= lon < AREA["e"]):
                    continue
                p = dict(o.get("properties") or {})
                nid = p.pop("@id", None)
                if nid is None or not p.get("name"):
                    continue
                if p.get("natural") not in ("peak", "volcano"):
                    continue
                vette[int(nid)] = {"id": int(nid), "lat": round(lat, 7), "lon": round(lon, 7),
                                   "tags": {k: str(v) for k, v in p.items()}}
                n += 1
        print("  %s: %d vette con nome nell'area" % (f, n), flush=True)
    return vette


def leggi_dal_sito(nome):
    """Un file JSON della cartella data/ del sito. Se non arriva ci si ferma: senza, si perderebbero vette."""
    if BASE:
        try:
            with open(os.path.join(BASE, nome), encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError) as e:
            sys.exit("ERRORE: non riesco a leggere %s da %s (%s). Non ho scritto niente." % (nome, BASE, e))
    errore = None
    for tentativo in range(3):
        try:
            req = urllib.request.Request(DATI_SITO + nome, headers={"User-Agent": "vette_baldocchiale", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            errore = e
            time.sleep(2 * (tentativo + 1))
    sys.exit("ERRORE: non riesco a leggere %s dal sito (%s).\n"
             "Non ho scritto niente. Riprova più tardi: i file già scaricati da Geofabrik restano validi." % (nome, errore))


def indice_esistente():
    """Elenco già pubblicato sul sito."""
    j = leggi_dal_sito("index.json")
    if not isinstance(j, dict) or j.get("v") != 1 or not isinstance(j.get("vette"), list):
        sys.exit("ERRORE: l'elenco index.json già presente non è nel formato previsto. Non ho scritto niente.")
    print("  elenco già presente letto: %d riquadri" % len(j["vette"]), flush=True)
    return j


def unisci(riquadri, indice):
    """Aggiunge ai riquadri nuovi le vette già pubblicate; se una vetta c'è in entrambi vale quella nuova."""
    comuni = sorted(set(riquadri) & set(indice["vette"]))
    tenute = 0
    for k in comuni:
        nuove = {q["id"] for q in riquadri[k]}
        vecchie = [q for q in leggi_dal_sito("vette/" + k + ".json") if q["id"] not in nuove]
        riquadri[k].extend(vecchie)
        tenute += len(vecchie)
    print("  %d riquadri già presenti, uniti: conservate %d vette che non erano nei file nuovi"
          % (len(comuni), tenute), flush=True)


def scrivi(vette, indice):
    passo("3/4  Riquadri di 1° in " + USCITA)
    riquadri = {}
    if AREA:
        # area fissa: tutti i riquadri, anche quelli di solo mare (file vuoti)
        for la in range(AREA["s"], AREA["n"]):
            for lo in range(AREA["w"], AREA["e"]):
                riquadri["%d_%d" % (la, lo)] = []
    for p in vette.values():
        k = "%d_%d" % (int(p["lat"] // 1), int(p["lon"] // 1))
        if AREA and k not in riquadri:
            continue
        riquadri.setdefault(k, []).append(p)
    unisci(riquadri, indice)
    # si parte da una cartella pulita: nello zip vanno solo i riquadri di questa volta
    cartella = os.path.join(USCITA, "vette")
    if os.path.isdir(cartella):
        shutil.rmtree(cartella)
    os.makedirs(cartella, exist_ok=True)
    peso = 0
    for k, lista in riquadri.items():
        lista.sort(key=lambda q: q["id"])
        testo = json.dumps(lista, ensure_ascii=False, separators=(",", ":"))
        with open(os.path.join(cartella, k + ".json"), "w", encoding="utf-8") as fh:
            fh.write(testo)
        peso += len(testo.encode("utf-8"))
    tutti = set(indice.get("vette", [])) | set(riquadri.keys())
    indice.update({"v": 1, "vette": sorted(tutti), "creato": ora(), "fonte": "Geofabrik / OpenStreetMap (ODbL)"})
    indice.setdefault("terreno", {})
    with open(os.path.join(USCITA, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(indice, fh, ensure_ascii=False)
    print("  %d riquadri scritti, %d vette, %.1f MB · elenco completo: %d riquadri"
          % (len(riquadri), sum(len(q) for q in riquadri.values()), peso / 1048576, len(indice["vette"])), flush=True)


def comprimi():
    passo("4/4  Zip per il caricamento")
    archivio = shutil.make_archive(ZIP, "zip", ".", "apps")
    print("  creato %s (%.1f MB)" % (archivio, os.path.getsize(archivio) / 1048576), flush=True)


def leggi_regioni():
    """--regione asia/nepal (anche più volte): cambia le fonti e toglie il limite dell'area."""
    global FONTI, AREA, ZIP, BASE
    if "--base" in sys.argv[:-1]:
        BASE = sys.argv[sys.argv.index("--base") + 1]
    reg = [sys.argv[i + 1] for i, a in enumerate(sys.argv[:-1]) if a == "--regione"]
    if not reg:
        return
    FONTI = []
    for r in reg:
        r = r.strip("/").replace("-latest.osm.pbf", "")
        nome = r.split("/")[-1] + "-latest.osm.pbf"
        FONTI.append((nome, "https://download.geofabrik.de/" + r + "-latest.osm.pbf"))
    AREA = None
    ZIP = "baldocchiale-vette-" + "-".join(r.strip("/").split("/")[-1] for r in reg)
    print("Regioni: " + ", ".join(reg), flush=True)


def main():
    t0 = time.time()
    leggi_regioni()
    # opzione per chi ha già i .geojsonseq: python3 vette_baldocchiale.py --solo-conversione
    solo = "--solo-conversione" in sys.argv
    controlla_programmi(serve_osmium=not solo)
    indice = indice_esistente()       # subito: se il sito non risponde non si scarica niente per nulla
    if solo:
        geo = [n.replace("-latest.osm.pbf", "-vette.geojsonseq") for n, _ in FONTI]
    else:
        scarica()
        geo = filtra()
    vette = leggi_vette(geo)
    if not vette:
        sys.exit("ERRORE: nessuna vetta trovata. Controlla i passi precedenti.")
    scrivi(vette, indice)
    comprimi()
    print("\nFinito in %.1f minuti." % ((time.time() - t0) / 60))
    print("Copia la cartella 'apps' (o il contenuto dello zip) nella radice del sito, "
          "unendola a quella che c'è già.\n"
          "Caricala PRIMA di lanciare lo script per un'altra regione.")


if __name__ == "__main__":
    main()
