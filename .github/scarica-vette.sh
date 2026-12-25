#!/usr/bin/env bash
# Per ogni regione in REGIONI: scarica, unisce le vette a data/ e salva. Lo avvia .github/workflows/scarica-vette.yml.
set -euo pipefail
QUI=$PWD
read -r -a ELENCO <<< "$(tr '\n,' '  ' <<< "$REGIONI")"
[ ${#ELENCO[@]} -gt 0 ] || { echo "ERRORE: nessuna regione"; exit 1; }
for r in "${ELENCO[@]}"; do
    [[ $r =~ ^[a-z0-9-]+(/[a-z0-9-]+)*$ ]] || { echo "ERRORE: regione non valida: $r"; exit 1; }
done
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
for r in "${ELENCO[@]}"; do
    echo "######## $r"
    LAVORO=$(mktemp -d)                                  # cartella nuova per ogni regione: libera il disco
    ( cd "$LAVORO" && python3 "$QUI/strumenti/vette_baldocchiale.py" --base "$QUI/data" --regione "$r" )
    cp -r "$LAVORO/apps/baldocchiale/data/." data/
    rm -rf "$LAVORO"
    git add -A -- data
    git commit -q -m "Vette: $r"
    git push -q origin HEAD:main
    echo "$r salvata"
done
