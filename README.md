# dsh-academic-research-skills-auto

Academic Research Skills（ARS）for DeepSeek Harness。内容自动从上游固定 release 整理；当前版本与完整上游 commit 以 [`source.lock.json`](source.lock.json) 为准。

## 从这里开始

1. 安装并启用插件。
2. 新会话中输入 `/`，选择 `/ars-plan` 规划论文，或选择 `/ars-full` 运行完整流程。
3. 也可以直接说“帮我写论文 / 审稿 / 做文献综述 / 筛选系统综述记录”。

插件提供 **5 个模型技能 + 16 个命令**。5 个技能也支持用户斜杠调用，因此 `/` 菜单共显示 **21 个入口**；日常使用优先选 `/ars-*` 命令。

## 安装

### Web GUI

打开 **Plugins → Add plugin**，粘贴以下任一地址，安装并选择 **Enable now**：

```text
https://github.com/NyankoSong/dsh-academic-research-skills-auto
```

本地开发可使用绝对路径或：

```text
link:/mnt/hc320/shares/mengsy/Documents/Others/20261211 学术研究技能DSH插件
```

GUI 安装会立即应用；如果当前 `/` 菜单尚未刷新，请新开会话。

### CLI

```bash
dsh plugin --profile web add github:NyankoSong/dsh-academic-research-skills-auto
# 或本地路径
dsh plugin --profile web add link:/absolute/path/to/this/repo
```

把 `web` 换成实际 profile 名称。CLI 安装或替换包后需要重启 profile。

## 更新

本插件不会主动更新已安装的 DSH bundle。GitHub Actions 只更新仓库内容；要取得新版本，请在 Plugins 页面移除后重新安装，或重新执行 CLI 安装命令，然后重启 profile。

## 5 个技能

| 技能 | 用途 |
| --- | --- |
| `deep-research` | 深度研究、文献综述、系统综述、事实查核、Socratic 研究对话 |
| `academic-paper` | 论文写作、规划、大纲、修改、摘要、格式转换、引用核查、披露声明 |
| `academic-paper-reviewer` | 多视角同行评审、方法审查、修改后再审、校准 |
| `academic-pipeline` | 从研究到论文的 10 阶段完整流水线 |
| `sr-screener` | 系统/范围/快速综述的记录筛选、裁决、QC 与 PRISMA 报告 |

随包保留 `scripts/`、`shared/`、`agents/`、`docs/` 和技能引用的 fixtures/examples。

## 16 个命令

| 场景 | 命令 |
| --- | --- |
| 开始 | `/ars-plan`、`/ars-outline`、`/ars-full` |
| 审稿与修改 | `/ars-reviewer`、`/ars-revision`、`/ars-revision-coach`、`/ars-rebuttal-audit` |
| 文献 | `/ars-lit-review`、`/ars-3w` |
| 论文部件 | `/ars-abstract`、`/ars-format-convert`、`/ars-citation-check`、`/ars-disclosure` |
| 阅读状态 | `/ars-mark-read`、`/ars-unmark-read`、`/ars-cache-invalidate` |

`/ars-3w` 是 WHY/HOW/WHAT 三段式文献扫描。`/ars-mark-read`、`/ars-unmark-read` 和 `/ars-cache-invalidate` 会操作引用键对应的本地阅读状态或缓存。

## 数据与文件

- 引用核查可能访问 Crossref、OpenAlex、Semantic Scholar、arXiv 等公开服务。
- 验证缓存位于 `~/.cache/ars/verification.db`。
- `/ars-mark-read` 等命令可能写入论文工作区中的 Material Passport 旁侧文件。
- 关闭或卸载插件会移除 21 个技能入口，但不会自动删除上述缓存或论文产物；如不再需要请手动清理。

## 与旧插件共存

当前 profile 可能已安装旧版 `dsh-academic-research-skills`。请保持旧版**关闭**；两个 bundle 注册同名技能/命令时，DSH 只会保留先注册者，可能造成版本混用。若要彻底迁移，可在确认不再需要后移除旧版。

## 前提与限制

