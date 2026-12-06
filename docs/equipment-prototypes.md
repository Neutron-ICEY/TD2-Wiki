# 原型装备、强化与方案

原型是同一物品 UID 可获得的品质。装备、武器和制作变体沿用装备库的 UID、Wiki 身份和记录 ID。额外的强化槽引用原生 Talent，方案则有独立的 `PrototypeLayout : Item` 身份。游戏简中教程使用“强化”和“原型方案”。[装备关系库](../data/equipment/prototypes.json) · [原生生成器](../tools/equipment/prototypes/catalog.py)

## 身份与查询

| 从哪里开始 | 如何取得关联资料 |
| --- | --- |
| 基础物品 UID | `items[uid]` 给出原型资格、原生定义、基础品质、部位、制作变体的 `modelUid`、`wikiId` 和 `recordId`。品牌资料内的具名装备使用自己的记录 ID。套装和品牌效果仍由该基础资料定义。 |
| 装备生成与配件 | `items → configs → slotGroups` 保留槽位顺序、核心、具名、预设和移除标记。槽位按 UID 引用属性池或天赋池，池别名指向同一份定义。`primaryRange → primaryRanges` 给出主属性配置，`primaryCurves` 保存基础装甲和武器伤害曲线。`socketOwner → sockets` 保存品质边界、排除品质、配件标签与预装目标。 |
| 强化 UID | `augments[uid]` 提供官方双语名称、富文本说明、图标和有序参数。脚本包装对象引用 `graphs` 中的主图、子脚本及复合节点。连接依次为起点节点、起点端口、终点节点、终点端口和原文件行号；节点号仅在同一图和作用域内有效。 |
| 方案 UID | `layouts[uid]` 给出类型与子类型、最低专精、默认解锁标记、图标、来源说明、PvE/PvP 字段。有序的 `add`、`replace`、`replaceValues` 和 `replaceTalent` 分别对应新增数值、替换属性、替换原有数值比例和替换普通天赋。`replacementTalents` 按 UID 提供普通天赋的双语文案和原生图标，效果适配沿用模拟器相同 UID。 |
| 属性 UID | `attributes[uid]` 给出字典键、单位、显示精度、分类、公式、模式分支、输入、消费者及已有 Wiki 属性 ID。`roles` 可筛选生成词条、方案写入、基础曲线、强化参数和面板输出；公式或脚本还会引用其他属性。 |
| 材料与获取 | `system.currency` 和 `system.conversionBlueprints` 指向制作库的货币与兑换图纸。`acquisition` 提供材料物品、箱子、掉落表、商人、奖励、拆解以及无限难度 NPC 根表。按来源文字 UID 连接 `system.sourceInfo`，按箱子的 `lootTables` 查看条件、权重和子表。`itemSelectors` 给出匹配物品标签的字段与行号。 |
| 视觉资源 | 对象中的 `sprite` 连接 `sprites` 的图集、纹理、带符号 Sprite ID、像素矩形和可用的 Registry ID。`image` 是 Hunter 导出的本地图片路径。`system.tutorialImages` 单独列出教程配图和调用行。正式 Wiki 图标按 Registry ID 引用。 |

本版装备库中 960 个物品均已核对，860 个有原型配置，100 个未列该品质。860 个中有品牌装备 392 个（普通 317、具名 75）、装备组 180 个、武器物品 UID 288 个（普通 175、具名 113，合计 237 个基础武器型号）。奇特装备和特有武器在这批玩家型号中均无可用配置。另对库外 ArmorItem 和 WeaponItem 追踪继承；`discovery.qualityListed` 保留具有该品质的 NPC、模板、商人物品及其他定义、原生配置和可证实的玩家型号祖先，获取状态取决于各自来源。游戏的装备名称相同仍可能对应不同 UID。

## 数值与默认展示

