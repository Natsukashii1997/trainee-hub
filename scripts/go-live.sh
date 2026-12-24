#!/bin/bash
# 开公网、关公网（docs/部署.md「备案通过后怎么开」，issue #134）：
#   bash scripts/go-live.sh check   只检查，什么都不改；随时能跑
#   bash scripts/go-live.sh open    检查全过才打开；证书拿不到、页面打不开、中途断网或取消，都自动关回去
#   bash scripts/go-live.sh close   关掉，回到只有 SSH 隧道能看
set -euo pipefail
cd "$(dirname "$0")/.."
ACTION=${1:-}
[[ $ACTION == check || $ACTION == open || $ACTION == close ]] || { echo "用法：bash scripts/go-live.sh check|open|close" >&2; exit 2; }
DOMAIN=natsukashii.cn
CONF="${TRAINEE_HUB_HOME:-$HOME/Library/Application Support/trainee-hub}/deploy.env"
. "$CONF"
: "${DEPLOY_SSH:?}" "${DEPLOY_KEY:?}"
remote() { ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 "$DEPLOY_SSH" "$@"; }

close() { remote 'rm -f /etc/caddy/sites/public.caddy && systemctl reload caddy'; }
STILL_OPEN="没关成，公网可能还开着：连得上服务器后重跑 bash scripts/go-live.sh close"
if [ "$ACTION" = close ]; then
  close || { echo "$STILL_OPEN" >&2; exit 1; }
  echo "已关闭公网入口"
  exit 0
fi

# 从自己电脑上访问才算数：云厂商的防火墙没放行 443 也算打不开
reachable() { curl -fs -m 5 --noproxy '*' "https://$DOMAIN/api/health" | grep -q '"ok":true'; }

# 文件在、或者 443 还在监听（文件删了但没重载成），都算开着
STATE=$(remote '[ -e /etc/caddy/sites/public.caddy ] || [ -n "$(ss -ltnH "sport = :443")" ] && echo 开着 || echo 关着') || { echo "连不上服务器，什么都没查、没改" >&2; exit 1; }
echo "公网现在$STATE"
if [ "$ACTION$STATE" = open开着 ]; then
  reachable && { echo "本来就开着，页面能打开，没有改动"; exit 0; }
  echo "入口开着，但页面打不开。没有改动；要重来就先跑 bash scripts/go-live.sh close" >&2
  exit 1
fi
git fetch -q origin
LATEST=$(git rev-parse origin/main)

# 在服务器上查；只报环境变量在不在、对不对，不显示内容
if ! remote bash -s -- "$DOMAIN" "${DEPLOY_SSH#*@}" "$LATEST" <<'REMOTE'
set -uo pipefail
DOMAIN=$1 IP=$2 LATEST=$3 BAD=0
CURRENT=/srv/trainee-hub/current
ok() { echo "✅ $1"; }
no() { echo "❌ $1"; BAD=1; }
is() { if eval "$2"; then ok "$1"; else no "$1${3:+：$3}"; fi; }

set -a; . /etc/trainee-hub/env; set +a
for h in "$DOMAIN" "www.$DOMAIN"; do
  got=$(getent ahostsv4 "$h" | awk '{print $1}' | sort -u | paste -sd, -)
  is "域名 $h 指向这台服务器" '[ "$got" = "$IP" ]' "现在是 ${got:-没有解析}"
done
RUNNING=$(basename "$(readlink "$CURRENT")")
is "线上是最新的 main（${LATEST:0:7}）" '[ "$RUNNING" = "$LATEST" ]' "线上是 ${RUNNING:0:7}，先跑 scripts/deploy.sh"
is "没开演示模式" '[ -z "${TRAINEE_HUB_DEMO:-}" ]'
is "PUBLIC_ORIGIN 是 https://$DOMAIN" '[ "${PUBLIC_ORIGIN:-}" = "https://$DOMAIN" ]' "没填或不对"
is "FEISHU_REDIRECT_URI 是正式回调地址" '[ "${FEISHU_REDIRECT_URI:-}" = "https://$DOMAIN/api/v4/auth/feishu/callback" ]' "没填或不对"
for k in FEISHU_APP_ID FEISHU_APP_SECRET FEISHU_TENANT_KEY FEISHU_ADMIN_OPEN_IDS FEISHU_WIKI_SPACE_ID FEISHU_WIKI_SKIP; do is "$k" '[ -n "${!k:-}" ]' "没填"; done
is "后端健康" 'curl -fs -m 5 http://127.0.0.1:5325/api/health | grep -q "\"ok\":true"'
is "后端用的是现在的环境变量" '[ "$(stat -c %Y /etc/trainee-hub/env)" -le "$(date -d "$(systemctl show -p ActiveEnterTimestamp --value trainee-hub)" +%s)" ]' "改过 env 还没重启 trainee-hub"
is "两天内有每日备份" '[ -n "$(find /var/backups/trainee-hub -name "daily-*.dump" -mmin -2880 | head -1)" ]'
# 备案号写在 web/src/v4/site.ts（常浩 2026-12-24 定放首页底部）
grep -rqE "ICP备[0-9]+号" "$CURRENT/dist" && ok "页面里有备案号" || echo "⚠️ 页面里没有备案号（不拦，见 docs/部署.md）"
is "代理配置是最新的" 'cmp -s "$CURRENT/deploy/Caddyfile" /etc/caddy/Caddyfile'
# 拿一份副本连同对外的那份一起校验，不碰正在用的配置
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cp "$CURRENT/deploy/public.caddy" "$T/"
sed "s#/etc/caddy/sites/#$T/#" "$CURRENT/deploy/Caddyfile" > "$T/Caddyfile"
caddy validate --adapter caddyfile --config "$T/Caddyfile" > "$T/log" 2>&1; VALID=$?
is "对外的代理配置能用" '[ $VALID = 0 ]' "$(tail -1 "$T/log")"
exit $BAD
REMOTE
then
  echo "还有没准备好的；这次没有改动公网入口" >&2
  exit 1
fi
[ "$ACTION" = open ] || { echo "检查全过"; exit 0; }

# 从这里到确认能打开之前，怎么退出都先关回去
trap 'trap "" INT TERM HUP; if close; then echo "已关回去" >&2; else echo "$STILL_OPEN" >&2; fi' EXIT
trap 'exit 130' INT TERM
remote 'cp /srv/trainee-hub/current/deploy/public.caddy /etc/caddy/sites/ && systemctl reload caddy'
echo "已打开，等证书（最多两分钟）"
for _ in $(seq 24); do
  if reachable; then
    trap - EXIT
    echo "公网能打开：https://$DOMAIN/v4"
    exit 0
  fi
  sleep 5
done
echo "两分钟内没打开。先看阿里云防火墙有没有放行 443，再在服务器上看 journalctl -u caddy" >&2
exit 1
