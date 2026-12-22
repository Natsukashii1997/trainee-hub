// scripts/go-live.sh：用假的 ssh、curl、git、sleep 跑，不连服务器。看的是出错时公网入口有没有关回去、有没有说实话。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/go-live.sh', import.meta.url));

/** 文件 open 在，就是公网开着；fail 是哪一步出错 */
async function run(t, action, { open = false, fail = '', signal = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'go-live-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'deploy.env'), 'DEPLOY_SSH=root@server\nDEPLOY_KEY=/dev/null\n');
  if (open) writeFileSync(join(dir, 'open'), '');
  const fake = (name, body) => { writeFileSync(join(dir, 'bin', name), `#!/bin/bash\n${body}\n`); chmodSync(join(dir, 'bin', name), 0o755); };
  fake('git', 'echo 0123456789abcdef0123456789abcdef01234567');
  fake('sleep', signal ? 'kill -INT $PPID' : ':');
  fake('curl', fail === 'page' || signal ? 'exit 7' : `echo '{"ok":true}'`);
  fake('ssh', `cmd="\${@: -1}"
case "$cmd" in
  "[ -e "*) [ "${fail}" = connect ] && exit 255; [ -e "${dir}/open" ] && echo 开着 || echo 关着 ;;
  0123456789abcdef*) cat > /dev/null; [ "${fail}" = check ] && exit 1; exit 0 ;;
  "rm -f /etc/caddy/sites/public.caddy && systemctl reload caddy") [ "${fail}" = close ] && exit 255; rm -f "${dir}/open" ;;
  "cp /srv"*) touch "${dir}/open"; [ "${fail}" = reload ] || [ "${fail}" = close ] && exit 1; exit 0 ;;
  *) exit 99 ;;
esac`);
  const child = spawn('/bin/bash', [SCRIPT, action], { env: { ...process.env, PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, TRAINEE_HUB_HOME: dir } });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const code = await new Promise(resolve => child.on('close', resolve));
  return { code, out, open: existsSync(join(dir, 'open')) };
}

test('打开：检查全过、页面能打开才留着', async t => {
  const r = await run(t, 'open');
  assert.deepEqual([r.code, r.open], [0, true]);
  assert.match(r.out, /公网能打开/);
});

test('打开没成：重载失败、页面打不开、中途取消，都关回去', async t => {
  for (const how of [{ fail: 'reload' }, { fail: 'page' }, { signal: true }]) {
    const r = await run(t, 'open', how);
    assert.notEqual(r.code, 0, JSON.stringify(how));
    assert.equal(r.open, false, JSON.stringify(how));
    assert.match(r.out, /已关回去/);
  }
});

test('关不掉就明说公网可能还开着，不说关了', async t => {
  for (const [action, open] of [['open', false], ['close', true]]) {
    const r = await run(t, action, { open, fail: 'close' });
    assert.notEqual(r.code, 0);
    assert.match(r.out, /公网可能还开着/);
    assert.doesNotMatch(r.out, /已关/);
  }
});

test('检查没过、连不上服务器时不动入口，并照实说现在是开是关', async t => {
  const checked = await run(t, 'check', { open: true, fail: 'check' });
  assert.deepEqual([checked.code, checked.open], [1, true]);
  assert.match(checked.out, /公网现在开着/);
  const refused = await run(t, 'open', { fail: 'check' });
  assert.deepEqual([refused.code, refused.open], [1, false]);
  assert.match((await run(t, 'check', { fail: 'connect' })).out, /连不上服务器/);
  const again = await run(t, 'open', { open: true });
  assert.deepEqual([again.code, again.open], [0, true]);
  assert.match(again.out, /没有改动/);
  const broken = await run(t, 'open', { open: true, fail: 'page' });
  assert.deepEqual([broken.code, broken.open], [1, true]);
  assert.match(broken.out, /页面打不开/);
});

test('只检查：全过也不打开', async t => {
  const r = await run(t, 'check');
  assert.deepEqual([r.code, r.open], [0, false]);
  assert.match(r.out, /检查全过/);
});
