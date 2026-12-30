#!/bin/bash
set -euo pipefail
npm run package:vsix
FOGLIO_LIVE=1 FOGLIO_EXPORT=1 node test/foglio.mjs
