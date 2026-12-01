#!/usr/bin/env bash
# usage: scripts/check-marks.sh : fails when src/marks.ts is not what scripts/marks.py writes (npm run marks). Needs
# Python 3 with Pillow; installs Pillow for this user when it is missing (CI).
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -c 'import PIL' 2>/dev/null || python3 -m pip install --quiet --user pillow
python3 scripts/marks.py --check
