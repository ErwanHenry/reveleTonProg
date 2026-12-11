#!/bin/sh
# usage : capturer.sh <dist-avant> <dist-apres>  (depuis la racine du dépôt, Node 24, macOS pour sips)
set -e
D=.planning/quick/261211-dei-bloc-commandes-theme
for cote in avant apres; do
  if [ "$cote" = avant ]; then dist=$1; else dist=$2; fi
  tmp=$(mktemp -d)
  node $D/outils/capturer.mjs "$dist" "$tmp" 4390
  mkdir -p $D/captures/$cote
  for f in "$tmp"/*.jpg; do
    sips -Z 800 -s format jpeg -s formatOptions 45 "$f" --out $D/captures/$cote/$(basename "$f") >/dev/null
  done
  rm -rf "$tmp"
done
du -sk $D/captures
