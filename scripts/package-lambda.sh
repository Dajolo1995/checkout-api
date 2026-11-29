#!/usr/bin/env bash
# Builds the API and prepares .lambda/ (dist + production node_modules) for SAM.
set -euo pipefail

cd "$(dirname "$0")/.."
rm -rf .lambda
npm run build
mkdir -p .lambda
cp -r dist package.json package-lock.json .lambda/
cd .lambda
npm ci --omit=dev --ignore-scripts
echo "Lambda bundle ready in $(pwd)"
