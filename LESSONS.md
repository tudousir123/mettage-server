# 后端 NestJS 避坑本（mettage-server · 严控 ≤ 100 行）

> 开工速览；仅记录“换个新窗口还会重踩的真坑”。收尾按 `mettage-retro` 复盘，复发 ≥ 2 次晋升至 `AGENTS.md`。

- **[2026-12-01][TypeORM/PG] 事务内锁定 `UserEntity` 报 HTTP 500（`0A000`）**：`FOR SHARE cannot be applied to the nullable side of an outer join` → **根因**：`UserEntity` 默认带 `eager: true` 的 `LEFT JOIN`（photo/role/status），PG 禁止在含外连接查询上直接 `FOR SHARE` → **正确做法**：锁用户时关闭 `loadEagerRelations: false` 或用单表 `QueryBuilder` 限定锁表。
- **[2026-12-01][OSS 配置] 默认 `.env` 启动失败**：`FILE_DRIVER=s3-presigned` 未配独立私有桶 → **根因**：`file.config.ts` 强制校验 `AWS_POST_MEDIA_BUCKET` 非空且不能与公共桶 `AWS_DEFAULT_S3_BUCKET` 同名 → **正确做法**：帖子私密图必须配独立私有桶（`mettage-post-media-dev`，开启公共访问阻断），本地离线联调时显式覆盖 `FILE_DRIVER=local`。
- **[2026-12-01][前后端同源] iOS 模拟器加载私密图漏带 Bearer Token**：后端返回 `http://localhost:3000/...` 而前端只向 `http://127.0.0.1:3000` 同源注入 Token → **根因**：`localhost` 与 `127.0.0.1` 字符串 host 不同 → **正确做法**：本机开发 `.env` 统一保持 `BACKEND_DOMAIN=http://127.0.0.1:3000`。
- **[2026-12-01][PG 扩展] 本机 PostgreSQL 17 未安装 PostGIS**：直接写 PostGIS 扩展迁移会阻塞本地开发 → **根因**：`pg_available_extensions` 无 `postgis` → **正确做法**：空间查询前先查扩展可用性，无 PostGIS 时采用经纬度 B-tree 索引 + 包围盒 + Haversine 精确过滤。
- **[2026-12-02][测试脚本] `test/*.cjs` 顶层 `await` 报 SyntaxError**：`.cjs` 是 CommonJS，不支持顶层 await → **正确做法**：参照 `test/map-walks-smoke.cjs`，把主流程包进 `(async () => { … })().finally(...)`，清理逻辑放 finally。
- **[2026-12-02][测试脚本] 冒烟断言创建接口 200 实际 201**：Nest `@Post` 默认 201（pets、species-requests 等）→ **正确做法**：HTTP helper 的默认 status 只用于查询/登录，创建类请求显式传 `status: 201`。
- **[2026-12-02][测试脚本] 直接 DELETE fixture 用户报 FK 23503**：`session` 表引用用户且无级联删除，登录后必留 session 行 → **正确做法**：清理顺序 `DELETE FROM session WHERE "userId"=…` → 再删 user（其余业务表 FK 已 CASCADE）。
- **[2026-12-02][OSS 运维] aliyun CLI 报 profile default 未配置**：本仓 `.env` 用 AWS 风格键名 `ACCESS_KEY_ID/SECRET_ACCESS_KEY`，aliyun CLI 只认 `ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET` → **正确做法**：`source .env` 后手动 export 两个变量做映射，再带 `--region cn-shanghai` 执行。
