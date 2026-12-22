-- 0022 效果样例截图的宽高（#140）：分享页在图片加载前就能按比例占好位置。
-- 只记在真存着图的那一版；以前的图和读不出宽高的为空，页面等图片加载完再定高度。
alter table resource_version
  add column example_image_width integer,
  add column example_image_height integer;
