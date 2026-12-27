#!/bin/sh
set -eu
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type=cdylib \
  -C opt-level=3 -C lto=fat -C panic=abort -C strip=symbols \
  rust/aruna.rs -o src/aruna.wasm
chmod 644 src/aruna.wasm
