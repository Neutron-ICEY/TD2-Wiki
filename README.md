![TD2 Wiki — 《全境封锁2》中文社区 Wiki](docs/readme-assets/header-phoenix.png)

本仓库维护《全境封锁2》中文社区灰机 Wiki 的站点内容、结构化资料、Lua Reader、浏览器端表单编辑器，以及离线预览与发布工具链。正式游戏资料依据游戏原生定义、本地化与独立验证维护。

<p>
  <a href="https://td2.huijiwiki.com/"><img src="docs/readme-assets/buttons/btn-wiki.png" width="104" height="32" alt="访问 Wiki"></a>
  <br>
  <a href="RIGHTS.md"><img src="docs/readme-assets/buttons/btn-license.png" width="297" height="32" alt="MIT · CC BY-NC-SA 4.0 分项授权"></a>
  <a href="#-从源码运行"><img src="docs/readme-assets/buttons/btn-runtime.png" width="263" height="32" alt="Runtime: Python 3.12+ · Node.js"></a>
  <br>
  <a href="AGENTS.md"><img src="docs/readme-assets/buttons/btn-guide.png" width="157" height="32" alt="工程约定"></a>
  <a href="docs/github-sync.md"><img src="docs/readme-assets/buttons/btn-sync.png" width="151" height="32" alt="双仓同步"></a>
</p>

## <img src="docs/readme-assets/icons/toc.png" width="20" height="20" align="absmiddle" alt=""> 目录

