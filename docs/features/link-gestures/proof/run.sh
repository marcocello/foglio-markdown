#!/bin/bash
set -euo pipefail
npm run package:vsix
node test/safety.mjs
FOGLIO_LIVE=1 node test/foglio.mjs --gestures
