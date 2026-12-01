// 服务端工作日推算单元测试（issue #21）：跨周末、跨国庆长假、调休周末、负偏移、北京时间零点前后边界、跨部署时区一致性。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { describe, test } from 'node:test';
import {
  addDays, addWorkdays, atBj, bjHm, bjYmd, calendarEntry, daysBetween, isValidIsoWithTz, isValidMonth, isValidYmd,
  isWorkday, mondayOf, rollToWorkday, SAMPLE_WORKDAY_CALENDAR, shiftWorkdays, weekdayOf, workdaysBetween,
} from './workday.ts';

const CAL = SAMPLE_WORKDAY_CALENDAR;

describe('服务端工作日推算（北京时间）', () => {
  test('默认周一到周五是工作日、周末休息；法定假期休息、调休周末算工作日', () => {
    assert.equal(isWorkday('2026-11-05', CAL), true);  // 周四
    assert.equal(isWorkday('2026-11-06', CAL), true);  // 周五
    assert.equal(isWorkday('2026-11-07', CAL), false); // 周六
    assert.equal(isWorkday('2026-11-08', CAL), false); // 周日
    assert.equal(isWorkday('2026-09-25', CAL), false); // 中秋节（周五）
    assert.equal(isWorkday('2026-09-27', CAL), true);  // 国庆调休（周日）
    assert.equal(isWorkday('2026-10-01', CAL), false); // 国庆节（周四）
    assert.equal(isWorkday('2026-10-05', CAL), false); // 国庆节（周一）
    assert.equal(isWorkday('2026-10-07', CAL), false); // 国庆节（周三）
    assert.equal(isWorkday('2026-10-08', CAL), true);  // 节后周四
    assert.equal(isWorkday('2026-10-10', CAL), true);  // 国庆调休（周六）
    assert.equal(isWorkday('2027-01-01', CAL), false); // 元旦（周五）
    assert.equal(calendarEntry('2026-10-10', CAL)?.name, '国庆调休');
    assert.equal(calendarEntry('2026-11-05', CAL), undefined);
  });

  test('跨周末：加减 N 个工作日并保留北京时间时分', () => {
    // 周五 18:00 + 1 个工作日 = 下周一 18:00
    assert.equal(addWorkdays(atBj('2026-11-06', '18:00'), 1, CAL), atBj('2026-11-09', '18:00'));
    // 周四 16:50 + 2 个工作日 = 下周一 16:50
    assert.equal(addWorkdays(atBj('2026-11-05', '16:50'), 2, CAL), atBj('2026-11-09', '16:50'));
    // 周一 09:15 - 1 个工作日 = 上周五 09:15
    assert.equal(addWorkdays(atBj('2026-11-09', '09:15'), -1, CAL), atBj('2026-11-06', '09:15'));
    // n = 0 原样保留日期和时分
    assert.equal(addWorkdays(atBj('2026-11-07', '14:30'), 0, CAL), atBj('2026-11-07', '14:30'));
  });

  test('跨国庆长假与调休周末', () => {
    // 09-24（周四）跳过中秋（09-25）和周六（09-26），第 1 个工作日是调休上班的周日 09-27
    assert.equal(shiftWorkdays('2026-09-24', 1, CAL), '2026-09-27');
    // 09-30（周三）跳过国庆 7 天，第 1 个工作日是 10-08，第 3 个是调休周六 10-10
    assert.equal(shiftWorkdays('2026-09-30', 1, CAL), '2026-10-08');
    assert.equal(shiftWorkdays('2026-09-30', 3, CAL), '2026-10-10');
    assert.equal(addWorkdays(atBj('2026-09-30', '18:00'), 2, CAL), atBj('2026-10-09', '18:00'));
    // 10-09（周五）+ 1 个工作日 = 调休的周六 10-10；+ 2 = 跳过周日 10-11 到周一 10-12
    assert.equal(shiftWorkdays('2026-10-09', 1, CAL), '2026-10-10');
    assert.equal(shiftWorkdays('2026-10-09', 2, CAL), '2026-10-12');
    // 跨元旦：2026-12-31（周四）+ 1 个工作日跳过元旦（周五）和周末，到 2027-01-04（周一）
    assert.equal(shiftWorkdays('2026-12-31', 1, CAL), '2027-01-04');
  });

  test('N 为负：往前推算（跨周末、跨国庆与调休）', () => {
    assert.equal(shiftWorkdays('2026-11-12', -5, CAL), '2026-11-05');
    assert.equal(addWorkdays(atBj('2026-11-12', '09:00'), -5, CAL), atBj('2026-11-05', '09:00'));
    // 10-12（周一）往前数：-1 是调休周六 10-10，-2 是 10-09，-3 是 10-08，-4 跨国庆到 09-30
    assert.equal(shiftWorkdays('2026-10-12', -1, CAL), '2026-10-10');
    assert.equal(shiftWorkdays('2026-10-12', -4, CAL), '2026-09-30');
    // 2027-01-04（周一）往前 1 个工作日跨元旦到 2026-12-31
    assert.equal(shiftWorkdays('2027-01-04', -1, CAL), '2026-12-31');
  });

  test('北京时间零点前后的边界（UTC 15:59 vs UTC 16:00）', () => {
    // 2026-11-06 周五 23:59 北京时间 = 2026-11-06T15:59:00Z
    // 2026-11-07 周六 00:00 北京时间 = 2026-11-06T16:00:00Z
    const friLate = '2026-11-06T15:59:59Z';
    const satZero = '2026-11-06T16:00:00Z';
    const satAfterZero = '2026-11-06T16:00:01Z';
    assert.equal(bjYmd(friLate), '2026-11-06');
    assert.equal(bjHm(friLate), '23:59');
    assert.equal(bjYmd(satZero), '2026-11-07');
    assert.equal(bjHm(satZero), '00:00');
    assert.equal(bjYmd(satAfterZero), '2026-11-07');

    // 同一秒跨零点：周五 23:59 + 1 个工作日 = 周一 23:59；周六 00:00 + 1 个工作日 = 周一 00:00
    assert.equal(addWorkdays(friLate, 1, CAL), atBj('2026-11-09', '23:59'));
    assert.equal(addWorkdays(satZero, 1, CAL), atBj('2026-11-09', '00:00'));

    // 周日 23:59 vs 周一 00:00：相隔 1 秒，workdaysBetween 从周五算起相差 1 个工作日（周一本身是工作日）
    const sunLate = '2026-11-08T15:59:59Z'; // BJ 11-08 23:59（周日）
    const monZero = '2026-11-08T16:00:00Z'; // BJ 11-09 00:00（周一）
    assert.equal(workdaysBetween(friLate, sunLate, CAL), 0);
    assert.equal(workdaysBetween(friLate, monZero, CAL), 1);

    // 国庆零点前（09-30 23:59）与零点（10-01 00:00）：两者往后 1 个工作日都是 10-08，保留各自时分
    assert.equal(addWorkdays('2026-09-30T15:59:00Z', 1, CAL), atBj('2026-10-08', '23:59'));
    assert.equal(addWorkdays('2026-09-30T16:00:00Z', 1, CAL), atBj('2026-10-08', '00:00'));
    // 调休周六零点：10-09 23:59 到 10-10 00:00 算 1 个工作日
    assert.equal(workdaysBetween('2026-10-09T15:59:00Z', '2026-10-09T16:00:00Z', CAL), 1);
  });

  test('两时刻之间工作日数与滚动到最近工作日', () => {
    // 09-30 到 10-12：(09-30, 10-12] 内有 10-08、10-09、10-10（调休）、10-12 共 4 个工作日
    assert.equal(workdaysBetween(atBj('2026-09-30', '18:00'), atBj('2026-10-12', '09:00'), CAL), 4);
    // 反向为负数
    assert.equal(workdaysBetween(atBj('2026-10-12', '09:00'), atBj('2026-09-30', '18:00'), CAL), -4);
    // 同一北京时间自然日为 0
    assert.equal(workdaysBetween(atBj('2026-11-05', '09:00'), atBj('2026-11-05', '22:00'), CAL), 0);

    // 滚动到最近工作日
    assert.equal(rollToWorkday('2026-10-03', 1, CAL), '2026-10-08');
    assert.equal(rollToWorkday('2026-10-03', -1, CAL), '2026-09-30');
    assert.equal(rollToWorkday('2026-10-10', 1, CAL), '2026-10-10');  // 调休周六已是工作日
    assert.equal(rollToWorkday('2026-11-08', -1, CAL), '2026-11-06'); // 周日往前滚到周五
    assert.equal(rollToWorkday('2026-11-05', 1, CAL), '2026-11-05');  // 工作日原样返回
  });

  test('基础日期辅助与非法日期校验', () => {
    assert.equal(weekdayOf('2026-11-08'), 0);
    assert.equal(mondayOf('2026-11-08'), '2026-11-02');
    assert.equal(addDays('2026-02-28', 1), '2026-03-01');
    assert.equal(daysBetween('2026-09-30', '2026-10-08'), 8);
    assert.equal(isValidYmd('2026-10-01'), true);
    assert.equal(isValidYmd('2024-02-29'), true);
    assert.equal(isValidYmd('2026-02-29'), false); // 平年无 2 月 29 日
    assert.equal(isValidYmd('2026-02-30'), false);
    assert.equal(isValidYmd('2026-04-31'), false);
    assert.equal(isValidMonth('2026-10'), true);
    assert.equal(isValidMonth('2026-00'), false);
    assert.equal(isValidMonth('2026-13'), false);
    assert.throws(() => isWorkday('2026-02-30', CAL), /无效日期/);
    assert.throws(() => shiftWorkdays('2026-11-05', 1.5, CAL), /整数/);
    // 时刻必须带显式时区且为合法公历日期，拒绝无时区字符串避免受部署时区影响
    assert.equal(isValidIsoWithTz('2026-11-05T18:00:00+08:00'), true);
    assert.equal(isValidIsoWithTz('2026-11-05T10:00:00Z'), true);
    assert.equal(isValidIsoWithTz('2026-11-05T18:00:00'), false);
    assert.equal(isValidIsoWithTz('2026-11-05 18:00:00'), false);
    assert.equal(isValidIsoWithTz('2026-11-05'), false);
    assert.equal(isValidIsoWithTz('2026-02-30T10:00:00Z'), false);
    assert.throws(() => addWorkdays('2026-11-05T18:00:00', 1, CAL), /显式时区/);
    assert.throws(() => bjYmd('2026-11-05T18:00:00'), /显式时区/);
    assert.throws(() => workdaysBetween('2026-11-05T18:00:00', '2026-11-06T18:00:00+08:00', CAL), /显式时区/);
  });

  test('跨部署时区一致：UTC / America/Los_Angeles / Asia/Shanghai 下结果完全相同且一律拒绝无时区输入', () => {
    const script = `
      import { addWorkdays, atBj, SAMPLE_WORKDAY_CALENDAR as CAL, workdaysBetween } from './server/src/workday.ts';
      const out = {
        tz: process.env.TZ,
        bjOffset: addWorkdays('2026-11-05T18:00:00+08:00', 1, CAL),
        utcIso: addWorkdays('2026-11-05T10:00:00Z', 1, CAL),
        negOffset: addWorkdays('2026-11-05T05:00:00-05:00', 1, CAL),
        midnightBetween: workdaysBetween('2026-11-06T15:59:59Z', '2026-11-08T16:00:00Z', CAL),
        naiveRejected: false,
      };
      try {
        addWorkdays('2026-11-05T18:00:00', 1, CAL);
      } catch {
        out.naiveRejected = true;
      }
      console.log(JSON.stringify(out));
    `;
    const expected = atBj('2026-11-06', '18:00');
    for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Shanghai']) {
      const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
      }).trim();
      const res = JSON.parse(stdout) as {
        tz: string; bjOffset: string; utcIso: string; negOffset: string; midnightBetween: number; naiveRejected: boolean;
      };
      assert.equal(res.bjOffset, expected, `${tz}: +08:00`);
      assert.equal(res.utcIso, expected, `${tz}: Z`);
      assert.equal(res.negOffset, expected, `${tz}: -05:00`);
      assert.equal(res.midnightBetween, 1, `${tz}: midnight boundary`);
      assert.equal(res.naiveRejected, true, `${tz}: reject naive ISO`);
    }
  });
});
