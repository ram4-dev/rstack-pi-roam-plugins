#!/bin/bash
# Aplica arreglar-pi.mjs, reinicia Pi y mira que vuelva; si no vuelve, deshace y reinicia otra vez, sin que nadie mire.
#   bash aplicar-con-guardia.sh <carpeta install/current de Pi> [comando para reiniciar Pi]
# Hay que correrlo suelto de Pi, porque Pi corta lo suyo al reiniciar:
#   setsid nohup bash aplicar-con-guardia.sh <carpeta> > ~/arreglo-pi.log 2>&1 < /dev/null &
# PI_ARGS: opciones para pi-roam, por ejemplo "--dir /ruta". ESPERA: segundos para que vuelva (300).
here=$(cd "$(dirname "$0")" && pwd)
base=$1; again=$2; wait=${ESPERA:-300}
pi="$base/bin/pi-roam"; node="$base/node/bin/node"; root="$base/node_modules/@earendil-works/pi-roam"
say() { echo "$(date -u +%T) $*"; }
[ -x "$pi" ] && [ -x "$node" ] && [ -d "$root" ] || { say "No encuentro Pi en: $base"; exit 1; }
status() { timeout 20 "$pi" status $PI_ARGS 2>&1; }
pid_of() { awk '$1 == "pid" { print $2; exit }' <<< "$1"; }
port_of() { awk '$1 == "port" { print $2; exit }' <<< "$1"; }

now=$(status); old=$(pid_of "$now"); say "Antes: $now"
[ -n "$old" ] || { say "Pi no está corriendo o no dice su pid. No toqué nada."; exit 1; }
# Un servicio del sistema se reinicia con su propio comando, y se lleva lo que corre dentro de él.
unit=$(grep -oE '[^/]+\.service$' "/proc/$old/cgroup" | head -1)
if [ -n "$unit" ] && [[ $unit != user@* ]]; then
	[ -n "$again" ] || { say "Pi corre como el servicio $unit. Repite con el comando: \"systemctl restart $unit\". No toqué nada."; exit 1; }
	grep -q "$unit" /proc/self/cgroup && { say "Estoy dentro de $unit y me cortaría a mí. Córreme desde afuera, o con: systemd-run --collect bash ... No toqué nada."; exit 1; }
fi
tr '\0' ' ' < /proc/1/cmdline | grep -q pi-roam && { say "Pi es el proceso 1: reiniciarlo apaga el contenedor. Esto no sirve acá. No toqué nada."; exit 1; }
# Sin comando propio, vuelve con el mismo puerto, entorno y carpeta de trabajo que tenía.
port0=$(port_of "$now"); boss=$(awk '$1 == "supervisor" { print $2; exit }' <<< "$now")
if [ -z "$again" ]; then
	[[ $boss =~ ^[0-9]+$ ]] || { say "A Pi no lo cuida su propio supervisor: dame el comando con que se reinicia. No toqué nada."; exit 1; }
	mapfile -d '' vars < "/proc/$boss/environ"; at=$(readlink "/proc/$boss/cwd")
	[ ${#vars[@]} -gt 0 ] && [ -d "$at" ] || { say "No puedo leer el entorno de Pi: córreme con su mismo usuario. No toqué nada."; exit 1; }
fi
restart() {
	if [ -n "$again" ]; then timeout 300 bash -c "$again"
	else (cd "$at" && timeout 300 env -i "${vars[@]}" "$pi" restart --wait 60 --port "$port0" $PI_ARGS); fi 2>&1 | sed 's|/#.*|/#…|'
}

# Vuelve: otro pid, contesta su puerto, y sigue igual 15 segundos después.
back() {
	local end=$((SECONDS + wait)) text pid port
	while [ $SECONDS -lt $end ]; do
		text=$(status); pid=$(pid_of "$text"); port=$(port_of "$text")
		if [ -n "$pid" ] && [ "$pid" != "$old" ] && [ -n "$port" ] && answers "$port"; then
			sleep 15
			[ "$(pid_of "$(status)")" = "$pid" ] && answers "$port" && {
				[ "$port" = "$port0" ] || say "OJO: cambió el puerto, de $port0 a $port."; say "Pi volvió: $text"; old=$pid; return 0; }
		fi
		sleep 3
	done
	say "Pi no volvió en $wait s: $text"; return 1
}
answers() { "$node" -e 'fetch(`http://127.0.0.1:${process.argv[1]}/`,{signal:AbortSignal.timeout(15000)}).then((r)=>process.exit(r.status<500?0:1),()=>process.exit(1))' "$1"; }

said=$("$node" "$here/arreglar-pi.mjs" "$root" 2>&1); code=$?; echo "$said"
[ $code = 0 ] || { say "No se aplicó. Pi sigue como estaba."; exit 1; }
grep -q "^Ya estaba así" <<< "$said" && { say "No hay nada que aplicar: no reinicio."; exit 0; }
say "Reinicio"; restart
if back; then say "BIEN: arreglos puestos y Pi andando."; exit 0; fi
say "Deshago y reinicio"; "$node" "$here/arreglar-pi.mjs" "$root" --deshacer; restart
if back; then say "VOLVÍ ATRÁS: Pi anda sin los arreglos."; exit 2; fi
say "MAL: Pi no vuelve ni sin los arreglos. Los archivos están como vinieron; mira el registro de Pi."; exit 3
