#!/usr/bin/env bash
# usage: scripts/check-marks.sh : fails when src/icons/marks.ts is not what scripts/marks.py writes (npm run marks). Needs
# Python 3; Pillow from the system's, else in a throwaway venv (CI: the runner's Python takes no pip installs).
set -euo pipefail
cd "$(dirname "$0")/.."
py=python3
if ! python3 -c 'import PIL' 2>/dev/null; then
  venv=$(mktemp -d); trap 'rm -rf "$venv"' EXIT
  python3 -m venv "$venv" && "$venv/bin/pip" install --quiet pillow
  py=$venv/bin/python
fi
"$py" scripts/marks.py --check