- 要求 DSH `>=0.2.2-rc.5 <0.3.0`、Node `>=24.9.0`、pnpm。
- Python、Pandoc、tectonic 等外部工具不自动安装；确定性脚本和 DOCX/PDF 导出需要时请按 `requirements*.txt` 与上游文档准备。
- Claude Code hooks、SessionStart 和按角色写保护没有移植；DSH 宿主沙箱不等同于 ARS per-role guard。
- 每次加载技能会加入较长的指令块，请注意上下文成本。
- 本插件验证的是安装、注册、加载和打包可用性，不是科研结论正确性或完整论文 pipeline 的质量证明。

## 自动同步（维护者）

`.github/workflows/sync-upstream.yml` 每日运行，也可手动触发。流程只接受已发布 release tag，解析 annotated tag 到完整 commit SHA，然后：

1. 检出上游 pin；
2. 按白名单生成技能、命令、catalog、`source.lock.json` 和 SHA-256 `manifest.json`；
3. 运行单元测试、产物校验、Python 语法检查和真实 DSH 隔离安装 smoke；
4. 无变化不提交；有变化时创建普通提交并推送，不 force-push；
5. 上传插件 tarball artifact。

上游移除/重命名必需的 5 个技能或 16 个命令、破坏核心目录布局或版本不一致时，同步会失败且不会推送。

## 本地验证

```bash
pnpm install --frozen-lockfile
pnpm test
node tooling/verify-package.mjs
node test/dsh-smoke.mjs
pnpm pack --pack-destination dist
```

`test/dsh-smoke.mjs` 在临时 DSH profile 中安装本包，并通过 `ctx.skills.snapshot/get` 逐个加载 21 个入口，不请求 LLM。

## 许可与署名

上游作者：**Cheng-I Wu（[Imbad0202](https://github.com/Imbad0202)）**。  
上游项目：<https://github.com/Imbad0202/academic-research-skills>  
许可证：**CC-BY-NC-4.0（仅限非商业用途）**。

本仓库保留上游 `LICENSE`、`NOTICE.md`、`CITATION.cff` 和 `THIRD_PARTY.md`。DSH 适配层由 NyankoSong 维护，同样以 CC-BY-NC-4.0 发布。

---

## English

Academic Research Skills (ARS) for DeepSeek Harness, generated from pinned upstream releases. The current version and full upstream commit are recorded in `source.lock.json`.

### Start here

Install and enable the plugin, then type `/` in a new session and choose `/ars-plan` or `/ars-full`. You can also ask naturally to write, review, or screen academic papers.

The bundle provides five model skills and sixteen commands. Because the five skills are also user-invocable, the `/` menu shows 21 entries.

### Install

Web GUI: **Plugins → Add plugin**, paste the repository URL or a local absolute/`link:` path, install, and choose **Enable now**. GUI installs apply immediately; open a new session if the menu has not refreshed.

```bash
dsh plugin --profile web add github:NyankoSong/dsh-academic-research-skills-auto
```

### Update

Actions updates the repository, not an installed DSH bundle. Reinstall the bundle and restart the profile to update.

### Skills and commands

- Skills: `deep-research`, `academic-paper`, `academic-paper-reviewer`, `academic-pipeline`, `sr-screener`.
- Start: `/ars-plan`, `/ars-outline`, `/ars-full`.
- Review/revision: `/ars-reviewer`, `/ars-revision`, `/ars-revision-coach`, `/ars-rebuttal-audit`.
- Literature: `/ars-lit-review`, `/ars-3w`.
- Paper parts: `/ars-abstract`, `/ars-format-convert`, `/ars-citation-check`, `/ars-disclosure`.
- Reading state: `/ars-mark-read`, `/ars-unmark-read`, `/ars-cache-invalidate`.

### Data, coexistence, and limits

Citation checks may query public resolvers and cache results in `~/.cache/ars/verification.db`; some commands write beside the Material Passport in the paper workspace. Disabling the bundle removes skill entries but does not delete caches or paper artifacts. Keep the older `dsh-academic-research-skills` bundle off to avoid same-name registration conflicts.

Python/Pandoc/tectonic are not installed automatically. Claude Code hooks are not ported. Skill loads add large instruction blocks. Based on Academic Research Skills by Cheng-I Wu; **CC-BY-NC-4.0**, non-commercial only.
