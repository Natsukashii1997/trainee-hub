-- 0010 v4.0 Skill 文件包（PRD v4.0 2026-12-18 修订：Skill 上传即用、不扫描、不审核；issue #110）。
-- Skill 的每个版本原样存一个 ZIP，下载时原样返回；服务端不解压、不运行。
-- 正文（content）对 Skill 是使用说明，可以为空；Prompt 正文必填改由应用层检查（按资源类型）。
alter table resource_version
  add column package        bytea,
  add column package_name   text check (package_name is null or length(package_name) between 5 and 200),
  add column package_size   integer check (package_size is null or package_size between 1 and 10485760),
  add column package_sha256 text check (package_sha256 is null or package_sha256 ~ '^[0-9a-f]{64}$'),
  add constraint resource_version_package_fields check (
    (package is null and package_name is null and package_size is null and package_sha256 is null)
    or (package is not null and package_name is not null and package_size = octet_length(package) and package_sha256 is not null)
  );

alter table resource_version drop constraint resource_version_content_check;
alter table resource_version add constraint resource_version_content_check check (length(content) <= 50000);
