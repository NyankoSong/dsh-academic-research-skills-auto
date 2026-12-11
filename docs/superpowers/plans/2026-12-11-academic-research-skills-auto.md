# Academic Research Skills 自动同步 DSH 插件实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `NyankoSong/dsh-academic-research-skills-auto` 中交付一个由 GitHub Actions 从 ARS 上游 release 自动生成、可在 DSH 0.2.2-rc.5 中安装并加载 5 个技能和 16 个命令的插件。

**Architecture:** 仓库根目录同时是零运行时依赖的 DSH bundle 和 Node 生成器项目。同步脚本按白名单 vendor 上游技能与核心资源，生成 DSH 命令、catalog 和 SHA-256 manifest；registrar 在启动时向 `ctx.skills` 注册。CI 与同步 workflow 都运行单元测试、产物校验和真实隔离 DSH 安装 smoke，只有全部门禁通过才推送或安装。

**Tech Stack:** Node.js 24、pnpm 12、`node:test`、`yaml` 2.9.1（仅开发期）、GitHub Actions、DSH 0.2.2-rc.5、Python 3（仅语法检查）。

**Spec:** `docs/superpowers/specs/2026-12-11-academic-research-skills-auto-design.md`

## Global Constraints

- 新仓库：`NyankoSong/dsh-academic-research-skills-auto`，公开；包名 `dsh-academic-research-skills-auto`。
- 只创建并修改本次新仓库；不得修改 `NyankoSong` 账号下任何既有仓库、Issue、Release、Secret 或设置。
- 当前 DSH 安装版本：`0.2.2-rc.5`，Node 要求 `>=24.9.0`。
- 上游锁定 release tag 解析出的完整 commit SHA，不跟随默认分支；手动同步只接受已发布 release tag。
- 上游移除/重命名必需的 5 个技能或 16 个命令、改变必需运行时布局、或 tag/version 不一致时 fail closed。
- 本地保留正常开发历史；最终公开仓库按用户要求推送单提交快照，仅影响本次新仓库。后续自动同步仍使用普通提交。
- 运行时插件零第三方依赖；Python 依赖只 vendor 和文档化，不自动安装。
- 上游内容为 **CC-BY-NC-4.0**；保留原作者、上游链接、`LICENSE`、`NOTICE.md`、`CITATION.cff`、`THIRD_PARTY.md`。
- 5 个模型技能使用 `{ modelInvocable: true, userInvocable: true }`；16 个命令使用 `{ modelInvocable: false, userInvocable: true }`。
- 所有生产代码先有失败测试；每个任务结束运行完整 `pnpm test`。

## Review Focus

- 上游新增/移除技能、命令或核心目录：稳定契约被破坏时必须拒绝同步且不推送。——Task 3 `sync rejects missing required inventory/core layout`。
- 命令正文残留 Claude 专属 token、工具名、model alias 或错误包路径：用户在 DSH 执行命令时不能收到无法执行的指令。——Task 2 `convertCommand removes Claude runtime tokens and rewrites package paths`。
- vendor 来源包含符号链接或路径穿越：不能把包外文件或平台相关链接带入产物。——Task 3 `sync rejects symlinks and escaping paths`。
- registrar 注册重复名、错误 invocation 或清理失效：DSH 目录不能静默缺项或留下失效技能。——Task 4 `registrar rejects duplicates and disposes every registration`。
- tarball 漏文件或隔离 DSH profile 只验证配置未验证注册：安装成功不能等同于技能可用。——Task 5 `packed package contains runtime assets`、Task 6 `DSH smoke loads all 21 entries without LLM`。

---

### Task 1: 初始化本地仓库、包契约与测试骨架

**Files:**
- Create: `package.json`
- Create: `pnpm-lock.yaml`
- Create: `.gitignore`
- Create: `tooling/lib/contract.mjs`
- Create: `test/helpers.mjs`
- Create: `test/contract.test.mjs`
- Create: `README.md`（最小骨架，Task 5 补全）