- [核心构成](#-核心构成)
- [系统架构](#-系统架构)
- [工程地图](#-工程地图)
- [从源码运行](#-从源码运行)
- [公开仓库与完整维护环境](#-公开仓库与完整维护环境)
- [参与协作](#-参与协作)
- [权利与署名](#-权利与署名)

## <img src="docs/readme-assets/icons/modules.png" width="20" height="20" align="absmiddle" alt=""> 核心构成

- **站点首页与动态日程**：维护首页栏目导航框架、赛季进度环与倒计时、当日活动轮播，以及站点统计组件。
- **结构化资料与词条内容**：维护装备、武器（含基础数值、精准度散布、后坐力轨迹与射程衰减模型）、技能、材料、制作与战利品指南，以及机制与规则词条。
- **Lua Reader 与 HUD 样式**：独立运行于灰机 Wiki 的展示层，沿用游戏深色 HUD 视觉基线，提供统一品质资料卡、PvE / PvP 模式切换、分类导航箱与公共页面操作。
- **浏览器端 JS Editor**：面向管理员的站内表单编辑器，按稳定身份加载资料，编辑天赋脚注、其他资料、补充正文与编辑摘要；局部写回时保留未改动原文，并在保存前校验最新修订冲突。
- **离线预览与发布工具链**：发布工具采用 MANUAL 模式。`build` 生成本地审核包，`prepare` 复核包内容。Wiki 写入经授权后由维护者在浏览器中完成。配合原生差异导入、本地 Lua 预览、依赖校验和双仓同步，可在离线环境核对修改。

## <img src="docs/readme-assets/icons/arch.png" width="20" height="20" align="absmiddle" alt=""> 系统架构

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/architecture-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/architecture-light.png">
  <img src="docs/readme-assets/architecture-dark.png" width="830" height="342" alt="TD2 Wiki 系统架构：公开协作源与本机完整维护环境经 registry.json 与 tools 工具链输出至本地离线预览及灰机 Wiki">
</picture>

## <img src="docs/readme-assets/icons/map.png" width="20" height="20" align="absmiddle" alt=""> 工程地图

| 目录 | 职责与文档入口 |
| --- | --- |
| `data/` | 装备与武器记录、制作关系、原生基准与武器图表<br>[装备与武器查询](docs/td2-reader-component-architecture.md#装备与武器查询)<br>[装备维护](docs/equipment-maintenance.md) |
| `data/seasons/`、`data/events/` | [赛季、版本记录、季票与活动日程](docs/seasons-and-events.md) |
| `data/progress/`、`data/map/` | [进度、收藏品、功勋与地图](docs/progress-and-map.md) |
| `wiki/` | 首页、各类词条、重定向、模板、Lua 与站点样式<br>[首页维护](docs/homepage.md) · [技能维护](docs/skills-maintenance.md) · [组件关系](docs/td2-reader-component-architecture.md) |
| `simulator/` | [配装伤害模拟器](https://td2.huijiwiki.com/p/2346) · [伤害指南](https://td2.huijiwiki.com/p/2344) · [维护说明](docs/damage-simulator/README.md) |
| `simulator/threat/` | [配装仇恨模拟器](https://td2.huijiwiki.com/p/2591) · [仇恨指南](https://td2.huijiwiki.com/p/2592) · [模型与验收](docs/damage-simulator/配装仇恨模拟器.md) |
| `ui/tier-list/` | [娱乐/从夯到拉](https://td2.huijiwiki.com/p/2579) · [排名数据与交互](docs/td2-reader-component-architecture.md#从夯到拉) |
| `ui/tier-range/` | [娱乐/品阶靶场](https://td2.huijiwiki.com/p/3679) · [题库与交互](docs/td2-reader-component-architecture.md#品阶靶场) |
| `ui/calculators/`、`ui/search/` | [计算器公共外壳、加载动效与搜索接入](docs/damage-simulator/前端接入.md) |
| `ui/` | Reader 样式脚本、JS Editor 源码与构建锁文件<br>[组件关系](docs/td2-reader-component-architecture.md) · [Editor 构建](ui/editor/production/README.md) |
| `publishing/` | 稳定 ID、Wiki 标题、本地路径与发布基准<br>[发布契约](docs/publishing-contract.md) · [图片命名](docs/IMAGE-NAMING-STANDARD.md) |
| `tools/` | 原生导入、生成器、本地预览、发布准备与双仓同步<br>[资源查询](tools/asset_import/README.md) · [部署流程](docs/deployment.md) |
| `tests/`<br>`evidence/` | 自动化测试、共享夹具、核验依据与图表输入<br>[测试夹具](tests/fixtures/README.md) |
| `docs/`<br>`.agents/` | 维护规范、架构说明与项目操作导航<br>[工程约定](AGENTS.md) · [项目 Skill](.agents/skills/td2-wiki/SKILL.md) |

## <img src="docs/readme-assets/icons/build.png" width="20" height="20" align="absmiddle" alt=""> 从源码运行

在仓库根目录准备 Python 3.12+ 独立环境与 Node 依赖（PowerShell 示例）：

```powershell
py -3.12 -m venv .venv
$py = '.\.venv\Scripts\python.exe'
& $py -m pip install -r tests/requirements.txt
npm ci --prefix ui/editor/tooling --ignore-scripts
npm ci --prefix tools/doc_markup --ignore-scripts
npm ci --prefix tools/damage_simulator/huiji --ignore-scripts
```

### 1. 数据与生成一致性检查

```powershell
& $py -B -m tools.verify --public
```

该命令运行公开源码适用的 Python、Node 测试、生成一致性检查和 Reader / Editor 离线组装。结果写入 `dist/verify-*/result.json`。需要私有样本、登记图片或历史回执的检查列入 `not_applicable`。配装导入兼容测试由完整工程执行。测试套件出现零用例、TODO、失败、跳过、取消或统计不完整时，验证返回非零退出码。

敌人图鉴的公开校验可单独运行 `python -m tools.enemy_reader.production --public-check`。公开版的 [图鉴数据](data/enemies/reader.json) 保留条目、标注及图集坐标，图标通过登记的文件名引用。更新公开投影时去除内嵌图标带及配套的 `.ea-kind` 定位规则，保留原有图集规则。公开版生成的样式与正式发布包的摘要会有差异。模型、贴图、视角图和部件图集保留在完整工程。

### 2. 本地离线预览（无需游戏解包）

本地预览使用仓库的模板和 Lua。`--without-assets` 使用缺图占位，可查看首页、赛季与进度等专题、装备样本和代表性武器页面及其图表。

```powershell
# 配装伤害模拟工作台
python -m tools.damage_simulator.lab serve --open

# 首页栏目、赛季进度与活动日程
& $py -B -m tools.homepage_preview dist/home-review --without-assets

# 武器资料与控制力/射程图表
& $py -B -m tools.equipment.weapons_preview dist/weapon-review --without-assets

# 装备资料卡与 JS Editor 编辑往返
node ui/editor/production/build.cjs dist/editor-review --local-preview
& $py -B -m tools.equipment.preview build dist/equipment-review --editor-export dist/editor-review/local-preview --without-assets
& $py -B -m tools.equipment.preview serve dist/equipment-review --port 8767
```

首页与武器预览直接打开各自目录下的 `index.html`（无图首页的站点统计显示破折号，站点动态快照留空）；装备编辑往返在启动 `serve` 后访问 `http://127.0.0.1:8767/index.html`。编辑和保存都使用内存中的样本，刷新浏览器会恢复原始样本。结束后按 `Ctrl+C`。每次预览请使用新的输出目录。

## <img src="docs/readme-assets/icons/env.png" width="20" height="20" align="absmiddle" alt=""> 公开仓库与完整维护环境

Wiki 业务图片由灰机文件系统及维护者本地资源库管理，本仓库通过 `publishing/registry.json` 跟踪稳定 ID、Wiki 标题、本地路径与登记图片的内容 SHA-256（例如 `File:TD2-UI-Loadout11-Icon.png` 对应站内文件页）；最后确认的线上修订、文件版本和摘要另记于 `publishing/baseline.json`。

### 仅使用公开仓库即可完成

- **内容、图表与前端开发**：首页、词条、Catalog、Reader / JS Editor 与武器图表开发；控制力图表通过 `tools.equipment.weapon_chart_study` 默认重算核对（`--output` 可导出候选）。
- **离线预览与公开校验**：使用 `--without-assets` 进行无图静态预览，并通过 `tools.verify --public` 运行源码级单元测试与离线组装校验。

### 需要本地完整维护环境

- **完整配图预览与图片校验**：按 `registry.json` 的 `source` 放置登记图片、音频和视频；首页完整预览另需本地活动快照与头像。
- **游戏版本解包更新与全量回归**：依赖游戏原件、已校验的导出会话、本地来源索引与私有夹具。使用 `tools.version_update resources` 预演[资源更新](docs/game-resources.md)。
- **线上发布包准备与回退**：结合登记图片、发布回执与远端修订核对（[部署流程](docs/deployment.md)）。

## <img src="docs/readme-assets/icons/sync.png" width="20" height="20" align="absmiddle" alt=""> 参与协作

- **提交 Pull Request**：从最新 `main` 切出分支，修改归属源并运行受影响的生成器与测试，将对应的生成模块或模板随输入一并提交。
- 共享范围与环境专用文件见[协作说明](docs/github-sync.md)。Git 合并不会触发 Wiki 发布。

## <img src="docs/readme-assets/icons/rights.png" width="20" height="20" align="absmiddle" alt=""> 权利与署名

| 许可 | 适用范围与说明 |
| --- | --- |
| **MIT** | 原创软件、计算核心、维护工具、测试代码及配套软件文档，允许商用。[MIT 全文](LICENSES/MIT.txt) |
| **CC BY-NC-SA 4.0 International** | 项目有权授权的原创 Wiki 正文、机制研究、独立数据选取与编排及原创图表。[CC 许可全文](LICENSES/CC-BY-NC-SA-4.0.txt) · [分项索引](LICENSE) · [署名说明](RIGHTS.md) |
| **原权利人保留** | 游戏名称、文本、美术、商标及第三方组件按各自的权利和许可使用。[第三方署名](THIRD_PARTY.md) |

README 中的页头、按钮与章节图标（共 14 张 PNG）取自《全境封锁2》加载界面的凤凰图标及游戏 UI / 天赋图标，经着色与扁平按钮排版，用于非商业社区展示，原素材权利归 Ubisoft 及相应权利人所有；系统架构图（`architecture-*.png`）为项目原创绘制。详见[第三方署名](THIRD_PARTY.md)。
