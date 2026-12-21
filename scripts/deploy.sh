#!/bin/bash
# 发布到服务器（docs/部署.md）：bash scripts/deploy.sh [提交，默认 origin/main]
# 在临时目录里从提交构建，不带工作区没提交的东西；连接配置从仓库外的 deploy.env 读。
set -euo pipefail
cd "$(dirname "$0")/.."
CONF="${TRAINEE_HUB_HOME:-$HOME/Library/Application Support/trainee-hub}/deploy.env"
[ -f "$CONF" ] || { echo "缺 $CONF：写 DEPLOY_SSH=账号@地址 和 DEPLOY_KEY=私钥路径" >&2; exit 1; }
. "$CONF"
: "${DEPLOY_SSH:?}" "${DEPLOY_KEY:?}"
remote() { ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 "$DEPLOY_SSH" "$@"; }

git fetch -q origin
SHA=$(git rev-parse "${1:-origin/main}^{commit}")
[ "${ALLOW_UNMERGED:-}" = 1 ] || git merge-base --is-ancestor "$SHA" origin/main || { echo "${SHA:0:7} 不在 main 上，不发布" >&2; exit 1; }
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "构建 ${SHA:0:7}"
git archive "$SHA" | tar x -C "$TMP"
(cd "$TMP" && npm ci --silent && npm run --silent build > build.log 2>&1 || { tail -30 build.log >&2; exit 1; }
 npm prune --silent --omit=dev)
echo "上传"
DEST="/srv/trainee-hub/releases/$SHA"
COPYFILE_DISABLE=1 tar cz --no-xattrs -C "$TMP" dist server node_modules deploy package.json |
  remote "set -e; mkdir -p /srv/trainee-hub/releases; rm -rf '$DEST.part'; mkdir '$DEST.part'; tar xz --no-same-owner -C '$DEST.part'; chmod -R u=rwX,go=rX '$DEST.part'; [ -d '$DEST' ] && rm -rf '$DEST.part' || mv '$DEST.part' '$DEST'"
if [ "${SETUP:-}" = 1 ]; then remote "bash '$DEST/deploy/setup.sh'"; fi
remote "bash '$DEST/deploy/activate.sh' '$SHA'"
