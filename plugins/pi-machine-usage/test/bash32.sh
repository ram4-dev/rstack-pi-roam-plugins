#!/bin/sh
# Builds bash 3.2, macOS's `sh`, in the folder given; then BASH32_BIN=<folder>/bash npm test. A minute; needs gcc and
# bison (the parser the package ships is older than its own source).
set -eu
mkdir -p "$1" && cd "$1"
curl -fsSL --max-time 120 https://ftp.gnu.org/gnu/bash/bash-3.2.57.tar.gz | tar xz --strip-components=1
CC="gcc -std=gnu89 -w -fcommon" ./configure --without-bash-malloc --disable-nls > build.log 2>&1
rm y.tab.c y.tab.h
make CC="gcc -std=gnu89 -w -fcommon" CC_FOR_BUILD="gcc -std=gnu89 -w -fcommon" YACC="bison -y" >> build.log 2>&1
./bash --version | head -n 1
