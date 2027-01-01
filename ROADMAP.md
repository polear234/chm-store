# Chm Store 路线图

## 已完成（0.1.0 首个里程碑）

- [x] 读取本地仓库：`index.json` 与直接扫描 `.chm`
- [x] 浏览与搜索（包名/导入名/描述/作者）
- [x] 安装（校验、暂存替换、`requires` 依赖、循环检测）
- [x] 更新（单个/全部，版本比较）
- [x] 卸载（按包名/导入名，登记文件同步）
- [x] 本地 `.chm` 文件直接安装
- [x] App Craft Pro V3.0 UI，体检 100/100
- [x] CBE 与解释器 smoke 测试

## 已完成（0.2.0）

- [x] 依赖版本约束求值（与 chmm 约束语法对齐）
- [x] 已安装包依赖冲突检测与升级拒绝
- [x] `/api/constraints/check` 与 UI 约束展示
- [x] 约束矩阵与冲突场景 smoke 测试

## 已完成（0.3.0）

- [x] CLI 参数入口：`--version` / `--help` / `list` / `search` / `install` / `update` / `uninstall`
- [x] `--repo` / `--packages` 临时覆盖，以及解释器 `CHM_STORE_ARGS`
- [x] CLI 与 HTTP API 共用安装/更新/卸载实现，smoke 覆盖两种模式

## 已完成（0.4.0）

- [x] 操作历史持久化（`.chm-store-history.json`，安装/更新/卸载，最多 100 条，损坏回退）
- [x] `GET /api/history`、`/api/health` 的 `history_count`、UI“安装历史”卡片与刷新
- [x] CLI `history` 命令与两种运行模式的 smoke 覆盖

## 已完成（0.5.0）

- [x] 依赖图：`POST /api/graph` 汇总仓库包与已安装包，返回节点、边、状态计数
- [x] 更新日志：`GET /api/updates` 返回成功更新记录
- [x] UI“依赖与更新”页：依赖图按包分组、状态徽标、更新日志与刷新分析
- [x] CBE/解释器 smoke 与 UI 100/100 覆盖

## 已完成（0.6.0）

- [x] 读取 `chm.json` 的 `changelog` 字段（扫描/索引/详情/更新日志）
- [x] 包详情“更新说明”与更新日志条目下方的版本匹配 changelog 展示
- [x] smoke 覆盖扫描/索引/更新日志 changelog，CBE/解释器通过，UI 100/100

## 已完成（0.7.0）

- [x] `POST /api/graph/path` 依赖路径查找（多跳/同节点/无路径/参数校验）
- [x] 依赖图筛选（包名/依赖名/状态）与路径高亮交互
- [x] CBE/解释器 smoke 与 UI 100/100 覆盖

## 已完成（0.8.0）

- [x] `POST /api/graph/export` 依赖图导出（Mermaid / Graphviz DOT / JSON，默认 JSON，非法格式校验）
- [x] UI 导出格式选择、复制与下载按钮（Clipboard API + 回退）
- [x] CBE/解释器 smoke 与 UI 100/100 覆盖

## 下一步

- [ ] 从 GitHub 仓库/URL 拉取 `.chm` 与仓库索引
- [ ] 多版本仓库与更细的更新计划
- [ ] 压缩（deflate）`.chm` 条目支持
- [ ] 包签名与 SHA256SUMS 校验
- [ ] 原生窗口壳
- [ ] UI 细节增强：依赖图 SVG 导出（当前已支持文本格式）
