#!/usr/bin/env bash
# Full v3 render: bundle scene, render 600 frames, encode silent 1080x1350 30fps H.264.
set -euo pipefail
cd "$(dirname "$0")"
node build.mjs
rm -rf frames && node render.mjs frames 0 599 1
ffmpeg -y -framerate 30 -i frames/f%04d.png -c:v libx264 -pix_fmt yuv420p -crf 14 -preset slow -an ../teaser-v3.mp4