**Interfaces:**
- Produces: `REQUIRED_SKILLS: readonly string[]`、`REQUIRED_COMMANDS: readonly string[]`、`assertUpstreamContract(manifest: unknown, commandNames: readonly string[]): void` from `tooling/lib/contract.mjs`。
- Produces: `createUpstreamFixture(): Promise<{ root: string; manifest: object; commandNames: string[] }>` from `test/helpers.mjs`。

- [ ] **Step 1: 写失败测试**

`test/contract.test.mjs` 断言必需技能/命令数组精确等于设计中的 5 + 16；`assertUpstreamContract` 接受合法 manifest，缺少 `sr-screener` 或 `ars-3w` 时抛错。

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test test/contract.test.mjs`
Expected: FAIL，原因 `contract.mjs` 尚不存在。

- [ ] **Step 3: 实现包骨架与契约**

创建 ESM `package.json`：name/version/private/type/engines/packageManager、`scripts.test`、`scripts.verify`、`scripts.sync`、`dsh.bundle.patch`、startup/locale/icon exports 和 `files` 白名单；devDependency 固定 `yaml: 2.9.1`。实现契约数组与校验函数。`.gitignore` 忽略 `node_modules/`、`.tmp/`、`dist/`、`.superpowers/`。

- [ ] **Step 4: 安装依赖并验证 GREEN**

Run: `pnpm install && pnpm test`
Expected: 契约测试通过，生成 `pnpm-lock.yaml`。

- [ ] **Step 5: 初始化 Git 并提交**

Run: `git init -b main && git add . && git commit -m "chore: scaffold DSH plugin and upstream contract"`
Expected: 本地 `main` 分支首个提交，不创建远程。

### Task 2: 实现 frontmatter 解析与 DSH 命令转换

**Files:**
- Create: `tooling/lib/frontmatter.mjs`
- Create: `tooling/lib/commands.mjs`
- Create: `test/commands.test.mjs`

**Interfaces:**
- Consumes: Task 1 fixture helper。
- Produces: `parseFrontmatter(text: string): { data: Record<string, unknown>; body: string }`。
- Produces: `convertCommand(raw: string, options: { skillNames: readonly string[] }): { name: string; description: string; markdown: string; targetSkill?: string }`。

- [ ] **Step 1: 写失败测试**

覆盖：引号/多行 description；删除 `model`；设置 `disable-model-invocation: true` 与 `user-invocable: true`；`${CLAUDE_PLUGIN_ROOT}` → `${DSH_ARS_ROOT}`；`academic-research-skills:academic-paper` → `academic-paper`；`${DSH_ARS_ROOT}/academic-paper/...` → `${DSH_ARS_ROOT}/skills/academic-paper/...`；Claude `Skill` 工具首句替换为 DSH `skill` 工具；缺少 name/description 或非法 name 抛错。

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test test/commands.test.mjs`
Expected: FAIL，原因模块不存在。

- [ ] **Step 3: 实现解析与转换**

用 `yaml` 解析 frontmatter，拒绝非 mapping/非字符串字段；命令名必须匹配 `^ars-[a-z0-9]+(?:-[a-z0-9]+)*$`；只替换明确已知的技能目录和运行时 token，不重写普通正文。

- [ ] **Step 4: 验证 GREEN 与完整套件**

Run: `pnpm test`
Expected: 所有测试通过。

- [ ] **Step 5: 提交**

Run: `git add tooling/lib/frontmatter.mjs tooling/lib/commands.mjs test/commands.test.mjs && git commit -m "feat: adapt ARS commands for DSH"`

### Task 3: 实现上游同步、安全复制与来源 manifest

**Files:**
- Create: `tooling/lib/manifest.mjs`
- Create: `tooling/lib/sync.mjs`
- Create: `tooling/sync-upstream.mjs`
- Create: `test/sync.test.mjs`

**Interfaces:**
- Consumes: `assertUpstreamContract`、`convertCommand`、fixture helper。
- Produces: `syncUpstream(options: { sourceDir: string; outputDir: string; ref: string; revision: string }): Promise<{ skillCount: number; commandCount: number; fileCount: number }>`。
- Produces: `verifyManifest(root: string): Promise<{ fileCount: number }>` from `tooling/lib/manifest.mjs`。
- CLI: `node tooling/sync-upstream.mjs --source <dir> --output <dir> --ref <tag> --revision <40-hex-sha>`。

