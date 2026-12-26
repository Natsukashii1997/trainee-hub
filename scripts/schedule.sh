#!/bin/bash
# Mac 上的 launchd 定时任务（docs/部署.md）：
#   bash scripts/schedule.sh projects|covers|backup|ai install|uninstall|status
# projects：每天把 GitHub 项目数据传到服务器（#125，常浩 2026-12-21 同意装）；backup：每天把数据库备份拉到 Mac（#134）。
# covers：给服务器上的精选做封面图，一天几次，没有要做的就看一眼（#216）。
# ai：AI 助手常驻，接线上平台（#134，常浩 2026-12-22 同意装）。
# 都是本机常驻配置，装之前要常浩同意。直接启动 node，不经过 shell：launchd 起的 shell 读不了「文稿」目录（全局坑 G-05）。
set -euo pipefail
JOB=${1:-}
case "$JOB" in
  projects) ARGS=(scripts/export-projects.mjs --server); HOURS="9 19 21 23"; MINUTE=10 ;;
  covers) ARGS=(scripts/push-covers.mjs); HOURS="9 11 13 15 17 19 20 21 22 23"; MINUTE=25 ;;
  # 服务器 03:30 备份；一天试两次，当天拉过就跳过
  backup) ARGS=(scripts/pull-backup.mjs); HOURS="10 20"; MINUTE=20 ;;
  # 一直开着，退出了隔 30 秒再拉起；要找得到 node、claude、codex
  ai) ARGS=(scripts/ai-online.mjs); HOURS=""; MINUTE="" ;;
  *) echo "用法：bash scripts/schedule.sh projects|covers|backup|ai install|uninstall|status" >&2; exit 2 ;;
esac
LABEL=cn.trainee-hub.$JOB
# 总是指向主目录，在工作树里装也一样
ROOT=$(cd "$(dirname "$0")" && dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Application Support/trainee-hub/logs/$JOB.log"
DOMAIN="gui/$(id -u)"

remove() {
  launchctl bootout "$DOMAIN/$LABEL" 2> /dev/null || true
  # bootout 返回时可能还没卸完，马上再装会报错：等它真的不在了
  for _ in $(seq 20); do launchctl print "$DOMAIN/$LABEL" > /dev/null 2>&1 || break; sleep 0.5; done
}

case "${2:-}" in
  install)
    [ -f "$ROOT/${ARGS[0]}" ] || { echo "主目录 $ROOT 里没有 ${ARGS[0]}，先拉齐 main" >&2; exit 1; }
    [ "$JOB" != ai ] || node "$ROOT/${ARGS[0]}" --check || { echo "先按 docs/AI助手.md 放好密钥，没有安装" >&2; exit 1; }
    mkdir -p "$(dirname "$LOG")" "$(dirname "$PLIST")"
    RUN_PATH=/usr/bin:/bin
    if [ "$JOB" = ai ]; then
      WHEN="<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>30</integer>"
      RUN_PATH="$(dirname "$(command -v node)"):/opt/homebrew/bin:/usr/sbin:$RUN_PATH"
    else
      TIMES=""
      for h in $HOURS; do TIMES="$TIMES<dict><key>Hour</key><integer>$h</integer><key>Minute</key><integer>$MINUTE</integer></dict>"; done
      WHEN="<key>StartCalendarInterval</key><array>$TIMES</array>"
    fi
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$RUN_PATH</string></dict>
  <key>ProgramArguments</key>
  <array><string>$(command -v node)</string>$(printf '<string>%s</string>' "${ARGS[@]}")</array>
  $WHEN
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
    echo "用法：bash scripts/schedule.sh projects|covers|backup|ai install|uninstall|status" >&2
    exit 2
    ;;
esac
