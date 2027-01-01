# Changelog

## 0.8.0

- 新增 `POST /api/graph/export`：把依赖图导出为 Mermaid（`flowchart LR`）、Graphviz DOT（`digraph chronospp`）或 JSON；返回 `format`、`filename`、`content`、`nodes`、`edges`，`format` 省略时默认 `json`，非法格式返回 400。
- 导出内容包含节点版本、边约束与状态标签；DOT 对名称/约束做转义；Mermaid 对缺失依赖补占位节点并转义特殊字符。
- 工作台“依赖与更新”页新增导出格式选择、“复制”和“下载”按钮；复制优先使用 Clipboard API 并带 `execCommand` 回退，下载保存为 `dependency-graph.mmd` / `.dot` / `.json`。
- smoke 测试新增 JSON/DOT/Mermaid 导出、默认格式与非法格式断言，以及 UI 导出控件静态断言；CBE 与解释器两种模式通过；UI 体检 100/100。
- 版本号提升到 `0.8.0`；README、ROADMAP 与根文档同步。

## 0.7.0

- 新增 `POST /api/graph/path`：按当前依赖图做广度优先查找，返回 `found`、最短路径 `path` 与路径上的边；支持多跳、同节点、无路径与缺少参数校验。
- 依赖图新增交互：按包名/导入名/依赖名筛选、按状态筛选（已满足/可安装/版本不满足/仓库版本不满足/缺少依赖）；选择起点和终点后高亮依赖路径上的节点与边，并显示路径摘要或未找到提示。
- 工作台“依赖与更新”页新增筛选工具栏、起点/终点选择器、“高亮路径”和“清除路径”按钮。
- smoke 测试新增多跳路径、无路径、同节点、缺少 `from`/`to` 参数断言与 UI 控件静态断言；CBE 与解释器两种模式通过；UI 体检 100/100。
- 版本号提升到 `0.7.0`；README、ROADMAP 与根文档同步。

## 0.6.0

- 读取 `chm.json` 的可选 `changelog`（字符串或非空字符串数组）：`/api/packages`、扫描仓库、索引仓库与已安装包元数据均带规范化后的 `changelog`；非法格式在校验时报错。
- `/api/updates` 为每条成功更新记录附带对应更新版本的包内 `changelog`（优先匹配已安装版本，其次匹配仓库同版本条目；找不到匹配版本时不附带说明）。
- 工作台包详情新增“更新说明”，更新日志条目下方显示对应版本的 changelog 文本。
- smoke 测试新增扫描/索引 changelog、更新日志 changelog 版本匹配（仓库继续前进后仍保留已更新版本的说明）断言；CBE 与解释器两种模式通过；UI 体检 100/100。
- 版本号提升到 `0.6.0`；README、ROADMAP 与根文档同步。

## 0.5.0

- 新增依赖图：`POST /api/graph` 汇总当前仓库包与已安装包，返回节点、依赖边和状态计数；边状态按已安装目标版本或仓库版本对约束求值，分为 `satisfied` / `available` / `unsatisfied` / `incompatible` / `missing`，已安装但不在仓库中的包作为 `in_repo: false` 节点出现。
- 新增 `GET /api/updates`：从操作历史中筛出成功的更新记录（最新在前）。
- 工作台新增“依赖与更新”页：左侧按包分组展示依赖图、版本与状态徽标，右侧展示更新日志；支持刷新分析，导航在包商店/已安装/依赖与更新/使用说明之间切换。
- smoke 测试新增依赖图初始/安装后/冲突仓库/已安装但不在仓库节点、更新日志初始/更新/跳过/冲突断言；CBE 与解释器两种模式通过；UI 体检 100/100。
- 版本号提升到 `0.5.0`；README、ROADMAP 与根文档同步。

## 0.4.0

- 新增**操作历史**：成功的安装、更新、卸载会追加到 `<packages>/.chm-store-history.json`，记录时间、动作、包名、导入名、版本、更新 from/to、来源与依赖列表；最多保留 100 条（超过时丢弃最旧记录），文件损坏时按空历史回退。
- 新增 `GET /api/history`（最新在前，返回 `total` 与 `entries`）与 `/api/health` 的 `history_count`；右侧新增“安装历史”卡片与刷新按钮，安装/更新/卸载后自动刷新，时间按本地时间显示，重启后仍保留。
- CLI 新增 `chm-store history`，按最新在前显示安装/更新/卸载记录（含依赖与 `[本地文件]` 标记）。
- 修复 CBE/解释器下无参数启动时 `cliArgs()` 对短参数数组的越界读取（改为嵌套判断）；同时把 `versionParts`、`findByImport` 与依赖已安装判断中依赖 `&&` 短路保护的写法改为嵌套判断，兼容当前 Chronospp 不求值短路的语义。
- smoke 测试新增安装/更新/跳过/冲突/卸载/本地文件历史、100 条上限截断、损坏历史回退、CLI `history` 覆盖；CBE 与解释器两种模式通过；UI 体检 100/100。
- 版本号提升到 `0.4.0`；README、ROADMAP 与根文档同步。