- [ ] **Step 1: 写失败测试**

fixture 含 5 个最小技能、16 个最小命令和核心目录/文件。断言：生成 5 + 16 catalog；命令转换生效；`source.lock.json` 记录 ref/revision/version；`manifest.json` hash 可校验；修改 vendor 文件后校验失败；缺少必需技能/命令、缺少 `shared`/`scripts`/`agents`/`docs`/`.claude/CLAUDE.md`、符号链接、`..` 逃逸路径均拒绝。

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test test/sync.test.mjs`
Expected: FAIL，原因同步模块不存在。

- [ ] **Step 3: 实现同步器**

校验 manifest version 与 ref；要求 revision 为 40 位 hex；按白名单复制技能、`scripts/`、`shared/`、`agents/`、`docs/`、`.claude/CLAUDE.md`、`MODE_REGISTRY.md`、`THIRD_PARTY.md`、`requirements*.txt`、`LICENSE`、`NOTICE.md`、`CITATION.cff`；用 `lstat` 拒绝符号链接；记录每个输出文件 SHA-256；生成 catalog/lock/manifest；不删除白名单之外的本仓库源码。

- [ ] **Step 4: 验证 GREEN 与完整套件**

Run: `pnpm test`
Expected: 所有测试通过。

- [ ] **Step 5: 提交**

Run: `git add tooling/lib/manifest.mjs tooling/lib/sync.mjs tooling/sync-upstream.mjs test/sync.test.mjs && git commit -m "feat: sync pinned ARS releases into DSH assets"`

### Task 4: 实现 DSH registrar、显示元数据与生命周期测试

**Files:**
- Create: `lib/startup.js`
- Create: `cordis.patch.yml`
- Create: `locale/en.json`
- Create: `locale/zh.json`
- Create: `icon.svg`
- Create: `test/startup.test.mjs`

**Interfaces:**
- Consumes: `catalog.json` schema `{ skills: Array<{ name, description, file, kind: "skill" | "command", skillDir?: string }> }`。
- Produces: `apply(ctx)` named export and `inject = ["skills"]`。
- Registrar behavior: 设置 `DSH_ARS_ROOT`（若未设置）、注入包根路径说明、按 kind 设置 invocation、返回/登记所有 disposer。

- [ ] **Step 1: 写失败测试**

构造临时包根和 catalog/正文；断言 5 个 skill 为 true/true、command 为 false/true；`resourceBase.kind === "directory"` 且 path 为包根；正文含 `DSH_ARS_ROOT` 与技能目录映射；重复名抛错；清理函数被调用；缺失 catalog/文件fail closed。

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test test/startup.test.mjs`
Expected: FAIL，原因 `lib/startup.js` 不存在。

- [ ] **Step 3: 实现 registrar 与 bundle 元数据**

使用命名导出 `apply`/`inject`；通过 `ctx.effect` 管理 `ctx.skills.register` 返回的 disposer；catalog 校验名字唯一、file 不逃逸包根；写中英文 locale 标题/描述和原创 SVG 图标；patch 仅插入 `ars-auto-skills`。

- [ ] **Step 4: 验证 GREEN 与完整套件**

Run: `pnpm test`
Expected: 所有测试通过。

- [ ] **Step 5: 提交**

Run: `git add lib/startup.js cordis.patch.yml locale icon.svg test/startup.test.mjs && git commit -m "feat: register ARS skills and commands in DSH"`

### Task 5: 生成真实 v3.24.5 产物并完成打包门禁

**Files:**
- Create: `tooling/verify-package.mjs`
- Create: `test/package.test.mjs`
- Generate: `catalog.json`、`source.lock.json`、`manifest.json`、`skills/`、`commands/`、`scripts/`、`shared/`、`agents/`、`docs/`、`.claude/CLAUDE.md`、`MODE_REGISTRY.md`、`THIRD_PARTY.md`、`requirements*.txt`、`LICENSE`、`NOTICE.md`、`CITATION.cff`
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 2/3/4。
- Produces: `node tooling/verify-package.mjs` 退出码 0 表示结构、hash、symlink、Claude token 与打包内容门禁通过。