- 等级 40 的装备升级需满足顶级或装备组品质、可用品质表含原型以及专精等实例条件。原生教程要求满专精。客户端会比较物品字段与当前专精查询结果。普通优化与校准排除原型。升级消耗 1 个原型核心并刷新属性，官方教程说明至少一条属性达到终极值。第 1–4 条终极属性的配置值依次为 100、5、1、0.1，单件物品的最终分布还取决于生成过程。
- 单件有一个强化槽，可保留普通天赋。强化等级跟随物品；更换强化花费 3 个核心，等级保留。强化为 1–10 级，各次升至 2–10 级消耗 2、2、2、2、4、4、4、4、6 个核心。各次所需经验从 530 万递增至 4,770 万。方案每件生效一张，换用消耗 3 个核心。171 张中 123 张要求专精 0、26 张要求 10、22 张要求 30，均未标成默认解锁。
- 40 级生成 Power 区间为 3358–3777。`powerEndpoints` 为原始曲线输入结果，`rollEndpoints` 为正常随机百分位两端，`rangeQueryEndpoints` 为客户端另一处范围查询的两端，`displayEndpoints` 使用属性自己的显示转换。正的 `myPrototypeMax` 使用最低 Power 的最大值曲线乘品质系数作为低端；高端使用最高 Power 的最大值曲线乘有效上限系数。其他条目先插值再乘品质系数。计算沿用客户端单精度顺序。[客户端窗口与摘要](../evidence/equipment/prototype-client-26862566.json)
- 装备暴击率的生成显示范围为 6%–9%。暴击伤害为 11.6%–18%，客户端高 Power 范围查询的低端约为 12%。预设百分位非负时按原值计算，含超过 100 的具名预设；负值或未设置时需要实例百分位。Wiki 可默认展示范围、固定值和计量单位，模拟器输入真实实例时使用具体词条和百分位。全满演示应注明“满词条”。
- 方案直接写入的数值遵循自己的模式字段。如“大奖”替换两条属性，PvE 为 13.5% 暴击伤害、6.8% 暴击率，PvP 为 12% 和 6%。比例类方案的 `myPercentage` 按原生比例保留。省略的 PvP 字段按类定义取 0；这种情况能确认配置值，实际模式下的界面和效果需要相应消费者支持。
- 强化等级曲线使用 `x = level - 1`，按 `(A*x+B)*x+C` 计算。本版 9 项各有默认分支和 `Augments_DZBlackoutHardcore` 专用分支。参数的 `levelValues` 是原始量，`displayValues` 是属性格式化后的文字。角色面板为其中 9 项绑定单独属性，读取最终强化效率并计算 `(1 + 强化效率) × 原始值`。“调校者”和“精益求精”两张方案会写入强化效率；赛季增强轨道的第 5 段也有脚本写入，起、止属性定义为 4% 和 20%。具体场景需提供实际启用的赛季状态和效率。
- 原型核心为账号绑定货币，上限 4,000。两个拆解规则均配置给 1 个核心。40 级兑换图纸分别以 8 个原型核心或 8 个奇特零件加 10,000 货币换得对方的 1 个。成本、结果物品和数量按 `crafting.json` 的图纸与货币规则读取。[制作库](../data/equipment/crafting.json)

## 模拟器数据接口

`readPrototypeCatalog` 校验战斗投影登记的文件摘要及游戏版本。未提供账号解锁清单时，`prototypeOptions` 返回适配该物品的方案候选；传入空清单代表玩家尚无已解锁方案。返回值区分普通天赋槽、强化槽、词条与可用配件槽。浏览器使用按需投影，普通品质的槽位配置来自对应的 Orange 或 GearSet 声明。`prototypeAttributeRoll` 检查物品、槽位、属性、池 UID 和固定百分位约束。`prototypeAugmentParameters` 保留原始数值；缺少效率输入时，相应最终面板值为 `null`。[接口](../simulator/prototypes.mjs)

```js
import {readFile} from 'node:fs/promises';
import {readCombatCatalog, readPrototypeCatalog, prototypeOptions,
        prototypeAttributeRoll, prototypeAugmentParameters} from './simulator/index.mjs';

const combat = await readCombatCatalog(await readFile('data/damage-simulator/projection.json'),
                                       await readFile('data/damage-simulator/combat.json'));
const db = await readPrototypeCatalog(combat, await readFile(combat.combat.prototypeCatalog));
const [uid] = Object.entries(db.items).find(([, item]) => item.layoutType === 'BrandSet');
const options = prototypeOptions(db, uid, {expertise: 10});
const slot = options.attributes.find(s => s.choices.length && !(s.presetPercentage >= 0));
const {attribute, pool} = slot.choices[0];
const roll = prototypeAttributeRoll(db, uid, slot.index, attribute, pool, 0.5);
const parameters = prototypeAugmentParameters(db, options.augment.choices[0], 10, 'default', 0);
```

