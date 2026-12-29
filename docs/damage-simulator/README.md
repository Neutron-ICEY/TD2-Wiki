# TD2 Damage Simulator

本地功能工作台使用 PC Steam build **27507516**、物品生成 **code 1 / data 24**。在工作台可编辑快速面板、型号加手填汇总或完整配装。三种输入使用同一个普通 PvE 单发公式和动态战斗核心。[人工验收](验收指南.md) · [前端接入](前端接入.md) · [实机待测](实机验证.md)

「常规突袭 · 雷神」与「原型突袭 · 压力莱克星顿」由项目维护者设计。正式预设使用游戏 UID，按 Wiki 单配装格式交换。[内置预设](../../simulator/wiki-ui/presets) · [权利说明](../../RIGHTS.md)

## 本地运行

在仓库根目录运行 `python -m tools.damage_simulator.lab serve --open` 打开功能工作台。Wiki 版运行 `python -m tools.damage_simulator.wiki_ui serve --open` 打开伤害模拟器，追加 `--calculator threat` 可打开[配装仇恨模拟器](配装仇恨模拟器.md)。两个入口共用配装编辑与交换格式，各自持有场景、Worker 和结果。

在仓库根使用项目指定的 Python 3.12+ 和 Node。已生成投影可直接用于 Node 或浏览器 ES 模块。重建投影才需要本地原件。NPC 重建从完整维护环境的固定批次读取并核对摘要。`combat.json` 的 `inputs` 中两条 NPC 导出名保留原始来源标识，不要求原导出目录存在。完整工作台使用基础与战斗两份投影。下列 CLI 保留基础投影的普通射击调用。以下 PowerShell 示例中的 `$py` 指向项目解释器。

```powershell
& $py -B -m tools.damage_simulator generate
& $py -B -m tools.damage_simulator check
& $py -B -m tools.damage_simulator.combat_catalog generate
& $py -B -m tools.damage_simulator.combat_catalog check
node tools/damage_simulator/run.mjs summary simulator/examples/famas.json
node tools/damage_simulator/run.mjs simulate simulator/examples/famas.json
node tools/damage_simulator/run.mjs events simulator/examples/famas.json
node tools/damage_simulator/run.mjs compare simulator/examples/comparison.json
```

