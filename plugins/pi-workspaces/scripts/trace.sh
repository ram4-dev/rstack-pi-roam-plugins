#!/bin/sh
# Runs one test file with each top statement's line printed, to see where it waits: trace.sh test/<file> [seconds]
at="$(dirname "$1")/zz-trace.$(basename "$1" | sed 's/^[^.]*\.//')"
awk '/^\t\t(const|await|assert|[a-zA-Z.]+\(|t =)/{print "\t\tconsole.log(\"L" NR "\");"} {print}' "$1" > "$at"
systemd-run --user --scope -q -p MemoryMax=2G timeout "${2:-60}" node --disable-warning=ExperimentalWarning --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=$((${2:-60} * 900)) "$at" 2>&1
rm "$at"