武器与具名制作变体经 `modelUid` 接入战斗投影。97 个方案替换目标全部可调用 `describeTalent(combat, uid)`。当前 50 个有条件适配、13 个部分适配、3 个近似适配、29 个未实现、2 个在现有战斗范围外。实验室从物品的已生成次属性中列出示意图候选。防具核心和武器的全部核心都受保护。具名次属性不能被替换或调整数值，具名天赋不能被替换。将数值换到本来就具有相同 UID 的非具名槽时，客户端允许该选择。传给 `prototypeLayoutTargets` 基础槽上的当前属性 UID，就可取得每项替换能选择的槽位序号；多项改动按选择后的实例状态再查询。`instanceTargets` 按物品全部已生成槽编号，抽屉与存档使用声明槽序号。新增属性与相对数值保持独立操作。替换天赋占用可修改的普通槽，强化槽独立保留。原型强化的数据查询独立于 `resolveFighter` 和战斗时间轴。

| 强化 | 现有参数与原生事件 | 战斗适配和实测重点 |
| --- | --- | --- |
| 悖论 | 开火、弹匣补弹，默认触发率从 1.5% 到 6%，每次 2 发 | 对照实射、散弹多弹丸和特有武器分支，记录实际补弹事件 |
| 异常 | 技能伤害监听与治疗，默认比例 4%–8.5% | 分别记录本人技能、召唤物、倒地和满生命时的治疗 |
| 熵 | 基础总装甲转生命值，默认 5%–14% | 改变基础装甲和临时护甲，核对角色属性刷新时点 |
| 捕猎者 | 延长状态效果，默认 5%–14% | 逐项对照状态类型、目标抗性和剩余持续时间 |
| 通感 | 子弹命中触发减冷却，默认概率 5%–14%，减 0.2 秒 | 核对多次命中、多个技能同时冷却的事件分配 |
| 混合体 | 命中施加随机状态，默认概率 1.6%–4.3%，冷却 5 秒 | 跟踪随机状态、免疫目标和冷却起点 |
| 雾化 | 增加手雷范围与伤害，默认 12.5%–21.5% | 比较范围边界、伤害类型及不同手雷 |
| 回声 | 处理过的伤害事件和额外生命变化，默认概率 1.2%–3% | 核对额外伤害的归属、再触发、装甲和生命池，以及多弹丸 |
| 量子 | 受伤监听，默认概率 1.6%–4.3%，减伤 70%、持续 2 秒，另有 1 秒冷却参数 | 核对触发该效果的一击、持续期间不刷新及结束后的冷却 |

各脚本均声明 `myAllowMultipleInstances=FALSE`。多件同强化时，参数如何聚合到角色需用单件与双件对照；模拟器不据此重复计算效果。常规与专用模式分开测。实测应保留物品 UID、强化等级、模式、效率、目标和逐事件记录。

## 证据范围与页面组织

生成器核对每个实际使用的原件和导出批次。[资源台账](../resources/game/source.json) 记录 PC Steam build 26862566、App 2221490、depot manifest 3285124312450927827 和容器摘要。物品生成版本为 `code1_data24`。结构、引用、参数、双语文本和 Sprite 裁切是原生定义证据；已复核的客户端数值按 build 和生成版本启用。来源提示属于官方说明，商人与掉落的条件记录属于静态配置，服务器轮换、账号库存与实际掉率需要独立观察。