- [ ] **Step 1: 写失败测试**

`test/package.test.mjs` 断言真实产物有 5 个技能、16 个命令、核心目录和许可文件、无符号链接、manifest 匹配、命令无 Claude 专属 token；`package.json.files` 包含所有运行时目录。

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test test/package.test.mjs`
Expected: FAIL，原因真实产物尚未生成。

- [ ] **Step 3: 检出上游 pin 并生成**

在 `.tmp/` 创建唯一目录，`git clone --filter=blob:none --no-checkout https://github.com/Imbad0202/academic-research-skills.git <tmp>`，`git -C <tmp> checkout 74453f859a4625954e5d2a7dd30c5d716842d060`，运行 sync CLI，ref=`v3.24.5`。实现 `verify-package.mjs` 和完整 README（安装、使用、许可、限制、自动同步说明）。

- [ ] **Step 4: 运行产物测试、完整套件与 pack 检查**

Run: `pnpm test && pnpm pack --pack-destination dist`
Expected: 全部通过；tarball 包含 `lib/startup.js`、`catalog.json`、5 个技能、16 个命令和核心资源。

- [ ] **Step 5: 提交生成物与文档**

Run: `git add . && git commit -m "feat: vendor ARS v3.24.5 and add package verification"`

### Task 6: 实现无 LLM 的真实 DSH 安装 smoke

**Files:**
- Create: `test/dsh-smoke.mjs`

**Interfaces:**
- Consumes: 当前仓库根目录、`DSH_CLI` 或 `dsh`、DSH 0.2.2-rc.5。
- Produces: `node test/dsh-smoke.mjs` 在临时 DSH_HOME 中创建 sdk profile，安装本仓库和一个临时 probe bundle，启动 Host，验证 21 个入口均可 snapshot/get，然后清理。

- [ ] **Step 1: 写失败测试/脚本并运行确认 RED**

首次运行 `node test/dsh-smoke.mjs`，Expected: FAIL，因为脚本尚不存在或 catalog 未注册。

- [ ] **Step 2: 实现 smoke 编排**

创建唯一临时目录；先 `pnpm pack`，`dsh --profile ars-smoke --from-default-profile sdk --dump-config` 初始化；`dsh plugin --profile ars-smoke add file:<packed tgz>`；生成临时 probe bundle，其 `apply(ctx)` 调用 `ctx.skills.snapshot/get` 逐个检查全部入口，写结果文件后 `process.exit(0)`；用 30 秒超时启动 profile；失败保留诊断；成功退出前验证临时路径前缀后删除。

- [ ] **Step 3: 验证 GREEN**

Run: `node test/dsh-smoke.mjs`
Expected: 输出 `ARS_DSH_SMOKE_OK skills=5 commands=16 loaded=21`，退出码 0。

- [ ] **Step 4: 运行完整套件**

Run: `pnpm test`
Expected: 所有测试通过。

- [ ] **Step 5: 提交**

Run: `git add test/dsh-smoke.mjs && git commit -m "test: add real DSH install and registration smoke"`

