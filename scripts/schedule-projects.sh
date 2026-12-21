#!/bin/bash
# 每天把 GitHub 项目数据传到服务器的 launchd 任务（issue #125，docs/部署.md「GitHub 项目数据」）：
#   bash scripts/schedule-projects.sh install | uninstall | status
# 本机常驻配置，常浩 2026-12-21 同意装。直接启动 node，不经过 shell：launchd 起的 shell 读不了「文稿」目录（全局坑 G-05）。
set -euo pipefail
LABEL=cn.trainee-hub.projects
# 总是指向主目录，在工作树里装也一样
ROOT=$(cd "$(dirname "$0")" && dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Application Support/trainee-hub/logs/projects.log"
DOMAIN="gui/$(id -u)"

remove() {
  launchctl bootout "$DOMAIN/$LABEL" 2> /dev/null || true
  # bootout 返回时可能还没卸完，马上再装会报错：等它真的不在了
  for _ in $(seq 20); do launchctl print "$DOMAIN/$LABEL" > /dev/null 2>&1 || break; sleep 0.5; done
}

case "${1:-}" in
  install)
    [ -f "$ROOT/scripts/export-projects.mjs" ] || { echo "主目录 $ROOT 里没有 scripts/export-projects.mjs，先拉齐 main" >&2; exit 1; }
    mkdir -p "$(dirname "$LOG")" "$(dirname "$PLIST")"
    TIMES=""
    for h in 9 19 21 23; do TIMES="$TIMES<dict><key>Hour</key><integer>$h</integer><key>Minute</key><integer>10</integer></dict>"; done
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/usr/bin:/bin</string></dict>
  <key>ProgramArguments</key>
  <array><string>$(command -v node)</string><string>scripts/export-projects.mjs</string><string>--server</string></array>
  <key>StartCalendarInterval</key><array>$TIMES</array>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
    plutil -lint -s "$PLIST"
    remove
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "已安装：$PLIST"
    ;;
  uninstall)
    remove
    rm -f "$PLIST"
    echo "已卸载 $LABEL"
    ;;
  status)
    launchctl print "$DOMAIN/$LABEL" 2> /dev/null | grep -E '^\s(state|runs|last exit code) =' || echo "没有安装"
    [ ! -f "$LOG" ] || tail -4 "$LOG"
    ;;
  *)
    echo "用法：bash scripts/schedule-projects.sh install | uninstall | status" >&2
    exit 2
    ;;
esac
