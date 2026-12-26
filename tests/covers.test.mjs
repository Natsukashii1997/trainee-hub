// scripts/covers.mjs：拿画出来的像素试，看每种图挑到的铺法和颜色。取图、转格式在 export-projects.test.mjs 里走。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fromBmp, lum, ownerLook, projectLook, toBmp } from '../scripts/covers.mjs';
import { coversFor } from '../scripts/push-covers.mjs';

/** 画一张图：color(x, y) 给出红、绿、蓝，可以带不透明度 */
function paint(w, h, color) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...color(x, y), 255].slice(0, 4), (y * w + x) * 4);
  return { w, h, d };
}
const [WHITE, BLACK, BLUE, GREEN] = [[255, 255, 255], [8, 9, 12], [20, 90, 240], [90, 230, 120]];
const within = (x, y, box) => x >= box[0] && y >= box[1] && x < box[2] && y < box[3];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hueOf = hex => { const [r, g, b] = rgb(hex); return r >= g && r >= b ? '红' : g >= b ? '绿' : '蓝'; };
/** 看得清字：深色底上白字、浅色底上深字，对比度都在 4.5 以上 */
const legible = ({ dark, bg, bg2 }) => [bg, bg2].every(c => (dark ? 1.05 / (lum(rgb(c)) + 0.05) : (lum(rgb(c)) + 0.05) / (lum([11, 27, 43]) + 0.05)) >= 4.5);

test('位图读写：写出去再读回来一样；带透明、从上往下存的（sips 会这么给）也读得对', () => {
  const image = paint(3, 2, (x, y) => [x * 80, y * 200, 7]);
  assert.deepEqual(fromBmp(toBmp(image)), image);
  const b = Buffer.alloc(54 + 8);
  b.writeUInt32LE(54, 10);
  b.writeInt32LE(1, 18);
  b.writeInt32LE(-2, 22);
  b.writeUInt16LE(32, 28);
  b.set([3, 2, 1, 128, 6, 5, 4, 255], 54);
  assert.deepEqual([...fromBmp(b).d], [1, 2, 3, 128, 4, 5, 6, 255]);
});

describe('项目自己的图', () => {
  const look = (...args) => projectLook(paint(...args))[1];

  test('白底的叠在浅色上，黑底的叠在深色上，都整张居中；主色是图里最显眼的那种', () => {
    const mark = [100, 40, 160, 80];
    const light = look(400, 200, (x, y) => (within(x, y, mark) ? BLUE : WHITE));
    assert.deepEqual([light.how, light.dark, light.bg, light.whole, hueOf(light.accent)], ['multiply', false, '#ffffff', true, '蓝']);
    const dark = look(400, 200, (x, y) => (within(x, y, mark) ? GREEN : BLACK));
    assert.deepEqual([dark.how, dark.dark, dark.whole, hueOf(dark.bg)], ['screen', true, true, '绿']);
    assert.ok(legible(light) && legible(dark));
  });

  test('只有一小行彩色字的不算显眼，不拿它染整张卡', () => {
    const line = wide => look(400, 200, (x, y) => (within(x, y, [40, 100, 40 + wide, 104]) ? GREEN : BLACK));
    assert.equal(line(30).bg, '#18222e');
    assert.equal(hueOf(line(120).bg), '绿');
  });

  test('下边颜色匀的淡进底色，太花的切齐；字都看得清', () => {
    const fade = look(400, 200, (x, y) => [40 + x / 8, 60 + y / 10, 150]);
    assert.deepEqual([fade.how, fade.dark, fade.whole], ['fade', true, false]);
    const crisp = look(400, 200, (x, y) => [[230, 60, 160], [30, 20, 60], [20, 90, 120], [120, 40, 200]][(Math.floor(x / 25) + Math.floor(y / 40)) % 4]);
    assert.deepEqual([crisp.how, crisp.dark, crisp.whole], ['crisp', true, false]);
    assert.ok(legible(fade) && legible(crisp));
  });

  test('透明底的裁到内容；圆角外面透明的往里裁一点', () => {
    const [image] = projectLook(paint(400, 300, (x, y) => (within(x, y, [100, 100, 300, 180]) ? BLUE : [0, 0, 0, 0])));
    assert.deepEqual([image.w, image.h], [230, 110]);
    const [round] = projectLook(paint(400, 200, (x, y) => (x + y < 12 ? [0, 0, 0, 0] : BLACK)));
    assert.deepEqual([round.w, round.h, round.d[3]], [388, 188, 255]);
  });
});

describe('作者的头像', () => {
  const look = color => ownerLook(paint(120, 120, color))[1];

  test('四边一个颜色的是标志，用它自己的底色；透明底的给浅底', () => {
    const logo = look((x, y) => (within(x, y, [40, 40, 80, 80]) ? WHITE : [30, 30, 30]));
    assert.deepEqual([logo.how, logo.dark, logo.bg, logo.cut], ['logo', true, '#1e1e1e', false]);
    const clear = look((x, y) => (within(x, y, [30, 30, 90, 90]) ? BLUE : [0, 0, 0, 0]));
    assert.deepEqual([clear.how, clear.dark], ['logo', false]);
    // 半身像：下边是切平的
    assert.equal(look((x, y) => (within(x, y, [30, 40, 90, 120]) ? [20, 20, 20] : WHITE)).cut, true);
  });

  test('照片用它自己的背景色当底，字看得清', () => {
    const scene = base => look((x, y) => base.map((v, i) => v + ((x * (i + 3) + y * 7) % 60)));
    for (const [base, dark] of [[[20, 40, 30], true], [[190, 170, 150], false]]) {
      const photo = scene(base);
      assert.deepEqual([photo.how, photo.dark], ['photo', dark]);
      assert.ok(legible({ ...photo, bg2: photo.accent }));
    }
  });
});

test('传封面：一周内的不重取，规则变了、放久了的重取，没取到的先用旧的，不在精选里的去掉', async () => {
  const now = () => Date.parse('2026-12-26T00:00:00Z');
  const kept = { 'a/new': { rule: 'r', at: '2026-12-25T00:00:00Z', image: 'new' }, 'a/old': { rule: 'r', at: '2026-12-01T00:00:00Z', image: 'old' }, 'a/rule': { rule: 'q', at: '2026-12-25T00:00:00Z', image: 'rule' }, 'a/gone': { rule: 'r', at: '2026-12-25T00:00:00Z', image: 'gone' } };
  const asked = [];
  const { covers, missed, fresh } = await coversFor(['a/new', 'a/old', 'a/rule', 'a/first'], kept, { rule: 'r', now, make: async source => {
    asked.push(source);
    if (source === 'a/old' || source === 'a/first') throw new Error('连不上');
    return { image: `${source} 重取` };
  } });
  assert.deepEqual(asked, ['a/old', 'a/rule', 'a/first']);
  assert.deepEqual(Object.fromEntries(Object.entries(covers).map(([k, v]) => [k, v.image])), { 'a/new': 'new', 'a/old': 'old', 'a/rule': 'a/rule 重取' });
  assert.deepEqual([missed.length, fresh], [2, 1]);
});
