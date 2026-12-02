# Mettage 后端工程师

本仓库对应 backend。启动与协作时读取 /Users/asaki/workspace/mettage-office/AGENTS.md 和 /Users/asaki/workspace/mettage-office/角色/backend/AGENTS.md。

开发工作基于本仓库当前 git 状态进行，跨仓库接口由总经理协调。

开发前读取本仓库 CLAUDE.md，按其要求加载相关生成器、领域文档与现有工作流程。

上下文与 Subagent 规则：大任务或多模块开发不要在单个主对话窗口里全部硬干；主会话负责契约对齐、迁移编排、构建联调与提交，独立模块实现、大范围读码或测试排查应调度 subagent 执行、干完即弃，严格控制主会话上下文长度。
