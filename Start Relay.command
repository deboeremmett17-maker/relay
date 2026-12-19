#!/bin/bash
# Double-click to start Relay on macOS (or run it from a terminal on Linux).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Relay needs Node.js. Opening the download page: install the LTS version, then double-click Start Relay again."
  (command -v open >/dev/null && open "https://nodejs.org/en/download") || echo "https://nodejs.org/en/download"
  read -r -p "Press Enter to close…" _
  exit 1
fi
node scripts/launch.mjs
status=$?
if [ $status -ne 0 ]; then read -r -p "Press Enter to close…" _; fi
exit $status
