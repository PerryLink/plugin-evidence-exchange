# Plugin Evidence Exchange

> 按 `name@version` 记录 DeepSeek Harness 插件的可验证证据。

**独立、非官方项目。与 DeepSeek 无隶属、无赞助、无背书。**
DeepSeek 与 DeepSeek Harness 是其各自权利人的商标。本项目与 Harness, Inc. 无关。

## 状态

**v0.2.0 — schema 0.1、CLI 与 275 条 feed（2026-12-18 刷新）。** 这是一个预览版。不是目录、不是排行榜、不是安全分。feed 覆盖 275 条精确 `name@version`：143 条 HCB 声明兼容行、116 个 HCB runtime-tested 身份（0.3.0-rc.2/rc.3），以及 20 个 PerryLink 固定样本版本（其中 4 个与 runtime 集合重合）。外部采用与纠错 PR 流程仍待后续。

## 问题

对某个 `name@version`，license、maintainers、engines、npm integrity、git commit、SBOM、provenance、扫描结果、advisory 分散各处；目录各有各的分数，不暴露可复用证据。

本项目只记录**事实与引用**：每条带来源 URL 与内容哈希。消费方按 `name@version` join，重算 record hash，并可选校验 npm tarball integrity。

## 范围

**包含**：精确 `name@version`（v0.1 为 npm 已发布包）的 license、公开 maintainers、engines、npm integrity、repo/commit、链接、SBOM/provenance/扫描/审计/advisory/兼容证据引用、确定性哈希、静态 feed、CLI。

**不包含**：市场 UI、搜索后端、安装、排名/推荐；执行或扫描插件代码；安全评分/认证/背书；复制目录数据；编造缺失字段；通用包注册表或支付。

## 安装

npm 发布尚在准备中，可先从 GitHub 安装：

```sh
npm install -g github:PerryLink/plugin-evidence-exchange
plugin-evidence-exchange --version
```

需要 Node.js 22+，无运行时依赖。

## 快速开始

```sh
plugin-evidence-exchange validate feeds/v0.1/evidence.jsonl
plugin-evidence-exchange verify-feed feeds/v0.1
plugin-evidence-exchange verify records/dsh-hcb/0.14.0.json
plugin-evidence-exchange verify records/dsh-hcb/0.14.0.json --online
plugin-evidence-exchange summary feeds/v0.1/evidence.jsonl
plugin-evidence-exchange diff a.json b.json
plugin-evidence-exchange build --records records --out feeds/v0.1
```

`validate` 会执行自带 schema 并做语义校验（精确 id、record hash、SRI 格式、npm registry tarball URL）；`verify-feed <dir>` 校验 `index.json` 的 `count` 与 `records_sha256` 是否匹配 `evidence.jsonl`。

`verify --online` 只接受与 `subject` 精确对应的 `https://registry.npmjs.org/...` tarball 地址，拒绝跳转到其他主机，并要求 integrity 是含 `sha512-` token 的合法 SRI；换取后比较 SHA-512，不解包、不安装、不执行。

`diff` 会先校验两侧记录，再比较除 `record_hash` 外的全部规范字段（maintainers、license.source、links、published_at、yank、review、sboms 及未知扩展字段）。

## 采集来源（2026-12-18）

feed 可从固定版本的公开来源复现：

- **npm registry**：20 个固定 PerryLink 样本版本 + 143 个 HCB 声明行 + 116 个 HCB runtime-tested `name@version` 身份（275 个唯一目标）。
- **HCB**：`PerryLink/dsh-hcb`，固定 commit `09c5946440c409b06e809687fa837497fd25d091`（包版本 `0.16.0`）：
  - `data/matrix.json`：143 行声明兼容矩阵，`latestHost: 0.2.2-rc.3`；SHA-256 `75ed12d679f3ff57fb315ffe7cb062935212b1f75f69d6ba4a33f0f1955ac005`。
  - `data/runtime/index.json`：runtime 层索引，`latestHost: 0.3.0-rc.3`；SHA-256 `1e6980ce5ebebe2d3d302130672f08da83df070b654afcdd86aa41bdc60267b1`。
  - `data/runtime/0.3.0-rc.2/matrix.json`：SHA-256 `4d514ba8905c921a8b8426476c7921f039e40457b1de29085bfed9ed71c29711`；`data/runtime/0.3.0-rc.3/matrix.json`：SHA-256 `8dd7a0ea9c3158fe1186f2085c6a52f71d09e43127a34d858b6757679952f8d9`。两次运行都是 WSL2/Linux x64、`web` 模板、install + dump-config + web boot。
