#!/bin/bash
set -euo pipefail
npm run package:vsix
FOGLIO_LIVE=1 node test/foglio.mjs --drawio-block
