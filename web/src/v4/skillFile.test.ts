// @vitest-environment node
// 变量语法和 Skill 包读取（issue #116）。ZIP 用系统 zip 命令压真的，另用自己的 makeZip 打包后交给系统 unzip 和后端校验。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { zipProblem } from '../../../server/src/v4/skillPackage';
import { makeZip, needsOf, readDetails, readHead, readSkill, zipFolder } from './skillFile';
import { applyIdeas, fill, variablesOf } from './variables';

let dir: string;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'skill-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('变量：单行、多行、必填；同名合一；填的内容不会再被替换', () => {
  const text = '分析{{对象}}在{{ 时间 | textarea:required }}的表现，{{对象:required}}；{{ }}和{x}不是变量。';
  expect(variablesOf(text)).toEqual([{ name: '对象', multiline: false, required: true }, { name: '时间', multiline: true, required: true }]);
  expect(fill(text, { 对象: '{{时间}}$&', 时间: '本周' })).toBe('分析{{时间}}$&在本周的表现，{{时间}}$&；{{ }}和{x}不是变量。');
  expect(fill('{{没填}}。', {})).toBe('。');
});

test('变量类型：下拉、日期、数字；两种选项写法都认；不认识的类型和没选项的下拉当单行', () => {
  const text = '{{语气 | select:正式,活泼、 简短}} {{渠道 | select:options=["公众号","小红书"]:required}} {{哪天 | date}} {{字数 | number:required}} {{别的 | color}} {{空的 | select}}';
  expect(variablesOf(text)).toEqual([
    { name: '语气', multiline: false, required: false, options: ['正式', '活泼', '简短'] },
    { name: '渠道', multiline: false, required: true, options: ['公众号', '小红书'] },
    { name: '哪天', multiline: false, required: false, kind: 'date' },
    { name: '字数', multiline: false, required: true, kind: 'number' },
    { name: '别的', multiline: false, required: false },
    { name: '空的', multiline: false, required: false },
  ]);
  expect(fill('{{渠道 | select:options=["公众号","小红书"]}}发{{字数 | number}}字', { 渠道: '小红书', 字数: '300' })).toBe('小红书发300字');
  // 列表上「能填表」由后端 SQL 判断，两边对「哪些算变量」要一致
  const sql = readFileSync(join(__dirname, '../../../server/src/v4/resources.ts'), 'utf8').match(/~ '([^']*\[\^\{\}[^']*)'/)?.[1].replace(/\\\\/g, '\\');
  expect(sql).toBeTruthy();
  for (const s of [text, '{{a}}', '{{ }}', '{x}', '{{|a}}', '没有']) expect(new RegExp(sql!).test(s)).toBe(variablesOf(s).length > 0);
});

test('套用 AI 建议：长的先换，出现几次换几次，已经是变量的不动；换出来的能认回来', () => {
  const idea = (text: string, name: string, multiline = false, required = false) => ({ text, name, multiline, required });
  const out = applyIdeas('分析第三季度报告，第三季度{{第三季度}}，附：材料', [idea('第三季度', '时间', false, true), idea('第三季度报告', '报告'), idea('材料', '材料', true, true)]);
  expect(out).toBe('分析{{报告}}，{{时间 | text:required}}{{第三季度}}，附：{{材料 | textarea:required}}');
  expect(variablesOf(out).map(v => [v.name, v.multiline, v.required])).toEqual([['报告', false, false], ['时间', false, true], ['第三季度', false, false], ['材料', true, true]]);
});

test('从脚本认依赖：标准库、自己包里的模块、注释里的命令不算', async () => {
  expect(needsOf('a.py', 'import os\nimport pandas as pd\nfrom openpyxl.styles import Font\n')).toEqual(['pandas', 'openpyxl']);
  expect(needsOf('a.mjs', "import fs from 'node:fs';\nimport x from '@scope/pkg/sub';\nimport './own.js';\nconst y = require('lodash/get');")).toEqual(['@scope/pkg', 'lodash']);
  expect(needsOf('a.sh', '# curl 不算\ncat a | jq .x && ffmpeg -i a')).toEqual(['jq', 'ffmpeg']);
  const text = (s: string) => new TextEncoder().encode(s);
  const zip = makeZip('a', [{ path: 'a/SKILL.md', data: text('正文') }, { path: 'a/scripts/run.py', data: text('import helper\nimport requests\n') }, { path: 'a/scripts/helper.py', data: text('import json\n') }]);
  expect(await readDetails(zip)).toEqual({ skill: '正文', needs: ['requests'] });
});

test('读系统 zip 压出来的包：压缩过的 SKILL.md 能读；系统杂文件不列；取最外层那份', async () => {
  mkdirSync(join(dir, 'weekly/examples/old'), { recursive: true });
  writeFileSync(join(dir, 'weekly/SKILL.md'), `---\nname: weekly\ndescription: >-\n  写周报，\n  分三段\nallowed-tools:\n  - Read\n  - Bash(git log *)\n---\n${'正文 '.repeat(500)}`);
  writeFileSync(join(dir, 'weekly/examples/old/SKILL.md'), '---\nname: 旧的\n---');
  writeFileSync(join(dir, 'weekly/.DS_Store'), 'x');
  execFileSync('zip', ['-qr', 'weekly.zip', 'weekly'], { cwd: dir });
  const info = await readSkill(new Blob([readFileSync(join(dir, 'weekly.zip'))]));
  expect(info).toEqual({ name: 'weekly', description: '写周报， 分三段', tools: ['Read', 'Bash(git log *)'], files: ['weekly/SKILL.md', 'weekly/examples/old/SKILL.md'] });
});

test('头部写法：引号、逗号分隔、没有头部', () => {
  expect(readHead('\uFEFF---\r\nname: "a b"\r\ndescription: \'含: 冒号\'\r\nallowed-tools: Read, Write\r\n---\r\n')).toEqual({ name: 'a b', description: '含: 冒号', tools: ['Read', 'Write'] });
  expect(readHead('# 没有头部')).toEqual({ name: '', description: '', tools: [] });
});

test('读不了的包给中文原因', async () => {
  await expect(readSkill(new Blob(['不是 zip']))).rejects.toThrow('不是完整的 ZIP');
  await expect(readSkill(makeZip('a', [{ path: 'readme.md', data: new Uint8Array(3) }]))).rejects.toThrow('包里没有 SKILL.md');
  const broken = new Uint8Array(await makeZip('a', [{ path: 'SKILL.md', data: new Uint8Array(3) }]).arrayBuffer());
  broken[8] = 8; // 说是压缩过的，其实不是
  broken[broken.length - 22 - 54 + 10] = 8;
  await expect(readSkill(new Blob([broken]))).rejects.toThrow('ZIP 损坏');
});

/** 仿浏览器拖进来的文件夹：readEntries 每次最多给 100 个，给完返回空 */
const folder = (path: string, children: unknown[]) => ({
  isDirectory: true, name: path.split('/').pop(), fullPath: path,
  createReader: () => { let at = 0; return { readEntries: (ok: (e: unknown[]) => void) => { ok(children.slice(at, at + 100)); at += 100; } }; },
});
const leaf = (path: string, text: string) => ({ isDirectory: false, fullPath: path, file: (ok: (f: File) => void) => ok(new File([text], 'f')) });

test('拖文件夹：打成的 ZIP 系统能解、后端认、内容一致；跳过杂文件；太大就停', async () => {
  const many = Array.from({ length: 150 }, (_, i) => leaf(`/周报/refs/${i}.md`, `第 ${i} 篇`));
  const dropped = folder('/周报', [leaf('/周报/SKILL.md', '---\nname: 周报\n---'), leaf('/周报/.DS_Store', 'x'), folder('/周报/.git', [leaf('/周报/.git/HEAD', 'x')]), folder('/周报/refs', many)]) as unknown as FileSystemDirectoryEntry;
  const zip = await zipFolder(dropped, 1024 * 1024);
  expect(zip.name).toBe('周报.zip');
  const bytes = Buffer.from(await zip.arrayBuffer());
  expect(zipProblem(bytes)).toBeNull();
  const info = await readSkill(zip);
  expect(info.name).toBe('周报');
  expect(info.files).toHaveLength(151);
  writeFileSync(join(dir, 'made.zip'), bytes);
  // -t 会逐个核对校验值
  expect(execFileSync('unzip', ['-t', join(dir, 'made.zip')]).toString()).toContain('No errors detected');
  await expect(zipFolder(dropped, 100)).rejects.toThrow('超过了上传上限');
});
