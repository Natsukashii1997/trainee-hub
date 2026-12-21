#!/bin/bash
# 切到一个已上传的版本（在服务器上以 root 运行，由 scripts/deploy.sh 调）：activate.sh <提交全号>
# 备份库 → 迁移 → 切换 → 重启 → 健康检查；检查不过就切回上一版。迁移只往前走，退回只退代码，要退数据用备份（docs/部署.md）。
set -euo pipefail
SHA=${1:?用法：activate.sh 提交全号}
ROOT=/srv/trainee-hub
NEW="$ROOT/releases/$SHA"
[ -f "$NEW/dist/index.html" ] || { echo "没有这个版本：$SHA" >&2; exit 1; }
PREV=$(readlink "$ROOT/current" || true)
healthy() {
  for _ in $(seq 1 20); do
    curl -fs -m 3 http://127.0.0.1:5325/api/health | grep -q '"ok":true' && return 0
    sleep 1
  done
  return 1
}
switch() { ln -sfn "$1" "$ROOT/current.new" && mv -T "$ROOT/current.new" "$ROOT/current" && systemctl restart trainee-hub; }

echo "备份：$(bash "$NEW/deploy/backup.sh" release)"
(cd "$NEW" && set -a && . /etc/trainee-hub/env && set +a && runuser -u trainee_hub -- /opt/node24/bin/node server/src/migrate.ts)
if switch "$NEW" && healthy; then
  echo "已切到 ${SHA:0:7}"
  # 旧版本留最新 5 个，当前版本不删
  ls -1dt "$ROOT"/releases/*/ | tail -n +6 | while read -r d; do [ "${d%/}" = "$NEW" ] || rm -rf "$d"; done
  exit 0
fi
echo "新版本健康检查没过，最近的日志：" >&2
journalctl -u trainee-hub -n 15 --no-pager >&2
if [ -n "$PREV" ] && [ "$PREV" != "$NEW" ]; then
  switch "$PREV" && healthy && echo "已退回 $(basename "$PREV")" >&2
fi
exit 1
