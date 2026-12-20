#!/bin/sh
# 앱 아이콘 PNG 만들기: design/app-icon.svg → public/*.png (rsvg-convert 필요)
set -e
cd "$(dirname "$0")/.."
rsvg-convert -w 180 -h 180 design/app-icon.svg -o public/apple-touch-icon.png
rsvg-convert -w 192 -h 192 design/app-icon.svg -o public/icon-192.png
rsvg-convert -w 512 -h 512 design/app-icon.svg -o public/icon-512.png
rsvg-convert -w 512 -h 512 design/app-icon-maskable.svg -o public/icon-maskable-512.png
cp design/favicon.svg public/favicon.svg
rsvg-convert -w 1200 -h 630 design/og-image.svg -o public/og-image.png
