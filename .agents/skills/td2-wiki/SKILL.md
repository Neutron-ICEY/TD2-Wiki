---
name: td2-wiki
description: 为 TD2 Wiki 工程任务定位维护源、发现已有工具、梳理跨模块关系并复用现有能力。适用于 Reader、数据 Catalog、JS Editor、资源查询及发布准备的入口定位。
---

# TD2 Wiki 工程导航

按任务选取相关维护源与工具入口；贡献说明见 [AGENTS](../../../AGENTS.md)，工程总览见 [README](../../../README.md)。

| 任务 | 入口 |
| --- | --- |
| 装备资料、导入、线上改动回收 | [装备维护](../../../docs/equipment-maintenance.md)；`tools/equipment/native.py`、`import.cjs`、`sync.cjs`；`data/equipment/records.json`、`native-map.json`、`native-baseline.json` |
| 技能、分阶、插件与技能图片 | [技能维护](../../../docs/skills-maintenance.md) · `tools.skills`、`TD2技能.lua`；共用版本审查、Registry、Reader 和 Editor |
| 装备与武器查询、图鉴图纸用量与材料反查 | [组件关系](../../../docs/td2-reader-component-architecture.md#装备与武器查询) · `tools/equipment_query/`、`ui/equipment-query/`、`data/equipment/query-sources.json`；消费装备、材料、赛季、天赋和图表数据 |
| Reader、模板与 Lua | [组件关系](../../../docs/td2-reader-component-architecture.md)；`wiki/templates/`、`wiki/modules/`；装备组 Reader 源为 `tools/gear_sets/reader.lua` |
| Reader 样式与交互 | `ui/brand-sets/brand-sets.css`、`brand-sets.js`；主命名空间阅读页的深色背景由 Reader CSS 维护，站点公共字体为 `wiki/pages/site/Common.css`；桌面端设计基线见 [组件关系](../../../docs/td2-reader-component-architecture.md) |
| JS Editor、共享数据与构建 | [组件关系](../../../docs/td2-reader-component-architecture.md)、[Editor 构建](../../../ui/editor/production/README.md)；`ui/editor/src/`、`ui/editor/production/build.cjs`；`tools/equipment/catalog.cjs` |
| 稳定身份、页面与图片地址 | `publishing/registry.json`；`tools.identity` / `tools/identity.cjs`；[装备维护](../../../docs/equipment-maintenance.md)、[图片命名](../../../docs/IMAGE-NAMING-STANDARD.md)；当前地址从稳定 ID 解析 |
| Wiki 首页、顶栏与页脚 | [首页维护](../../../docs/homepage.md)；`wiki/pages/site/首页.wiki`、`wiki/templates/TD2首页导航.wiki`、`wiki/pages/system/Subnav.wiki`、`wiki/pages/system/Footer.wiki`；单页预览 `tools.homepage_preview`，组合预览 `tools.frontend_review` |
| 赛季与活动 | [原生复核与归档](../../../docs/seasons-and-events.md) · `tools.season_topic`、`data/seasons/`、`data/events/`，由首页日程、专题模块和两种本地预览共用 |
| 进度、收藏品、功勋与地图 | [原生复核、媒体与页面生成](../../../docs/progress-and-map.md) · `tools.progress`、`data/progress/`、`data/map/`，查询和播放器由 Reader 共用，限时点位读取活动日程 |
| 从夯到拉 | [排名数据与交互](../../../docs/td2-reader-component-architecture.md#从夯到拉) · `tools/tier_list.py`、`ui/tier-list/`，共享装备与武器 Navbox、敌人导航数据和拼音搜索 |
| 天赋、专长与专精 | [数据投影与交互](../../../docs/td2-reader-component-architecture.md#天赋专长与专精) · `tools/talents/`、`ui/talents/`，复用装备、战斗、技能、材料、Registry 和 Reader 模式切换 |
| 品阶靶场 | [题库与预览](../../../docs/td2-reader-component-architecture.md#品阶靶场) · `tools/tier_range.py`、`ui/tier-range/`，复用敌人图鉴品阶、正面图和兵种图集 |
| Wiki 计算器模板、公共外壳与动效 | [计算器接入](../../../docs/damage-simulator/前端接入.md#公共计算器)；`wiki/templates/TD2计算器.wiki`、`ui/calculators/`，灰机构建由 `tools.damage_simulator.huiji` 组装 |
| 伤害计算、NPC 属性投影与共享战斗事件 | [计算维护与验收](../../../docs/damage-simulator/README.md) · `tools.damage_simulator`、`simulator/index.mjs`；数据由正式装备、技能记录和当前原生资源生成 |
| 共用配装工作台与配装仇恨模拟器 | [工作台接入](../../../docs/damage-simulator/前端接入.md#共用配装工作台) · [威胁度投影与验证](../../../docs/damage-simulator/配装仇恨模拟器.md) · `simulator/wiki-ui/workbench.mjs`、`simulator/threat/`、`tools.damage_simulator.threat_catalog`，复用装备与战斗投影 |
| 装备导航 | `tools/brand_sets/navbox.py`、`navbox-records.cjs`；`ui/brand-sets/equipment-navbox.json` 负责排序和展开 |
| 武器页面与导航 | [装备维护的武器资料](../../../docs/equipment-maintenance.md#武器资料)；`tools/equipment/weapon_projection.py`、`weapons.py`、`weapons_preview.py`；`TD2武器.lua` 消费共享装备记录。武器地址按顶级、具名、奇特、特有加前缀，具名入口重定向至原版页锚点，详见装备维护的「稳定身份与地址」 |
| 图片、Sprite 和图集查询 | [资源工具](../../../tools/asset_import/README.md)；`tools.asset_import.library` 及 `data/asset-import/batches.json` |
| 文本、UID/GUID、原生定义 | 同一资源工具文档；`tools.asset_import.text_library`、`text_evidence.py`、`data/asset-import/text-sources.json`。简体来源为 `game-simplifiedchinese-menus`，英文为 `game-english-menus` |
| 原始资源更新 | [资源更新](../../../docs/game-resources.md)；`tools.version_update resources` 预演完整导出会话，`tools.game_resources` 管理底层事务，`tools.version_update review` 审查变更，`tools.version_update activate-index` 激活持久原生索引 |
| 新条目收录审核 | [收录规则](../../../docs/equipment-maintenance.md#新收录物品与名称)；`data/equipment/admission.json`、`tools.equipment.admission --default-inputs`，覆盖正式图鉴与计算器输入 |
| 本地预览与验证 | 装备维护文档的预览命令，源码副本可用 `--without-assets`。公开验证 `tools.verify --public`，完整维护工程的离线构建预检 `tools.verify --preflight`，全量回归 `tools.verify`。[敌人图鉴产物验收](../../../docs/deployment.md#敌人图鉴) 追加 `--enemy-atlas-work dist/enemy-reader-<批次>` |
| 离线发布准备 | [部署](../../../docs/deployment.md)、[发布契约](../../../docs/publishing-contract.md)；`tools.publish`、`tools.brand_sets.production` |
| GitHub 协作 | [协作范围](../../../docs/github-sync.md)；外部材料的来源和许可见 [RIGHTS.md](../../../RIGHTS.md) |
| 图片命名与上传 | [图片命名](../../../docs/IMAGE-NAMING-STANDARD.md)；精确目标按 registry 和冻结资产目录核对 |

以当前源码确定功能，以 registry / production 配置确定维护对象，以 baseline / 回执确定最后确认发布状态。本地候选与历史记录不能替代新一次线上观察。
