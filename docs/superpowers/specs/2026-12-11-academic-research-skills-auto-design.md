# Academic Research Skills 自动同步 DSH 插件设计

日期：2026-12-11  
状态：待用户批准  
工作目录：`20261211 学术研究技能DSH插件`  
拟建仓库：`NyankoSong/dsh-academic-research-skills-auto`（公开）

## 意图与原因

创建一个属于 `NyankoSong` 的新仓库，用 GitHub Actions 定期从上游 [Imbad0202/academic-research-skills](https://github.com/Imbad0202/academic-research-skills) 自动整理出可安装的 DeepSeek Harness（DSH）插件。插件应保留上游技能与运行时资源，提供 DSH 原生技能/命令注册，并用可重复测试证明安装后确实可发现、可加载。

选择该上游是因为它当前 release 为 `v3.24.5`，包含 5 个技能、16 个 `/ars-*` 命令和完整 `scripts/`、`shared/`、`agents/` 核心；上游 README 也明确列出社区 DSH 移植方向。

## 目标

- 新仓库是可直接安装的 DSH bundle，包名 `dsh-academic-research-skills-auto`。
- 自动同步上游最新 release；记录 release tag、解析后的完整 commit SHA、manifest 版本和逐文件 SHA-256。
- 生成 5 个模型可调用技能和 16 个用户可调用 `/ars-*` 命令。
- 保留技能运行所需的 `scripts/`、`shared/`、根 `agents/`、`MODE_REGISTRY.md`、相关文档与许可/署名文件。
- GitHub Actions 在推送生成物前运行单元测试、来源校验和打包检查；无变化不提交。
- 在隔离 DSH profile 中完成真实安装与 `ctx.skills` 注册/加载 smoke test；通过后安装到当前 `web` profile，方便用户直接使用。

## 非目标与明确限制

- 不移植 Claude Code hooks、SessionStart 或按角色写保护；DSH 宿主沙箱不等于 ARS 的 per-role guard。
- 不实现 TY-Cheng 移植中的 native team skills、额外工具或 agent preset，控制首批范围。
- 不保证上游提示词中的科研判断正确，也不把一次安装/加载测试当作论文质量或完整 pipeline 的证据。
- 不修改 `NyankoSong` 账号下任何既有仓库、Issue、Release、Secret 或设置；只创建并维护本次新仓库。
- 上游内容为 **CC-BY-NC-4.0**，仅限非商业使用；仓库必须保留原作者、上游链接、许可证与变更说明。

## 约束

- 当前 DSH 安装版本：`0.2.2-rc.5`，Node 要求 `>=24.9.0`。
- GitHub 账号已核验：`gh api user` 返回 `login=NyankoSong`，全局 Git `user.name=NyankoSong`。
- 当前目录既有格式为 `YYYYMMDD 中文任务名`，本次使用 `20261211 学术研究技能DSH插件`。
- 同步必须 pin 到 release tag 解析出的完整 commit SHA，不跟随上游默认分支。
- 手动同步只接受已发布 release tag；不接受任意分支或 commit SHA。
- 上游移除/重命名必需的 5 个技能或 16 个命令、改变必需运行时布局、或 tag/version 不一致时 fail closed，不推送生成物； additive 新增技能/命令可自动纳入。
- 本地保留正常开发历史；最终公开仓库按用户要求推送单提交快照，仅影响本次新仓库。后续自动同步仍使用普通提交。
- 运行时插件零第三方依赖；开发/测试依赖仅用于生成和校验。

## 考虑过的路线

### A. 自写精简生成器（已选）

从上游 release 直接生成 DSH bundle，自己实现同步、命令转换、registrar、来源 manifest 与测试。

- 优点：直接来自上游、范围可控、无第三方运行时依赖、历史清晰、最贴合本次需求。
- 代价：需要实现并维护适配层和测试。

### B. 镜像 TY-Cheng 发行版

自动下载 `TY-Cheng/dsh-academic-research-skills` 的 release 并镜像。

- 优点：现成功能多。
- 缺点：不是直接来自 ARS 上游，依赖第三方维护者，且包含本次不需要的 native tools/team/preset。

### C. Fork TY-Cheng 后加同步

以社区移植为基线增强自动化。

- 优点：基线完整。
- 缺点：继承较多复杂度和可选服务一致性问题，需要更大范围审计；不利于精简交付。

## 架构

仓库根目录同时是 DSH 插件包和生成器项目：

```text
package.json                 # ESM、dsh.bundle.patch、devDependencies、测试命令
pnpm-lock.yaml
cordis.patch.yml              # 插入唯一的 ARS registrar 行，inject: [skills]
lib/startup.js               # 读取 catalog.json，向 ctx.skills.register 注册并管理清理
catalog.json                 # 生成的 5 + 16 个入口元数据
source.lock.json             # 上游 repo/tag/commit/version 等可复现信息
manifest.json                # vendor 与生成文件逐文件 SHA-256
skills/<name>/...            # 5 个上游技能，保持目录内容
commands/ars-*/SKILL.md      # 16 个 DSH 适配命令
scripts/ shared/ agents/     # 上游运行时核心
docs/ .claude/CLAUDE.md      # 技能引用到的说明与路由资料
MODE_REGISTRY.md
requirements*.txt
LICENSE NOTICE.md CITATION.cff THIRD_PARTY.md
locale/en.json locale/zh.json icon.svg
tooling/sync-upstream.mjs    # 同步、转换、生成 catalog/lock/manifest
tooling/verify-package.mjs   # 结构、hash、symlink、打包内容门禁
test/                        # Node 单元测试与 DSH 隔离安装 probe
.github/workflows/ci.yml
.github/workflows/sync-upstream.yml
docs/superpowers/specs/...
docs/superpowers/plans/...
```

### DSH 注册

- `package.json` 声明 `dsh.bundle.patch: ./cordis.patch.yml`。
- `cordis.patch.yml` 插入 `ars-auto-skills`，模块名为 `dsh-academic-research-skills-auto/startup`。
- `lib/startup.js` 使用命名导出 `apply` 与 `inject = ['skills']`。
- 5 个技能：`{ modelInvocable: true, userInvocable: true }`。
- 16 个命令：`{ modelInvocable: false, userInvocable: true }`。
- 每个注册返回 disposer，纳入 `ctx.effect` 清理。
- 注册时设置 `DSH_ARS_ROOT`（若尚未设置）为插件包根目录，并在正文前注入路径说明：技能内 `references/agents/templates/examples/scripts` 相对 `skills/<name>/`，`shared/`、根 `scripts/`、`MODE_REGISTRY.md` 等相对包根。

### 上游同步与命令转换

1. Actions 通过 GitHub API 取最新 release tag，解析 annotated tag 到完整 commit SHA。
2. 用匿名 `git fetch --depth 1 <revision>` 检出该完整 SHA 到 `upstream/`，避免仓库 token 的跨仓库权限问题。
3. 从 `.claude-plugin/plugin.json` 读取技能列表并校验必需版本格式。
4. 按白名单复制技能与运行时核心；排除 hooks、tests、evals、pi、 audits、tools、上游 CI 和发布元数据。
5. 将 `commands/ars-*.md` 转为 `commands/<name>/SKILL.md`：
   - 保留 `name` / `description`；
   - 设置 `disable-model-invocation: true`、`user-invocable: true`；
   - 删除 `model: sonnet`；
   - 将 `${CLAUDE_PLUGIN_ROOT}` 改为 `${DSH_ARS_ROOT}`；
   - 将 `academic-research-skills:<skill>` 改为 DSH 的 bare skill name；
   - 将 `${DSH_ARS_ROOT}/<skill>/...` 指向 `${DSH_ARS_ROOT}/skills/<skill>/...`；
   - 将 Claude `Skill` 工具措辞改为 DSH `skill` 工具。
6. 生成 `catalog.json`、`source.lock.json`、`manifest.json`。
7. 运行测试和打包门禁；树哈希无变化则跳过提交，否则创建普通提交并推送。

### GitHub Actions

- `ci.yml`：push / PR 触发，`contents: read`，安装锁定依赖，运行测试、来源校验、`pnpm pack` 文件检查，并在临时 DSH profile 中运行真实安装/注册 smoke test。
- `sync-upstream.yml`：每日定时 + `workflow_dispatch`（只能指定已发布 release tag），`contents: write`，带 concurrency；生成、测试、DSH smoke、普通提交推送，并上传插件 tarball artifact。任何门禁失败都不推送。
- 不使用长期 PAT；仅使用新仓库自己的 `GITHUB_TOKEN`。
- CI 安装当前验证过的 `@deepseek-ai/dsh@0.2.2-rc.5`，使用 Node 24；Python 脚本只做 AST/编译语法检查，不安装第三方 Python 包。

## 验证计划

- 生成器单元测试：最小上游 fixture、5 个技能发现、命令转换、非法 frontmatter、缺失核心目录、符号链接/路径穿越拒绝、manifest hash。
- registrar 单元测试：5 个模型技能、16 个命令、invocation 策略、路径前缀、resourceBase、重复名失败、disposer。
- 真实产物测试：5 个 `SKILL.md`、16 个命令、核心目录/许可文件存在、无符号链接、manifest 全部匹配、tarball 包含运行时文件。
- DSH 隔离安装：临时 `DSH_HOME` + sdk profile，先 `pnpm pack`，再 `dsh plugin add file:<packed tgz>`，用临时 probe overlay 调用 `ctx.skills.snapshot/get`，逐个加载全部入口；不请求 LLM。该 smoke 同时进入 CI 和 sync workflow。
- Python 依赖：插件只 vendor `requirements*.txt` 并文档化外部工具前提，不在安装时自动创建 venv 或下载依赖；CI 只验证 Python 文件语法。
- 当前 profile：隔离测试通过后，用 Plugin Manager 安装到 `web`，在 Plugins 页面核对名称、描述、图标，并报告是否需要新会话刷新技能目录。
- 最终由独立 reviewer 检查 Diff、测试与账号变更范围。

## Builder check 结论

独立 builder check 提出的 4 个问题已由实现者按以下安全默认值解决，无需用户另行选择：

1. **库存/布局变化**：必需的 5 个技能和 16 个命令构成稳定契约；移除、重命名或布局破坏即 fail closed。新增条目可自动纳入。
2. **DSH smoke**：真实隔离安装与注册测试是 CI 和 sync 的必过门禁，不是只做一次的手工检查。
3. **Python 依赖**：插件负责 vendor 与说明，不自动安装第三方 Python 包；CI 验证语法，不宣称完整 Python 工具链已执行。
4. **手动 ref**：只允许已发布 release tag，拒绝任意分支/SHA，保持来源可审计性。

## 风险与缓解

- **上游引用复杂**：保留完整核心与文档，不复制旧移植“脚本留在上游”的缺陷；用路径说明和资源存在测试降低断链风险。
- **许可证**：保留 `LICENSE`、`NOTICE.md`、`CITATION.cff`、`THIRD_PARTY.md`，README 明确 CC-BY-NC-4.0 与原作者。
- **自动提交噪音/循环**：以完整 SHA 和生成树变化为提交条件；Actions token 推送不触发新的 sync 循环。
- **DSH 版本差异**：以当前 `0.2.2-rc.5` 实测为准，package 声明兼容范围，未来版本变化由 CI 与隔离 smoke test 捕获。
- **范围失控**：首批只做技能/命令适配，不引入 native team/tools/preset。

## 待 builder 检查确认

- 根目录即插件包是否比 `plugin/` 子目录更利于 GitHub 安装和 Actions 产物。
- 白名单是否遗漏会被技能引用的运行时目录。
- 命令转换规则是否覆盖当前 16 个上游命令且不误改正文。
- 隔离 DSH probe 的退出/清理方式是否可靠。
