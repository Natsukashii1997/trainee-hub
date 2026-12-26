#!/bin/bash
# 服务器第一次装（以 root 运行，可以重复跑）：PostgreSQL、系统账号、目录、服务和定时备份。不含密钥，不改 Caddy。
set -euo pipefail
cd "$(dirname "$0")"
[ -x /opt/node24/bin/node ] || { echo "缺 /opt/node24（Node 24）" >&2; exit 1; }
command -v psql > /dev/null || { apt-get update -q; DEBIAN_FRONTEND=noninteractive apt-get install -yq postgresql-16; }
id trainee_hub > /dev/null 2>&1 || useradd --system --home-dir /srv/trainee-hub --shell /usr/sbin/nologin trainee_hub
# 数据库账号和系统账号同名，走本机套接字认身份（Ubuntu 默认的 peer），不用密码
as_pg() { (cd / && runuser -u postgres -- psql -v ON_ERROR_STOP=1 -XAtq "$@"); }
[ "$(as_pg -c "select 1 from pg_roles where rolname = 'trainee_hub'")" = 1 ] || as_pg -c 'create role trainee_hub login'
[ "$(as_pg -c "select 1 from pg_database where datname = 'trainee_hub'")" = 1 ] || as_pg -c 'create database trainee_hub owner trainee_hub'
as_pg -c 'revoke connect on database trainee_hub from public'
mkdir -p /srv/trainee-hub/releases /srv/trainee-hub/shared /etc/trainee-hub
if [ ! -e /etc/trainee-hub/env ]; then
  (umask 077; echo 'DATABASE_URL=postgresql://trainee_hub@%2Fvar%2Frun%2Fpostgresql/trainee_hub' > /etc/trainee-hub/env)
fi
chmod 600 /etc/trainee-hub/env
install -m 644 trainee-hub.service trainee-hub-backup.service trainee-hub-backup.timer trainee-hub-projects.service trainee-hub-projects.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q trainee-hub
systemctl enable -q --now trainee-hub-backup.timer # 不带 --now 要等下次开机才开始计时
# 第一次装时还没有切到带取数程序的版本，头一轮会失败，15 分钟后自己接着跑
systemctl enable -q --now trainee-hub-projects.timer
echo "服务器准备好了"
