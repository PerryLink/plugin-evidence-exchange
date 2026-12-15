# Plugin Evidence Exchange

> 按 `name@version` 记录 DeepSeek Harness 插件的可验证证据。

**独立、非官方项目。与 DeepSeek 无隶属、无赞助、无背书。**
DeepSeek 与 DeepSeek Harness 是其各自权利人的商标。本项目与 Harness, Inc. 无关。

## 状态

**v0.1.0 — schema、CLI 与 20 条样本 feed。** 这是一个预览版。不是目录、不是排行榜、不是安全分。样本是 20 个由 PerryLink 维护的公开 npm 包；150 条目标与外部采用在后续版本。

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

## 记录与覆盖度

schema 见 [`schema/evidence-0.1.schema.json`](schema/evidence-0.1.schema.json)。核心字段：`subject`、`source`、`license`、`maintainers`、`engines`、`yank`、`review`、`record_hash`。

`verify` 输出 8 个布尔覆盖项：license、maintainers、engines.dsh、integrity、repo+commit、SBOM、provenance、scan/audit。**它们只是字段覆盖度，不是安全/质量分。**

缺失字段表示未采集/未知，不等于安全；没有 `engines.dsh` 表示包未声明，不等于兼容。

## 与其他项目的关系

- **Host Compatibility Baseline**（`dsh-hcb`/`dsh-standards`）——兼容证据，通过 `refs` 引用。
- **Harness Safety Bench / Harness Reliability Bench**——harness 级基准，仅作环境上下文，不转成插件结论。
- **Plugin Advisory Database**（规划）——advisory 的 source of truth；本项目管理 `advisories`/`advisory_feed` 引用，不判受影响版本。
- **testatum / dsh-policy-ledger**——SBOM/安装审计引用来源，不重造。

## 限制

- 记录是 `collected_at` 时的公开元数据，可能过期。
- npm 元数据是自声明；integrity 证明内容一致，不证明安全。
- v0.1 不签名；feed 以 Git release 与 `records_sha256` 锚定，`verify-feed` 校验该锚定。
- 不是漏洞库。

## 许可

- 代码：[Apache-2.0](LICENSE)
- 记录、feed、schema、文档：[CC-BY-4.0](LICENSE-DATA)