## 0.3.0

- 发布流水线：新增 GitHub Actions Release 工作流，tag 推送时构建 Windows amd64 可执行文件与 MSI（安装到 Program Files，自动把安装目录加入系统 PATH）、Linux amd64/arm64 二进制、deb（wrapper 安装到 `/usr/local/bin/chm-store`，UI 在 `/usr/share/chm-store/ui`）与 tar.gz；Windows/Linux 均运行 CBE 与解释器 smoke。
- 新增命令行参数入口：`chm-store.exe --version` / `--help`、`list`、`search [关键词]`、`install <包名|文件.chm>`、`update [包名]`、`uninstall <包名|导入名>`；不带参数时仍启动本地 Web 服务。
- 新增全局选项 `--repo <目录>` 与 `--packages <目录>`，临时覆盖仓库和安装目录；解释器下可用 `CHM_STORE_ARGS` 传入参数。
- Windows 下通过 FFI 读取 `GetCommandLineA`，Unix 下读取 `/proc/self/cmdline`，与 TinyGit 的参数读取方式一致。
- 将安装、更新、卸载逻辑提取为 `installFromRequest` / `updatePackages` / `uninstallPackage`，HTTP API 与 CLI 共用同一套实现，保持原有 API 行为与错误文案。
- smoke 测试新增 CLI 覆盖：版本/帮助/空列表/搜索/安装（含依赖与本地 `.chm`）/更新/卸载/错误退出；CBE 与解释器两种模式通过。
- `APP_VERSION` 升为 `0.3.0`；README 增加命令行用法与边界说明。

## 0.2.0

- 新增依赖版本约束求值：`requires` 支持包名数组（通配 `*`）和 `{包名: 约束}` 对象；移植 chmm 的 `versionSatisfies` 规则（`*`、精确版本、`!=`、`>=`、`<=`、`>`、`<`、`=`、`^`、`~`、空格与、`||` 或），版本比较支持 `v` 前缀与 `-`/`+` 后缀截断。
- 安装/更新依赖时校验父包约束：已安装版本满足约束时跳过或按需升级；仓库版本不满足时报 `依赖版本不满足`（包含已安装版本信息）。
- 新增已安装包冲突检测：目标版本会破坏其它已安装包的 `chm.json` 约束时拒绝安装/升级并报 `依赖冲突`；`/api/update` 更新全部时把失败记入 `errors`，其它包继续。
- `/api/packages` 新增 `requirements: [{name, constraint}]`（保留 `requires` 包名数组兼容旧 UI/调用）；UI 卡片与详情展示带约束的依赖；新增 `POST /api/constraints/check` 约束检查 API。
- 版本号提升到 0.2.0；新增约束矩阵、真实约束安装、依赖版本不满足、已安装包冲突阻止升级、本地文件约束校验等 smoke 覆盖。
- 文档：README 功能/API/测试/边界、ROADMAP、CHANGELOG 同步；UI 通过 App Craft Pro 体检 100/100。

## 0.1.0

- 首个里程碑：本地 Web 包商店。
- 新增 `GET /api/health`、`GET/POST /api/packages`、`GET /api/installed`、`POST /api/install`、`POST /api/update`、`POST /api/uninstall`。
- 仓库读取支持 chm-studio 生成的 `index.json`，没有索引时直接扫描 `.chm`；无法读取的包收集到 `errors`。
- 安装支持 ZIP store 读取、路径安全校验、CRC32 校验、`chm.json` 与入口校验、索引 `sha256` 校验、暂存目录替换与失败清理。
- 支持 `requires` 依赖递归安装、循环依赖检测、已安装依赖版本不旧于仓库时跳过。
- 支持按点分版本号比较的单个/全部更新，以及按包名/导入名卸载；登记文件兼容 chmm 的 `.chmm-registry.json`。
- 新增 App Craft Pro V3.0 UI（日光/暗夜、液态玻璃、0.20s 原位缩放详情、飞珠、星花完成礼、棱镜开屏）；体检 100/100。
- 新增 `tests/smoke.mjs`：CBE 与解释器两种模式均通过（真实 ZIP `.chm`、依赖、搜索、更新、卸载、本地文件安装、错误路径）。
