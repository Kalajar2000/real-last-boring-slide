#!/bin/bash
# Full production build into dist/ (plain cut) and dist-cam/ (camera cut: operator moves and depth of field)
set -e
cd "$(dirname "$0")/.."
mkdir -p dist dist-cam
node_modules/.bin/esbuild src/main.js --bundle --minify --format=iife --target=es2019 --outfile=dist/app.js
cp index.html dist/index.html
cp dist/app.js dist-cam/app.js
sed 's#<script src="app.js"></script>#<script>window.GC_CAMERA=1</script>\n<script src="app.js"></script>#' index.html > dist-cam/index.html
ls -la dist dist-cam
