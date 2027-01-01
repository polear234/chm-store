# Chm Store

用 Chronospp 编写的本地 `.chm` 包商店：读取本地仓库里的包，浏览、搜索，并把包装到本机 Chronospp 的包目录。全部逻辑在本机完成，不依赖云端。

## 当前功能（0.8.0）

- **浏览**：优先读取仓库里的 `index.json`（chm-studio 的 `POST /api/index` 生成）；没有索引时直接扫描目录下的 `.chm`，无法读取的包记录在 `errors`，不影响其它包。
- **搜索**：按包名、导入名、描述、作者做不区分大小写的子串过滤。
- **安装**：解析 `.chm`（ZIP store 模式），检查包内路径、CRC32、`chm.json` 与入口文件；仓库索引带 `sha256` 时校验摘要；先解压到暂存目录，再替换 `~/.chronos/packages/<import>`。
- **依赖与版本约束**：按 `chm.json` 的 `requires` 先安装仓库里的依赖；`requires` 可以是包名数组，也可以是 `{ "包名": "约束" }` 对象。约束语法与 chmm 对齐：`*`、精确版本、`!=`、`>=`、`<=`、`>`、`<`、`=`、`^`、`~`，空格分隔为「与」，`||` 分隔为「或」；检测循环依赖，已安装依赖满足约束且不旧于仓库版本时跳过；依赖版本不满足时报 `依赖版本不满足`。
- **冲突检测**：安装/更新目标版本前，会检查所有已安装包的 `chm.json` 中对同一包的版本约束；目标版本会破坏别的已安装包时拒绝安装/升级并报 `依赖冲突`。`/api/update` 更新单个包时直接返回错误，更新全部时把失败写入 `errors`，其余包继续处理。
- **更新**：按点分版本号比较，只升级仓库里版本更高的包；支持更新单个包和更新全部已安装包；已是最新版本会列入 `skipped`。
- **卸载**：按包名或导入名卸载，删除安装目录并从 `.chmm-registry.json` 移除登记；也能发现旧版 chpp/chmm 直接放进包目录、没有登记项的包。
- **操作历史**：每次成功的安装（含依赖列表与来源）、更新（from → to）和卸载都会追加到 `~/.chronos/packages/.chm-store-history.json`，最多保留 100 条；`GET /api/history` 与右侧“安装历史”卡片按最新在前展示，重启后仍可查看。失败或跳过的操作不记录，历史文件损坏时按空历史处理，写入历史失败不会影响已经成功的安装/卸载。
- **依赖图与更新日志**：`POST /api/graph` 按当前仓库版本与已安装版本计算每个包的依赖边，状态分为已满足、可安装、版本不满足、仓库版本不满足、缺少依赖；`POST /api/graph/path` 查找两个包之间的依赖路径；`POST /api/graph/export` 把依赖图导出为 Mermaid、Graphviz DOT 或 JSON；`GET /api/updates` 返回成功的更新记录，并附带对应更新版本的包内 `changelog`。工作台“依赖与更新”页支持按包名/依赖名筛选、按状态筛选、选择起点/终点高亮依赖路径、复制或下载导出内容，并显示更新日志与更新说明；包详情也显示“更新说明”。
- **本地文件安装**：`POST /api/install` 传 `file` 可以直接安装仓库外的 `.chm`。
- **本地工作台 UI**：App Craft Pro V3.0 风格，日光/暗夜双模式、液态玻璃、0.20s 原位缩放详情、安装飞珠、星花完成礼、棱镜开屏与响应式布局。
- **与 chmm 兼容**：安装目录和登记文件沿用 chmm 约定：`~/.chronos/packages/<import>` 与 `~/.chronos/packages/.chmm-registry.json`；可用 `CHMM_PACKAGES_DIR` 覆盖。
- **命令行入口**：`chm-store.exe` 支持 `--version`、`--help`、`list`、`search`、`install`、`update`、`uninstall`、`history`，无需启动 HTTP 服务即可查询和安装包；`--repo` / `--packages` 可临时覆盖仓库与安装目录。

## 运行

在 `chronospp-apps/chm-store` 目录：

```bash
# 解释器
chpp run chm-store.chpp

# 原生可执行文件（Windows 内置 TinyCC，不需要 Go）
chpp cbe chm-store.chpp -o chm-store.exe
./chm-store.exe
```

打开 <http://localhost:8790>。可用环境变量：

- `CHM_STORE_PORT`：监听端口，默认 `8790`
- `CHM_STORE_UI`：UI 目录，默认 `ui`
- `CHM_STORE_REPO`：默认仓库目录，默认 `repo`；也可以每次请求在界面/请求体里传 `repo`
- `CHMM_PACKAGES_DIR`：安装目录，默认 `~/.chronos/packages`

