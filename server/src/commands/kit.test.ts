import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { linkError } from './kit.ts';

describe('成果与日志链接来源校验', () => {
  it('接受飞书主域、子域、larksuite 和 GitHub', () => {
    for (const url of [
      'https://feishu.cn/docx/demo',
      'https://example.feishu.cn/docx/demo',
      'https://larksuite.com/docx/demo',
      'https://tenant.larksuite.com/docx/demo',
      'https://github.com/example/repo',
      'https://www.github.com/example/repo',
    ]) assert.equal(linkError(url), null, url);
  });

  it('接受大写 HTTPS 和标准端口，拒绝非标准端口', () => {
    assert.equal(linkError('HTTPS://github.com/example/repo'), null);
    assert.equal(linkError('https://github.com:443/example/repo'), null);
    assert.equal(linkError('https://tenant.feishu.cn:443/docx/demo'), null);
    assert.equal(linkError('https://github.com:8443/example/repo'), '成果链接不能带端口号');
    assert.equal(linkError('https://tenant.feishu.cn:9443/docx/demo', 'log'), '日志链接不能带端口号');
  });

  it('拒绝 HTTP、伪装域名、凭据和格式错误', () => {
    for (const url of [
      'http://feishu.cn/docx/demo',
      'https://evilfeishu.cn/docx/demo',
      'https://feishu.cn.evil.com/docx/demo',
      'https://user:pass@feishu.cn/docx/demo',
      '这不是链接',
    ]) assert.match(linkError(url) ?? '', /链接/ , url);
  });

  it('日志链接只接受飞书，不接受 GitHub', () => {
    assert.equal(linkError('https://example.feishu.cn/docx/log', 'log'), null);
    assert.match(linkError('https://github.com/example/repo', 'log') ?? '', /日志链接只接受飞书/);
  });
});