简中补译集中在 4 个正式装备名、6 条方案来源提示、1 个平衡测试箱名及 7 个库外测试物品名。171 个方案名均有官方简中。移动速度和基础武器伤害另保留已禁用的原生名称绑定。10 个只有属性键的配装参数也有带标记的中文查询标签，标签以属性 UID 和原始键为依据。构建时按字符串 GUID 核对菜单、语音和字幕的文本导出与编译包。绑定保留原始 `zh`、`en` 及内嵌英文出处。Wiki 生成器的 `display_text(db, binding)` 与浏览器的 `prototypeText(db, binding)` 返回相同的富文本、语种与来源状态。简中缺失且英文与补译底本相符时，显示文字以 `[机器翻译]` 开头。官方补齐后立即选用官方文本。英文变化会停用旧译并进入逐字段差异，绑定消失会标记 `unbound`。Wizard’s Vest 目前能定位到游戏通用护甲图标 `armour`。[补译底本](../data/equipment/prototype-translations.json) · [本地化读取](../tools/equipment/prototypes/localization.py)

圣女之护的 `player_gear_chest_w_01_config` 继承 `ChestBase`，覆盖属性槽。木匠、靠近、燃烧器、珍藏的配置各自继承这份属性组，只覆盖天赋槽。橙装与原型的第 3 个声明槽都预设 `3797E3755B885C61000239B175F90E8D`，具名、核心、移除标记均为假，百分位使用默认 −1。两个品质的相邻槽使用相同的攻击、防御、效用池别名，其中第 2 槽无预设，第 4 槽显式写零 UID。紫装的第 3 槽也开放随机生成。对当前生成版本各品质合计 2,322 处非空属性预设的逐池比对，只发现上述两处失配。[胸甲生成配置](<../resources/game/current/raw_files/hunter/game system data/juice/itemgeneration/configs/configs_gear_chest_code1_data24.mitemgenerationconfigs#L5057>)

该 UID 是狂战士和完美狂战士的武器伤害参数 P1，字典基础式为 0，单位为百分比。受天赋条件控制，每失去 20% 装甲增加一档。一般分支每档为 8%／10%，PvP 覆盖为 5%／6%。`presetParameterSources` 保存两项天赋的 UID、参数、分支和原件位置。三个装备属性池均无此 UID 的词条曲线。

PC 客户端在 RVA `0x1168F50` 初始化空指针和候选列表，`0x1253369` 按预设是否为零分流。非零路径以完整 UID 比较声明池中的行，命中时在 `0x1253482` 保存指针，遍历完仍失配时从 `0x125347D` 直接进入下一槽。只有零预设路径建立随机候选。新生成实例在 `0x11DD5F3` 遇到空候选时跳过写入，在 `0x11DD820` 继续。两个品质因此都生成声明槽 1、2、4，对应实例词条 1、2、3。数据库保留第 3 槽的预设和 `skipped-unmatched-preset` 状态。若要检验历史库存是否保留旧词条，可将一件已有同型号胸甲与一件本版新获实例并排，记录品质、词条数和升级前后词条 UID；历史实例序列化和服务器存量迁移不在这段客户端证据内。[程序指纹与复核范围](../evidence/equipment/prototype-client-26862566.json) · [前端查询约定](damage-simulator/前端接入.md#原型配装)

Wiki 可在“天赋”章节展示 9 个原型强化，沿用首页现有天赋入口。装备资料下的“原型装备”按基础装备或部位展示，并交叉链接强化。属性与终极值适合独立比较页。171 张方案拥有自己的物品 UID、最低专精、来源和动作，适合在原型装备章节下设独立方案索引，按属性、普通天赋和部位筛选；详情引用既有天赋和属性资料。四种方案 Sprite 是共享类型图标，教程配图用于系统说明。

## 更新与校验

daily 资源选择并入数据库的 `inputs`，版本审查生成 `prototypes/prototypes.json` 与逐字段 `prototypes/review.json`。输入不完整时审查记录原因。审核通过后重新生成正式资料和战斗投影。新 build 的客户端公式需要重新核对程序证据，已知来源切换不会自动沿用旧版计算结果。[资源更新](game-resources.md)

```powershell
& $py -B -m tools.equipment.prototypes review --directory dist/prototype-review-new
& $py -B -m tools.equipment.prototypes generate
& $py -B -m tools.equipment.prototypes check --client $installedGameExe
& $py -B -m tools.damage_simulator.combat_catalog generate
& $py -B -m tools.damage_simulator.combat_catalog check
node --test tests/test_prototype_catalog.cjs
```
