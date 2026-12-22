#!/bin/bash
# 开公网、关公网（docs/部署.md「备案通过后怎么开」，issue #134）：
#   bash scripts/go-live.sh check   只检查，什么都不改；随时能跑
#   bash scripts/go-live.sh open    检查全过才打开，证书拿不到或页面打不开就自动关回去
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
if [ "$ACTION" = close ]; then
  close
  echo "已关闭公网入口"
  exit 0
fi

# 在服务器上查；只报环境变量在不在、对不对，不显示内容
if ! remote bash -s -- "$DOMAIN" "${DEPLOY_SSH#*@}" <<'REMOTE'
set -uo pipefail
DOMAIN=$1 IP=$2 BAD=0
CURRENT=/srv/trainee-hub/current
ok() { echo "✅ $1"; }
no() { echo "❌ $1"; BAD=1; }
is() { if eval "$2"; then ok "$1"; else no "$1${3:+：$3}"; fi; }

set -a; . /etc/trainee-hub/env; set +a
for h in "$DOMAIN" "www.$DOMAIN"; do
  got=$(getent ahostsv4 "$h" | awk '{print $1}' | sort -u | paste -sd, -)
  is "域名 $h 指向这台服务器" '[ "$got" = "$IP" ]' "现在是 ${got:-没有解析}"
done
is "没开演示模式" '[ -z "${TRAINEE_HUB_DEMO:-}" ]'
is "PUBLIC_ORIGIN 是 https://$DOMAIN" '[ "${PUBLIC_ORIGIN:-}" = "https://$DOMAIN" ]' "没填或不对"
is "FEISHU_REDIRECT_URI 是正式回调地址" '[ "${FEISHU_REDIRECT_URI:-}" = "https://$DOMAIN/api/v4/auth/feishu/callback" ]' "没填或不对"
for k in FEISHU_APP_ID FEISHU_APP_SECRET FEISHU_TENANT_KEY FEISHU_ADMIN_OPEN_IDS FEISHU_WIKI_SPACE_ID FEISHU_WIKI_SKIP; do is "$k" '[ -n "${!k:-}" ]' "没填"; done
is "后端健康" 'curl -fs -m 5 http://127.0.0.1:5325/api/health | grep -q "\"ok\":true"'
is "后端用的是现在的环境变量" '[ "$(stat -c %Y /etc/trainee-hub/env)" -le "$(date -d "$(systemctl show -p ActiveEnterTimestamp --value trainee-hub)" +%s)" ]' "改过 env 还没重启 trainee-hub"
is "两天内有备份" '[ -n "$(find /var/backups/trainee-hub -name "*.dump" -mmin -2880 | head -1)" ]'
# 常浩 2026-12-22 定首页先不放备案号，所以只提醒、不拦
grep -rqE "ICP备[0-9]+号" "$CURRENT/dist" && ok "页面里有备案号" || echo "⚠️ 页面里没有备案号（不拦，见 docs/部署.md）"
is "代理配置是最新的" 'cmp -s "$CURRENT/deploy/Caddyfile" /etc/caddy/Caddyfile'
# 拿一份副本连同对外的那份一起校验，不碰正在用的配置
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cp "$CURRENT/deploy/public.caddy" "$T/"
sed "s#/etc/caddy/sites/#$T/#" "$CURRENT/deploy/Caddyfile" > "$T/Caddyfile"
is "对外的代理配置能用" 'caddy validate --adapter caddyfile --config "$T/Caddyfile" > "$T/log" 2>&1' "$(tail -1 "$T/log" 2> /dev/null)"
exit $BAD
REMOTE
then
  echo "还有没准备好的，公网没有打开" >&2
  exit 1
fi
[ "$ACTION" = open ] || { echo "都准备好了，可以打开"; exit 0; }

remote 'cp /srv/trainee-hub/current/deploy/public.caddy /etc/caddy/sites/ && systemctl reload caddy'
echo "已打开，等证书（最多两分钟）"
for _ in $(seq 24); do
  # 从自己电脑上访问才算数：云厂商的防火墙没放行 443 也会卡在这里
  if curl -fs -m 5 --noproxy '*' "https://$DOMAIN/api/health" | grep -q '"ok":true'; then
    echo "公网能打开：https://$DOMAIN/v4"
    exit 0
  fi
  sleep 5
done
close
echo "两分钟内没打开，已关回去。先看阿里云防火墙有没有放行 443，再在服务器上看 journalctl -u caddy" >&2
exit 1
