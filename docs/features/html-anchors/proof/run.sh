#!/bin/bash
set -euo pipefail
npm run package:vsix
node test/foglio.mjs --anchors
