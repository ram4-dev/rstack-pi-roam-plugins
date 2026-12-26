#!/bin/bash
# Mira por qué se frena un proceso, sin tocarlo:  bash mirar-freno.sh <pid del servidor de Pi> [segundos, 3600]
# Escribe una línea por cada segundo en que esperó al disco: en qué esperaba el núcleo (wchan) y cuántas páginas trajo
# del disco (cargas). Muchas cargas: memoria que volvió del disco, en general de swap. jbd2: un guardado que espera al
# diario. rq_qos_wait: el disco no da abasto con las escrituras. folio_wait_bit_common puede ser lectura o escritura.
pid=$1; end=$((SECONDS + ${2:-3600}))
[ -r "/proc/$pid/stat" ] || { echo "No puedo leer el proceso $pid" >&2; exit 1; }
before=
while [ $SECONDS -lt $end ] && read -r line 2>/dev/null < "/proc/$pid/stat"; do
	set -- ${line##*) } # desde el estado: $1 estado, $10 cargas del disco
	[ -n "$before" ] && loads=$((${10} - before)) || loads=0
	before=${10}
	if [ "$1" = D ] || [ "$loads" -gt 200 ]; then
		swap=$(awk '/^VmSwap/{print int($2/1024)}' "/proc/$pid/status")
		echo "$(date -u +%T) estado $1, espera en $(cat "/proc/$pid/wchan" 2>/dev/null || echo '?'), cargas $loads, en swap $swap MB"
	fi
	sleep 1
done