仓库目录可以这样准备：

```bash
# 用 chm-studio 扫描目录里的 .chm，生成 index.json
curl -X POST http://localhost:8787/api/index \
  -H "Content-Type: application/json" \
  -d '{"dir":"path/to/repo"}'
```

也可以只把 `.chm` 文件放进目录，不生成 `index.json`，chm-store 会直接扫描。

### 安装包（Releases）

每个版本同时发布：

- Windows：`chm-store-<版本>-windows-amd64.msi`（安装到 `Program Files\Chronospp Chm Store`，自动把安装目录加入系统 PATH）、portable `.zip` 与独立 `chm-store.exe`。
- Linux：`chm-store_<版本>_amd64.deb` / `_arm64.deb`（wrapper 安装到 `/usr/local/bin/chm-store`，二进制在 `/usr/local/lib/chm-store`，UI 在 `/usr/share/chm-store/ui`）与 linux `.tar.gz`；`chm-store` 命令直接在 PATH 中。
- 发布由 GitHub Actions 在 tag 推送时构建，并在 Windows/Linux 上分别跑 CBE 与解释器 smoke。

## 命令行

不带参数运行会启动 Web 服务；带子命令时执行一次性 CLI 操作：

```bash
# 查看版本与帮助
./chm-store.exe --version
./chm-store.exe --help

# 列出已安装的包（默认 ~/.chronos/packages）
./chm-store.exe list

# 搜索仓库里的包（默认仓库为 CHM_STORE_REPO 或 repo）
./chm-store.exe --repo path/to/repo search alpha

# 安装仓库里的包或本地 .chm 文件
./chm-store.exe --repo path/to/repo --packages path/to/packages install alpha
./chm-store.exe --repo path/to/repo --packages path/to/packages install path/to/gamma.chm

# 更新全部或指定已安装包
./chm-store.exe --repo path/to/repo update
./chm-store.exe --repo path/to/repo update alpha

# 按包名或导入名卸载
./chm-store.exe uninstall alpha

# 查看最近的操作历史（按最新在前）
./chm-store.exe history
```

解释器下 `chpp run` 不会把额外参数传给脚本，可用 `CHM_STORE_ARGS` 传入参数：

```bash
CHM_STORE_ARGS="--repo path/to/repo search alpha" chpp run chm-store.chpp
CHM_STORE_ARGS="--packages path/to/packages list" chpp run chm-store.chpp
```

## 后端 API

| 方法 | 路径 | 请求体 | 说明 |
|---|---|---|---|
| GET | `/api/health` | — | 健康检查，返回版本、默认仓库与安装目录 |
| GET / POST | `/api/packages` | `{"repo":"...","q":"..."}`（均可省略） | 列出/搜索包，带 `installed`、`installed_version`、`update_available`；界面统一用 POST |
| GET | `/api/installed` | — | 列出已安装包（合并登记文件与目录扫描） |
| GET | `/api/history` | — | 列出最近的操作历史（最新在前，最多 100 条） |
| GET | `/api/updates` | — | 列出成功的更新记录（最新在前），每条附带对应版本的 `changelog` |
| POST | `/api/graph` | `{"repo":"..."}`（可省略） | 计算当前仓库与已安装包的依赖图，返回节点、边、状态计数 |
| POST | `/api/graph/path` | `{"repo":"...","from":"...","to":"..."}` | 查找两个包之间的依赖路径；返回 `found`、`path` 与路径上的边 |
| POST | `/api/graph/export` | `{"repo":"...","format":"mermaid|dot|json"}`（`format` 默认 `json`） | 导出依赖图文本，返回 `format`、`filename`、`content`、`nodes`、`edges` |
| POST | `/api/constraints/check` | `{"version":"1.2.3","constraint":">=1.0.0 <2.0.0"}` | 检查版本是否满足约束（与安装器同一套规则），返回 `satisfies` |
| POST | `/api/install` | `{"name":"包名","repo":"..."}` 或 `{"file":"路径.chm"}` | 安装仓库里的包或本地 `.chm` |
| POST | `/api/update` | `{"name":"包名"}`（省略则更新全部） | 升级有更高版本的已安装包 |
| POST | `/api/uninstall` | `{"name":"包名"}` 或 `{"import":"导入名"}` | 卸载并删除安装目录 |

说明：CBE 的 `server` 模块目前不会把查询串从路由匹配里剥掉，所以界面统一用 `POST /api/packages` 传 `repo` 和 `q`；GET 无查询串与解释器下的查询串仍可用。

## 测试

```bash
# CBE 原生可执行文件（默认）
node tests/smoke.mjs

# 解释器路径
CHM_STORE_MODE=interpreter node tests/smoke.mjs
```

