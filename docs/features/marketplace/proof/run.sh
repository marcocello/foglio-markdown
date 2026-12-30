#!/bin/bash
set -euo pipefail
npm run release
node test/foglio.mjs --showcase
