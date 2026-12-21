#!/bin/bash
# 备份数据库（在服务器上以 root 运行）：backup.sh <daily|release>
# 存到 /var/backups/trainee-hub，每一类留最新 14 份；先写临时文件，能读出目录才算数。
set -euo pipefail
KIND=${1:?用法：backup.sh daily 或 release}
[[ $KIND == daily || $KIND == release ]] || { echo "只支持 daily、release" >&2; exit 2; }
DIR=/var/backups/trainee-hub
umask 077
cd /
mkdir -p "$DIR"
OUT="$DIR/$KIND-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$OUT.tmp"' EXIT
runuser -u postgres -- pg_dump --format=custom trainee_hub > "$OUT.tmp"
pg_restore --list "$OUT.tmp" > /dev/null
mv "$OUT.tmp" "$OUT"
find "$DIR" -maxdepth 1 -name "$KIND-*.dump" | sort -r | tail -n +15 | xargs -r rm -f
echo "$OUT"
