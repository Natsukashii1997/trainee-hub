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
