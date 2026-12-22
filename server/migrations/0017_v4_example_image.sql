-- 0017 v4.0 效果样例的截图、Skill 包里的文件清单（PRD v4.0 第 3、5.1 节）。
-- 截图和版本一起存、一起留；图片类型由后端看文件头定，不信上传方写的。
-- 文件清单只从 ZIP 的目录里读名字，不解压；这次之前上传的没有清单，为空。
alter table resource_version
  add column example_image      bytea,
  add column example_image_type text check (example_image_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column package_files      text[],
  add constraint resource_version_image_fields check (
    (example_image is null and example_image_type is null)
    or (example_image is not null and example_image_type is not null and octet_length(example_image) between 1 and 3145728)
  );
