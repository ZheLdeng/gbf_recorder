#!/bin/sh
# 把 extension/ 打成 dist/gbf-recorder-版本号.zip；缺文件或有没用到的文件时报错
set -eu
cd "$(dirname "$0")/.."
node scripts/check-files.cjs
version=$(node -p "require('./extension/manifest.json').version")
out="dist/gbf-recorder-$version.zip"
rm -rf dist
# zip 里的文件夹不带版本号：更新时覆盖同一个文件夹，记录才会保留
mkdir -p dist/gbf-recorder
cp extension/* dist/gbf-recorder/
(cd dist && zip -qr "${out#dist/}" gbf-recorder)
rm -r dist/gbf-recorder
echo "$out"
