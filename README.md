# ScoreTracker · 成绩追踪分析工具（Rust / Tauri 版）

> **Rust 版**（Tauri 2 + 原生 HTML/CSS/JS + ECharts + SQLite）。单文件 exe 约 4.7 MB，依赖系统自带 WebView2，双击即用。
>
> 同一套功能的另一实现：**Python 版**（Flet + Plotly）→ https://github.com/Tianyuyingchen/ScoreTracker-Python 。两版的 `score.db` 表结构与 CSV 表头完全一致，数据可互换、可互相导入。

![Rust](https://img.shields.io/badge/Rust-1.93-000000?logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/UI-Tauri%202-FFC131?logo=tauri&logoColor=black)
![SQLite](https://img.shields.io/badge/Storage-SQLite%20(local)-003B57?logo=sqlite)
![Platform](https://img.shields.io/badge/Platform-Windows%20desktop-5B86C2)
![Size](https://img.shields.io/badge/exe-4.7%20MB-66A89A)

## 下载

Windows x64 单文件，双击即用（无需安装、无需 Python/Rust 环境，仅依赖系统自带 WebView2）：

**https://github.com/Tianyuyingchen/ScoreTracker-Rust/releases/download/v1.0.0/ScoreTracker_Rust_v1.0.0.exe**

> 仓库内只存放源代码与文档，可执行文件以 [Releases](https://github.com/Tianyuyingchen/ScoreTracker-Rust/releases) 附件形式分发。

## 功能一览

- **六科成绩录入**：语文 / 数学 / 英语（满分 150）、物理 / 化学 / 生物（满分 100）；分数支持小数（最多两位）。化学、生物区分「赋分前原始分」与「赋分后最终分」，总分同时给出赋前、赋后两种口径（由 Rust 计算，前端只读）。
- **11 张成绩图**：六科最终得分合并对比、赋后总分、赋前总分、六科单科各 1 张、化学赋前/赋后对比、生物赋前/赋后对比。
- **7 张排名图**：六科单科排名合并 + 六科各 1 张，纵轴反向（越小越靠上），页面常驻「排名数值越小代表成绩越好」。
- **悬浮提示**：鼠标移到节点显示「考试名称 | 考试日期」，成绩图再加「分数」与**得分率**（如 `得分率：69.0%（103.5/150）`，单科按本科满分、总分按 750），排名图显示「排名：N」。
- **点击节点 → 右侧详情面板**：平滑滑出，展示六科成绩（化/生含原始分）、赋前赋后总分、总排名、六科排名、备注；**仅备注可编辑**，分数与排名统一在成绩数据表里改。
- **成绩数据表**：查看全部记录，支持整条编辑与删除（删除有确认框）。
- **导入导出**：CSV 导出 / 导入（同名考试提示「覆盖 / 跳过」）、当前图表导出 PNG、全部图表 + 成绩明细导出 PDF（19 页：1 页表格 + 18 张图）。
- **亮 / 暗双主题**：右上角一键切换，侧栏、顶栏、标签、图表（含网格与文字色）、弹窗、面板、表格同步，0.25 s 过渡。
- **纯本地**：无网络请求、无账号、无云同步；ECharts 本地内置；`score.db` 落在 exe 同级目录。

## 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 后端 | Rust（Tauri 2 Command） | 全部校验、持久化、文件 IO |
| 数据库 | `rusqlite`（bundled） | 静态编译 SQLite，单文件 `score.db`，21 列（分数 REAL / 排名 INTEGER） |
| CSV | `csv` crate | 中文表头，`utf-8-sig` 编码，与 Python 版逐字一致 |
| PDF | 自研 PDF 写入器（`src-tauri/src/pdf.rs`） | A4 横向多页，每页嵌入一张 JPEG，不依赖字体与外部渲染器 |
| 前端 | 原生 HTML / CSS / JavaScript | 无构建步骤、无框架 |
| 图表 | ECharts 5.5.1（本地内置） | 原生 tooltip / 点击事件，PNG 走 `getDataURL` |

## 界面配色

遵循 [`docs/UI配色基准.md`](docs/UI配色基准.md)：低饱和、容器直角、按钮 9 px 圆角、侧栏按钮无边框仅 hover 填充、禁止纯黑纯白与高饱和撞色。六科折线各有固定色值（亮 / 暗两套）。

| 用途 | 亮色 | 暗色 |
| --- | --- | --- |
| 页面底色 | `#F7F8FA` | `#1A1D24` |
| 卡片 / 面板 | `#FFFFFF` | `#242831` |
| 次级面 | `#F2F3F6` | `#2C303A` |
| 主色 | `#5B86C2` | `#6B97D4` |
| 正文 / 次要文字 | `#2D333F` / `#646B79` | `#E5E7EB` / `#A8AEB8` |
| 分隔线 | `#E1E4EB` | `#383D48` |

## 构建

前置：Rust stable（MSVC 工具链）、MSVC Build Tools（含 Windows SDK）、系统 WebView2（Win10/11 自带）。

```powershell
cd src-tauri
cargo build --release
# 产物：src-tauri\target\release\score-tracker.exe
```

前端资源在编译时由 `tauri::generate_context!()` 内嵌，**改完 `src/` 下的文件需重新 `cargo build --release`**。
如需安装包/更新器，可另装 `@tauri-apps/cli` 执行 `tauri build`；本项目用 `cargo build` 即可得到可直接分发的单文件 exe。

## 自检与诊断

```powershell
.\score-tracker.exe --selftest      # 后端全链路自检（20 项断言，用临时库，不碰真实数据）
.\score-tracker.exe --dump          # 打印数据目录与记录数
$env:ST_SELFTEST_DIR="D:\tmp\st"; .\score-tracker.exe --selftest   # 保留自检产物以便复核
```

自检覆盖：建库/新增、赋前赋后总分（含小数）、超满分/缺排名/空名称校验、备注保存、编辑、CSV BOM 与表头、CSV 往返、PDF 结构（文件头/尾/目录对象/体积）、图表数据点、空排名场景、删除。

## 目录结构

```
ScoreTracker-Rust/
├─ src/                      # 前端（编译期内嵌）
│  ├─ index.html
│  ├─ css/style.css
│  ├─ js/theme.js            # 亮暗色板（CSS 变量与 ECharts 共用）
│  ├─ js/charts.js           # 11 张成绩图 + 7 张排名图
│  ├─ js/main.js             # 状态、渲染、弹窗、校验、导入导出
│  └─ assets/echarts.min.js
├─ src-tauri/
│  ├─ Cargo.toml / Cargo.lock
│  ├─ build.rs               # tauri-build + exe 图标
│  ├─ tauri.conf.json
│  ├─ capabilities/default.json
│  ├─ icons/icon.ico
│  └─ src/                   # main / db / csvio / pdf / commands / selftest
├─ docs/UI配色基准.md
├─ 使用手册.md                # 面向使用者的完整手册（十三章）
└─ .gitignore                # target/gen、score.db、export/、release/*.exe 均不入库
```

> 可执行文件不在仓库内，见上方「下载」或 Releases 页面。

## 使用手册

界面总览、录入字段与校验、18 张图说明、悬浮与详情面板、备注编辑、数据表增删改、导入导出、主题、备份迁移、FAQ 见 [`使用手册.md`](使用手册.md)。

## 数据说明

- 纯本地 SQLite 单文件 `score.db`，与 `export/` 一起落在 exe 同级目录；均已加入 `.gitignore`。
- 备份：复制 `score.db`（或整个目录）即可。
- 与 Python 版（https://github.com/Tianyuyingchen/ScoreTracker-Python ）数据互通：表结构同为 21 列，CSV 表头一致，可直接互换 `score.db` 或用 CSV 中转。

## 版本

- **v1.0.0**：Rust / Tauri 版首发。六科成绩与排名追踪、11 + 7 张图表、tooltip（名称·日期·数值·得分率）、点击滑出详情面板（仅改备注）、成绩数据表增删改、CSV 导入导出（覆盖/跳过）、PNG 导出、19 页 PDF、亮暗主题全局同步；后端 `--selftest` 20 项全通过。
