#!/usr/bin/env bash
# Publica o site: commita o que mudou e manda a pasta web/ para o ramo gh-pages (GitHub Pages serve dali).
# Uso: bash publicar.sh "mensagem do commit"
set -e
cd "$(dirname "$0")"
msg="${1:-Atualiza o site}"
git add -A
git diff --cached --quiet || git commit -q -m "$msg"
git push -q origin main
git push -q origin "$(git subtree split --prefix web main)":refs/heads/gh-pages --force
echo "Publicado. Em 1 ou 2 minutos: https://matheussarasa.github.io/dexter-quadros/"