测试会在临时目录里生成真实 ZIP store 格式的 `.chm`（alpha 依赖 beta，delta/consumer/epsilon 带版本约束，另有一个损坏文件），然后验证：健康检查、UI 静态页与依赖图交互/导出控件、约束矩阵（与 chmm 的 `TestVersionSatisfies` 对齐）、扫描仓库、索引仓库、搜索（英文/中文）、包内 changelog（扫描/索引/安装后版本匹配）、依赖图（初始/安装后/冲突仓库/已安装但不在仓库的节点）、依赖路径（多跳、无路径、同节点、缺少参数）、依赖图导出（JSON/DOT/Mermaid、默认 JSON、非法格式拒绝）、更新日志（更新/跳过/冲突与 changelog 展示）、安装及依赖约束、依赖版本不满足、已安装包冲突（阻止 beta/alpha 升级）、更新单个、更新全部、按包名/导入名卸载、本地文件安装、操作历史（安装/更新/跳过/失败/卸载/本地文件、100 条上限、损坏文件回退）、错误路径，以及 CLI 的 `--version` / `--help` / `list` / `search` / `install` / `update` / `uninstall` / `history`（含本地文件安装与错误退出）。

UI 体检：

```bash
node "$HOME/.dsh/skills/app-craft-pro/scripts/audit.mjs" ui/index.html
```

当前结果：**100 / 100，0 FAIL，0 WARN**。

## 已知边界

- 只支持 ZIP **store**（未压缩）条目；遇到压缩的 `.chm` 会明确报错，后续可加 deflate。
- 目前只从本地仓库目录读取，不直接下载 GitHub 仓库。
- 仓库中每个包名只有一个版本，依赖约束只能在这个版本上求值；安装/更新依赖时，若仓库版本不满足父包约束会报错，不会自动寻找历史版本。
- 依赖约束以归档内 `chm.json` 为准；chm-studio 当前生成的 `index.json` 若只保存了依赖名数组，浏览界面会显示为无约束（`*`），实际安装/更新仍按归档清单校验。
- `update` 只升级包本身及其依赖，不单独升级未被要求更新的依赖；依赖被升级前会检查已安装包的约束。
- 安装不做签名校验；`sha256` 仅在仓库索引提供时核对归档本身。
- 安装替换是暂存目录 + 备份改名；失败时会尽量恢复旧目录，但不提供跨多包的全局事务。
- 操作历史只记录成功的显式操作；依赖被顺带安装/更新时不单独记一条，挂在顶层安装的 `dependencies` 字段里；失败或跳过的操作不记录。
- 依赖图按仓库当前版本与已安装版本计算，状态针对“目标依赖是否被已安装版本满足”；不表示源包本身已安装或可更新（节点徽标单独显示）；已安装但不在仓库中的包也会作为 `in_repo: false` 节点出现。
- 依赖路径使用当前依赖图的边做广度优先查找（最短边数路径）；同一起点终点返回只含该节点的路径；找不到路径返回 `found: false` 与空 `path`/`edges`。
- 依赖图的筛选与路径高亮在前端基于 `/api/graph` 与 `/api/graph/path` 的结果完成，不改变仓库或安装状态。
- 依赖图导出为文本格式：JSON 与 `/api/graph` 同结构；DOT 带节点版本与边约束/状态标签；Mermaid 使用 `flowchart LR`，缺失依赖会补占位节点。导出不改变仓库或安装状态；复制依赖浏览器剪贴板权限，下载由浏览器保存为 `dependency-graph.*`。
- 更新日志列表来自操作历史里的成功 `update` 记录；每条记录附带更新版本的 `changelog`（优先读取已安装且版本匹配的清单，其次读取仓库中同版本的条目，找不到匹配版本时不显示说明）。`changelog` 来自 chm-studio 校验并写入仓库索引的 `chm.json` 可选字段。
- CBE 当前对 `try` 块内的 `continue`/`break` 处理有问题，本应用已避开这种写法。
- CLI 已有参数入口，但尚未提供原生窗口壳；`--repo` / `--packages` 只作用于本次 CLI 调用，启动服务时仍通过环境变量配置。

## 目录

```text
chm-store/
├── chm-store.chpp      # Chronospp 后端：仓库扫描、搜索、安装/更新/卸载
├── chm-store.exe       # CBE 原生构建（Windows）
├── ui/index.html       # App Craft Pro V3.0 本地工作台
├── tests/smoke.mjs     # CBE + 解释器端到端 smoke 测试
├── README.md
├── CHANGELOG.md
└── ROADMAP.md
```

## License

[MIT](LICENSE) — 你可以使用、修改和分发这个项目，保留版权与许可声明即可。

---

<p align="center">
  Built by <a href="https://github.com/polear234">@polear234</a>
</p>
