-- 0021 发新版本沿用截图时不再复制；通知不到的原作者隔一天再试（#136）。
-- image_from 指向存着图的那一版（同一个资源的更早版本）；自己带图的版本为空，以前已经复制的不动。
alter table resource_version
  add column image_from text,
  add constraint resource_version_image_from_fkey foreign key (resource_id, image_from) references resource_version (resource_id, id),
  add constraint resource_version_image_once check (image_from is null or example_image is null);
alter table resource add column author_notify_failed_at timestamptz;
