#!/bin/sh
# The browser tests and their pictures, one browser at a time under a memory cap: shots.sh [a test's name].
export PI_ROAM_SHOTS="${PI_ROAM_SHOTS:-$HOME/.pi-ws/capturas-final}"
export CHROMIUM_BIN="${CHROMIUM_BIN:-$HOME/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell}"
export PI_ROAM_BROWSER_TESTS=1
if command -v heavy-turn >/dev/null; then cap="heavy-turn --memory 2G --"; else cap="systemd-run --user --scope -q -p MemoryMax=2G"; fi
exec $cap timeout "${T:-600}" node --disable-warning=ExperimentalWarning \
	--import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 --test-timeout=60000 \
	${1:+--test-name-pattern="$1"} "test/*.browser.ts"
