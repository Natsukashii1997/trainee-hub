-- 0021 发新版本沿用截图时不再复制（#136）：image_from 指向存着图的那一版（同一个资源的更早版本）。
-- 自己带图的版本 image_from 为空；以前已经复制的不动。
alter table resource_version
  add constraint resource_version_id_resource_key unique (id, resource_id),
  add column image_from text,
  add constraint resource_version_image_from_fkey foreign key (image_from, resource_id) references resource_version (id, resource_id),
  add constraint resource_version_image_once check (image_from is null or example_image is null);