- **advisory feed**：`PerryLink/dsh-advisory-feed` 的 `advisories.json`，固定 commit `a586914be9837e99b77ddac4ec5c2d9afd07db5b`（snapshot `2026-12-17`，36 条，0 条插件专属 CVE）；文件 SHA-256 `d8f5f8d1d017589d5b9c1db2f07633264af3dcc5142d31a04b491f0bc82a2f25`。

这些固定值记录在 [`sources.json`](sources.json) 中，并重复写入每条记录的 `refs`。运行 `node collectors/collect-perrylink.mjs` 可重建 records、feed 与 `sources.json`；`PEX_HCB_DIR` 指向本地 HCB checkout，`PEX_HCB_MATRIX` / `PEX_ADVISORY_FEED` 可覆盖单个文件，`COLLECTED_AT` 固定快照时间。`node scripts/refresh-hcb-refs.mjs` 可用本地 HCB checkout 刷新已有记录的 HCB 引用，无需重新抓取 npm 元数据。

HCB 的声明矩阵与 runtime 层始终是两套数据：runtime 行是额外的证据目标，不并入声明行，也不构成兼容性裁决。runtime pass 只证明该精确版本在指定 host 上完成 install、dump-config 与 web 模板启动；不代表功能、凭据、Windows 或 macOS 证据。

## 记录与覆盖度

schema 见 [`schema/evidence-0.1.schema.json`](schema/evidence-0.1.schema.json)。核心字段：`subject`、`source`、`license`、`maintainers`、`engines`、`refs`、`yank`、`review`、`record_hash`。`refs` 是外部证据引用（`project`、`type`、`id`、`url`、`sha256`、`checked_at`）；本快照每条记录有一条 advisory-feed 引用，143 条另有一条 `hcb-row` 引用，116 条带有 `hcb-runtime-index` 与 163 条跨 host 的 `hcb-runtime-row` 引用。

feed 共 275 条（2026-12-18），全部 `review.status: unreviewed`。advisory-feed 引用只表示检查了该快照，**不表示**该包存在 advisory；runtime 引用只表示检查了哪个 HCB 文件，本身不裁决 pass/fail。缺失字段表示未采集/未知，不等于安全；没有 `engines.dsh` 表示包未声明，不等于兼容。

`verify` 输出 8 个布尔覆盖项：license、maintainers、engines.dsh、integrity、repo+commit、SBOM、provenance、scan/audit。**它们只是字段覆盖度，不是安全/质量分。**

## 与其他项目的关系

- **Host Compatibility Baseline**（`dsh-hcb`/`dsh-standards`）——声明兼容与 runtime-tested 证据，通过 `refs` 引用；本快照固定 HCB commit `09c5946440c409b06e809687fa837497fd25d091`（声明矩阵 + 0.3.0-rc.2/rc.3 runtime 层）。如需 profile 级的 `ready` / `risk` / `unknown` 视图，使用 HCB 的 `hcb readiness <manifest> --target-host <version>`；PEX 仍只做逐版本证据。
- **Harness Safety Bench / Harness Reliability Bench**——harness 级基准，仅作环境上下文，不转成插件结论。
- **Plugin Advisory Database**——已于 2026-12-17 合并入 `dsh-advisory-feed`；本快照通过 `refs` 引用 advisory feed（schema 也仍提供 `advisory_feed` 字段），不判受影响版本。
- **testatum / dsh-policy-ledger**——SBOM/安装审计引用来源，不重造。

## 限制

- 记录是 `collected_at` 时的公开元数据，可能过期。
- npm 元数据是自声明；integrity 证明内容一致，不证明安全。
- v0.1 不签名；feed 以 Git release 与 `records_sha256` 锚定，`verify-feed` 校验该锚定。
- 不是漏洞库。
- runtime 引用是 `web` 模板、WSL2/Linux x64 的 install + dump-config + web boot 证据；Windows/macOS 运行时证据缺失。外部 live 问题（例如上游讨论 [deepseek-ai/deepseek-harness#15866](https://github.com/deepseek-ai/deepseek-harness/discussions/15866)）只作外部事实引用，不编码为记录。本 feed 不是安全认证，也不是官方 DeepSeek 结论；不宣称任何外部消费方/profile 采用（包括“10 个外部 profile”）。

## 许可

- 代码：[Apache-2.0](LICENSE)
- 记录、feed、schema、文档：[CC-BY-4.0](LICENSE-DATA)
