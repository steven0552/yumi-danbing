#!/usr/bin/env bash
# 產生並推送 deploy 分支（Cloudflare Pages 部署的就是它）。每次只留一個 commit，repo 不會一直變大。
#   bash scripts/publish.sh                    只更新網站
#   bash scripts/publish.sh crypto <結果資料夾>  掃描後更新（或 tw）
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'git worktree remove --force "$tmp/prev" 2>/dev/null || true; rm -rf "$tmp"' EXIT
args=(--out "$tmp/out")
if [ $# -ge 2 ]; then args+=(--market "$1" --new "$2"); fi

heads="$(git ls-remote --heads origin deploy)"   # 連不上就在這裡停止，不會用舊資料蓋掉線上版本
if [ -n "$heads" ]; then
  git fetch -q --depth=1 origin deploy
  git worktree add -q --detach "$tmp/prev" FETCH_HEAD
  args+=(--prev "$tmp/prev")
fi
"${PYTHON:-python3}" scanner/publish.py "${args[@]}"

git init -q -b deploy "$tmp/out"
git -C "$tmp/out" add -A -f
git -C "$tmp/out" -c user.name="github-actions[bot]" \
  -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q -m "deploy: ${1:-site} $(date -u +%Y-%m-%dT%H:%MZ)"
git fetch -q "$tmp/out" deploy
git push -q --force origin FETCH_HEAD:refs/heads/deploy
echo "deploy 分支已更新（${1:-site}）"