### Task 7: 添加 CI 与自动同步 GitHub Actions

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/sync-upstream.yml`

**Interfaces:**
- Consumes: Task 1–6 的所有命令。
- Produces: push/PR CI；每日 + 手动 release-tag 同步；普通提交推送；tarball artifact。

- [ ] **Step 1: 写 workflow 前先验证 Action pin**

使用已解析的完整 SHA：checkout `11d5960a326750d5838078e36cf38b85af677262`，setup-node `49933ea5288caeca8642d1e84afbd3f7d6820020`，upload-artifact `ea165f8d65b6e75b540449e92b4886f43607fa02`，pnpm/action-setup `f40ffcd9367d9f12939873eb1018b921a783ffaa`。

- [ ] **Step 2: 创建 CI workflow**

Node 24、pnpm 12、`pnpm install --frozen-lockfile`、`pnpm test`、`node tooling/verify-package.mjs`、Python AST 解析检查（不生成 `__pycache__`）、`pnpm pack`、安装 `@deepseek-ai/dsh@0.2.2-rc.5` 后运行 `node test/dsh-smoke.mjs`。权限 `contents: read`。

- [ ] **Step 3: 创建同步 workflow**

`schedule` 每日 + `workflow_dispatch` 输入 `release_tag`（空=latest）；用 `gh api` 解析已发布 tag 和 annotated tag 到 commit；checkout 自身与 upstream pin；运行生成、测试、verify、Python AST、DSH smoke、pack；`git diff --quiet` 无变化跳过；否则普通 commit/push；上传 `dist/*.tgz`。权限 `contents: write`，concurrency 防重叠。

- [ ] **Step 4: 本地校验 workflow 语法**

Run: `python3 -c "import pathlib, yaml; [yaml.safe_load(p.read_text()) for p in pathlib.Path('.github/workflows').glob('*.yml')]"`
Expected: 两个 YAML 均可解析；随后用 `actionlint`（若可用）检查，缺失时记录限制。

- [ ] **Step 5: 提交**

Run: `git add .github/workflows && git commit -m "ci: gate ARS sync with tests and DSH smoke"`

### Task 8: 创建公开远程仓库、运行 Actions、安装当前 profile 并终审

**Files:**
- Modify: 仅 `NyankoSong/dsh-academic-research-skills-auto` 的远程仓库与当前 DSH `web` profile 的本插件依赖/选择。
- Create: 最终审查记录（工作目录内，不提交到插件包）。

**Interfaces:**
- Consumes: 全部前述任务。
- Produces: 公开仓库 URL、成功的 Actions run、当前 profile 安装结果、最终测试与审查报告。

- [ ] **Step 1: 推送前再次核验身份与范围**

Run: `gh api user --jq .login`、`git remote -v`、`git status --short`。
Expected: login 精确为 `NyankoSong`；remote 仅指向本次新仓库或尚为空；无意外文件。

- [ ] **Step 2: 创建公开仓库并推送单提交快照**

先 `gh repo create NyankoSong/dsh-academic-research-skills-auto --public --source . --remote origin`；在本地创建临时 orphan branch，提交全部文件为 `Initial public snapshot`，推送 `public-snapshot:main --force`，然后切回本地 `main`。Expected: 只创建该新仓库，远程 `main` 为单提交快照；本地完整历史保留。

- [ ] **Step 3: 触发并观察同步 Actions**

Run: `gh workflow run sync-upstream.yml`，随后 `gh run watch <run-id> --exit-status`。
Expected: sync、test、verify、DSH smoke、pack、提交判断全部成功；无变化时不产生空提交。

- [ ] **Step 4: 安装到当前 web profile 并验证**

使用 `plugin_manager install_bundle` 安装 `link:<本次工作目录绝对路径>`；用户已允许在需要时申请脱离沙箱权限，确保与当前 profile 的其他插件一起安装。读取 `application`/`warnings`；用连接的 GUI 的 Plugins 页面核对标题、描述、图标；用新会话或隔离 probe 验证技能目录。若 HMR 不刷新当前会话，明确记录“需新会话”。

- [ ] **Step 5: UI/UX 与独立终审**

先用 fresh subagent 按 DSH 验证规范检查 Plugins 页面的可发现性、主流程、反馈和视觉一致性；再派发 fresh reviewer 检查整个 Diff、设计/计划覆盖、Actions 安全性、许可证、DSH 注册与测试证据。Critical/Important 先写失败测试再修复并跑完整套件。

- [ ] **Step 6: 最终验证与交付**

Run: `pnpm test && node tooling/verify-package.mjs && node test/dsh-smoke.mjs && git status --short && gh api repos/NyankoSong/dsh-academic-research-skills-auto --jq '{full_name,html_url,default_branch,visibility}'`
Expected: 全绿、工作树干净、仓库信息吻合；交付仓库 URL、安装命令、21 个入口、Actions run 和验证限制。
