#!/bin/sh
set -e
cd "$(dirname "$0")"
N=~/.cache/electron-builder/nsis/nsis-3.0.4.1
V=$(node -p "require('../package.json').version")
NSISDIR=$N "$N/linux/makensis" -V2 -DVERSION=$V installer.nsi
