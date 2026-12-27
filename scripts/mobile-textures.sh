#!/bin/sh
# Regenerate the smaller GPU textures when the source artwork changes.
# ImageMagick 6 or 7 with WebP support. Run from the repository root.
set -eu
tool=convert
if command -v magick >/dev/null 2>&1; then tool=magick; fi
mkdir -p public/mobile
texture() {
  "$tool" "public/$1.webp" -resize "$2" -strip -quality "$3" "public/mobile/$1.webp"
}
texture cirrus 2048 80
texture limestone 512 82
texture strata 512 86
texture scrub 512 79
texture crown 1024 81
texture racer 1024 88
texture racer-normal 512 88
texture racer-orm 512 88
