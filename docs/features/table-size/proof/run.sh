#!/bin/bash
set -euo pipefail
npm run package:vsix
node test/foglio.mjs --table-size
FOGLIO_LIVE=1 FOGLIO_EXPORT=1 node test/foglio.mjs