战斗投影变化时，按[威胁度投影的更新顺序](配装仇恨模拟器.md#数据维护)同步生成并核验绑定。上面的 Node 命令向标准输出写 JSON。用 PowerShell 7 将 `events` 输出保存为 UTF-8 文件后，运行 `node tools/damage_simulator/run.mjs read-events 文件名.json` 即可独立回读事件、检查因果链并统计金额。保存输入文件中的 `builds` 和 `scenario` 可复用配装与场景。结果保留原输入、场景版本指纹、配装输入指纹、规则版本和种子。可在配装输入中设置 `datasetRevision` 锁定投影。[有限生命靶示例](../../simulator/examples/famas.json) · [三方案共用场景](../../simulator/examples/comparison.json)

```js
import {readProjection, simulate, exportEvents, scenarioSpec, normalizeBuild, clockPolicy, firingTimeline}
  from './simulator/index.mjs';

const catalog = await readProjection(projectionBytes);
const result = simulate(catalog, config.builds[0], config.scenario);
const ledger = exportEvents(result);

// 只需要射击与装填时，可以单独调用时钟。
const scenario = scenarioSpec(config.scenario);
const weapon = normalizeBuild(catalog, config.builds[0]);
const frames = [...firingTimeline(weapon.panel, scenario, clockPolicy(weapon.panel, scenario))];
```

宿主负责一次性提供投影和配置。核心使用标准 ES 模块、Web Crypto 和整数微秒，计算期间无需页面、网络或数据库服务。每次调用各自持有弹药、目标状态和随机流。浏览器可在 Dedicated Worker 中运行。

## 共享数据与更新

| 来源 | 派生方式与使用范围 |
| --- | --- |
| 武器 | 正式武器实体 ID → 型号物品 UID → 武器对象、默认 FireEvent、生成配置和品质曲线。复用装备工具的原生继承、单精度生成与距离投影。逐项核对有效近远端点、词条前齐射和正式记录。 |
| 装备与技能 | 投影连接正式装备实体和原生绑定，保留技能变体、家族、平台、BOO 和脚本 UID。词条池、技能分阶和展示文案仍由既有维护源负责。研究覆盖的 5,144 项装备及关联声明可沿功能矩阵的研究引用追查。 |
| 天赋 | 以已审查的玩家授予 UID、声明路径作为版本输入，重新读取原生参数表、继承拥有者和模式覆盖块。546 个声明具备身份查询，运行状态属于单次模拟。 |
| NPC | 从三个原型的 UID、继承、成长表和属性字典重新求值。等级／难度／人数为 30/1/1、40/4/1、40/4/4，沿用研究的最低角色阶级和显式场景输入。输出条件生命、原生护甲、部件 UID 和公式来源。普通白甲绑定、部件容量与跨池路由保持未知。 |

投影统一记录来源导出批次、所用原件的清单校验摘要、正式资料指纹、单位和有序原生公式。生成器核对每份所用原件的登记指纹与构建，全部通过后原子替换一个目标。加载器校验精确载荷 SHA-256 并冻结定义。`0` 表示已知数值，`null` 表示未知字段，`unbounded` 表示无限。指标另有 `not-applicable`、`censored`，机制另有 `unimplemented` 和具体拒绝原因。[生成器](../../tools/damage_simulator/__main__.py) · [共享投影](../../data/damage-simulator/projection.json) · [版本与证据选择](../../evidence/damage-simulator/build-27507516.json)

资源更新先经过项目的原生导入和正式资料审阅，随后重新生成本投影。构建或物品生成版本变化时，复核生成分支、公式与有序特化、授予和 NPC 样例，再更新规则的适用版本与回归。公式、证据选择或数据源不相符时生成失败。研究包保存原始判断及指纹，生产生成和单次计算均从维护源取数。已加载的计算会话固定使用原投影；后续宿主以新指纹加载新数据。参数调整在当前会话立即生效。

战斗投影按摘要引用装备库的原型资料。宿主可查询合法词条选项、原型方案与强化等级参数，按需接入计算。[原型数据接口](../equipment-prototypes.md#模拟器数据接口)

## 输入与单发口径

- **面板输入**接收近端一次齐射的面板伤害，已经包含该面板的武伤、配件与实例属性。射速、匣量、装填和暴击／头伤也是最终输入。面板可额外提供目标条件修正。非零距离需要近远端距离和远端齐射值。显示面板若已整取，输入精度仅到显示位。
- **型号输入**接收物品 UID，普通型号使用 40 级 Orange 配置，按原生生成曲线计算浮点基准。常规物理端点先施加基础缩放、类别平坦值，再乘普通武伤组和装备天赋武伤组，各弹丸端点按 Floor 处理。共用当前型号的已确认固定配件。其余实际 roll、专精和装备效果经带来源的 `modifiers` 输入，未选 roll 的贡献为零。M1 保留默认 FireEvent；其他模式、具名固定天赋、特殊载荷、逐颗装填和未闭合的消费者会给出原因。
- **比率**使用额外比例，例如 `0.15` 表示 15%。模型暴击率由原生值和加值裁至有效上限。头部原生倍率含基础 1，转为额外头伤后只计算一次。普通暴击爆头采用 `1 + 额外暴伤 + 额外头伤`。该组合有强历史实测支持，本版受控四格仍为零组。[本版四格实测方法](实机验证.md)
- **固定目标条件**按指定池选用生命或普通甲修正，离开掩体可再乘相应条件组。各组源于原生属性，本轮将其乘在单一可承伤部位上。远近端之间按本版客户端普通物理段插值，距离超过上限时输出零，随机伤害扰动设为零。特殊免疫、独立头甲与身体弱点需要对应路由。
- **概率**以单弹丸为单位。先判命中，爆头率以成功命中作分母，固定场景中的暴击和部位独立抽样。解析输出包含成功命中四格、每命中、每弹丸发射和每次扳机齐射的期望。多弹丸模型按同条件弹丸均分齐射，每次发射只耗一发弹药。`impact` 记录逐弹丸模拟结果。天赋监听的结算粒度以对应机制的证据和计算规则为准。

## 时间轴与输出

战斗时钟从零开始，窗口为 `[开始, 结束)`。同刻按整数 `order` 排序。全自动以持续扣扳机输入模拟，半自动使用武器间隔与指定最短点击间隔中的较大者。常规射击使用名义 RPM，每匣按首发加绝对偏移取整到微秒。原生射速波动范围随结果输出。空匣自动延迟、空匣装填、允许恢复开火和实际下一发分别记录。空匣原生时间为负哨兵时采用普通装填时长。未知的装填后恢复时间默认取一个名义射击间隔，可用 `postReloadUs` 指定实测值。[时钟实现](../../simulator/timeline.mjs)

满匣 N 发从第一发到最后一发跨 N−1 个间隔。理论持续 DPS 使用满匣期望伤害除以从本匣首发至下匣首发的完整周期，并假设无限备弹、自动装填。爆发 DPS 使用匣内射击间隔。实际窗口完整计入首发等待、装填及耗尽后的无输出时间。

悖论已正式采用有限弹容模型。普通单弹丸每枪判定一次，普通八弹丸霰弹按两档实测支持的奇偶规则合并，每枪最多请求补 2 发。面板与确定性射击、装填循环共用同一套规则。[计算规则、实测与弹量天赋](计算规则与现状.md#悖论与弹量)

| 结果字段 | 统计口径 |
| --- | --- |
| `curves.theoretical` | 同一射击、初始弹量和备弹策略下，逐次发射期望在无限承受能力下累加；事件在 `expected` 中。 |
| `curves.requested` | 实际离散轨迹中向目标发出的 `damage.request` 总量。 |
| `curves.effective` | 仅累加唯一 `damage.resolved` 的有效额。有限池按剩余量封顶，无限靶记录虚拟接受额。 |
| `ttk`、`terminal` | 有限生命归零产生一次死亡和击杀。有限普通甲归零产生破甲并停止该靶。存活至窗口末的有限生命标记为删失。 |
| `pairs` | 对共用场景各方案逐对比较，按累计阶梯所有跳点返回左右值、差、平局和严格领先区间。平局保留上一严格领先方供反超判定，首次取得领先单独体现在区间。右侧基数零时百分比为空。 |

权重混合显式使用“成功命中次数”作为分母，自动归一化，成员共用射击策略与命中率。结果只提供静态期望和理论曲线。动态核心使用实体混合来模拟各目标出现、击破、切换、死亡和独立的派生伤害。带事件反馈的配装应选择实体模式。

## 正式页面的计算覆盖

生成的逐项覆盖表按游戏 UID 列出武器、天赋、每档品牌与装备组效果、奇特防具及原型物品。更新消费逻辑或游戏投影后运行 `node tools/damage_simulator/coverage.mjs --write`，用 `--check` 复核清单。组合装备的通用属性与专有效果分别统计。联动和原型子项已包含在总数中。

正式页面仅计普通 PvE 武器输出。鼠疫的子弹照常结算；因实战过程差异大，瘟疫叠层、跳伤和传播仅保留为工作台研究。倾斜天平只读取开火与停火，不采用敌方压制触发。[战斗回归用例](../../tests/test_combat_lab.cjs)

## 动态核心和共享事件

工作台使用 `readCombatCatalog` 绑定两份同版投影。`resolveFighter` 将三个武器槽、六个防具槽、配件、词条、授予天赋、专精、手表与精通汇总成带来源的数值。基础伤害按物品 UID、原生类别和已投影的品质、等级与发射模式取值。超出支持范围的固定机制给出具体原因。配装词条保留显示单位，进入核心时转换成点数或比率。[配装解析](../../simulator/loadout.mjs)

`compareCombat` 在每次发射、装填、状态和目标事件后推进时钟。窗口使用整数微秒与半开区间。两份投影同时加载时，`simulate` 进入动态核心，只加载基础投影仍可运行原固定面板及普通型号用例。多武器实例分别持有弹量。控制策略、初始状态、持续、到期、快照和手动区间随单次运行保存。快速面板可填写既有乘区，未填时基线加成取零。[战斗核心](../../simulator/battle.mjs) · [天赋与证据](../../simulator/mechanisms.mjs)

扩展目录保留 2,424 个 NPC 记录。工作台只列出具备有效成长数据的普通和特殊承伤候选，共 1,283 项。成长表覆盖 30、40 级，难度输入 1–6 和 1–4 人。工作台场景表单提供难度 1–5。真实 NPC 可选择单独扣原生生命的候选路由。其原生护甲值独立展示。自定义多池目标允许停止在未知边界、丢弃溢出或传递余量。在实际跨池时，后两种策略产生的死亡时间带候选标记。[目标与成长](../../simulator/encounter.mjs)

每笔伤害沿父事件记录发起者、持有者、目标、来源及原生武器类别。请求、候选 Raw/Final 通知、唯一结算及池变化分别导出。离线可用 `readEventExport` 核对请求、因果链、结算平衡并汇总。威胁度 Worker 通过 [simulateSharedTargets](../../simulator/battle.mjs) 按事件顺序消费同一个战斗核心的输出。解析期望单独存储。多种子采样使用共同的发射随机序列，击杀日程和天赋抽样各用独立序列。[事件消费](../../simulator/events.mjs) · [统计与参数扫描](../../simulator/analysis.mjs)

工作台的 **数据与覆盖** 显示 93 项功能、6 项产品能力及每个武器、天赋和 NPC 的状态。角色自身状态和队友操作可作为外部输入。完整技能 DPS、PvP、真实副本及完整生存模拟维持延期。[正式范围](scope.json)

## 验证

```powershell
node --test tests/test_damage_simulator.cjs tests/test_combat_lab.cjs
& $py -B -m unittest discover -s tests -p test_damage_simulator_data.py -v
& $py -B -m unittest discover -s tests -p resource_damage_simulator.py -v
& $py -B -m tools.damage_simulator.browser_check
```

前两项使用共享资料、固定原生样例和独立解析边界。原生资源测试需要完整本地原件，回读原生 UID／行号和有序分支并连续重建两次，逐字节比较。浏览器套件在临时回环服务中操作真实页面与 Worker，运行预设、修改表单、刷新存档并下载回读事件。更改与其他工具共用的维护契约时，按项目部署规范运行完整离线回归。
