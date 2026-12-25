-- 扩展分享卡片底色至 8 色（新增朝霞柔杏 peach、纯净瓷白 white，issue #190）
alter table resource drop constraint if exists resource_paint_check;
alter table resource add constraint resource_paint_check
  check (paint in ('blue', 'ink', 'sky', 'violet', 'green', 'yellow', 'peach', 'white'));
