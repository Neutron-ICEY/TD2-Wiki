# 赛季与活动维护

[首页](homepage.md)、活动中心、当前赛季和往期赛季共用一份审核结果。赛季总览和限定活动各有固定的页面、数据模块和归档时间。查找页面或图片从 [Registry](../publishing/registry.json) 的稳定 ID 进入。

## 维护源

| 来源 | 职责 |
| --- | --- |
| [赛季与活动审核表](../data/seasons/admission.json) | 按原生 UID 记录业务身份、分类、证据和准入。一个定义可关联多个原生变体。 |
| [快照索引](../data/seasons/index.json) | 记录结构版本、每批原生来源标识、文件路径和 SHA-256。路径相对 `data/`。 |
| [赛季](../data/seasons/snapshots.json) | 保存 wrapper、排程、本地化 GUID、当时的文本、起止时间和已核实的当季关联。 |
| [当季专题](../data/seasons/y8s4-sections.json) | 保存改装、旅程、季票和侦察的原生关系、数值、文案、奖励、通讯时间轴及已核实的展示依据。 |
| [英文录音清单](../data/seasons/y8s4-audio.json) | 按通讯 UID 记录已还原的片段、采样位置、声源摘要、增益、波形和 OGG 摘要。 |
| [往期赛季](../data/seasons/catalog.json) | 按期间、赛季 UID 与证据登记目录。有固定页的记录才带栏目目标。 |
| [更新记录](../data/seasons/updates.json) | 按赛季代号关联官方公告、更新摘要和新增装备。发售与章节更新单列在第 1 年。 |
| [赛季档案示例](../data/seasons/y6s2-archive.json) | 同季身份、原生引用和各栏目事实的独立文件。归档时保留当季等级曲线、原文与已核准的效果。 |
| [通讯](../data/seasons/voices.json)与[奖励配图](../data/seasons/reward-art.json) | 以原生身份关联说话者、采样数、波形、媒体摘要、图集位置或物品图。 |
| [规则版本](../data/events/rules.json) | 按活动定义与规则内容区分版本。保留各自的原生 UID、说明、奖励或挑战引用。 |
| [开放记录](../data/events/occurrences.json) | 绑定规则版本、排程项、关联赛季与开放区间。返场增加开放记录。 |
| [极光](../data/events/y8s4-polar-light.json) | 保存这次活动的 UI 绑定、货币、掉落池、物品、个人奖励、社区挑战和独立证据。 |
| [冬季活动](../data/events/y8s4-winter.json) | 对照挑战 UID、奖励池分组和圣诞计划的五步项目，计划按自身时间开放。 |
| [活动手册](../data/events/handbook.json) | 轮换规则、全域事件、指定开放记录的挑战和奖励组。 |
| [展示关系](../data/events/presentation.json) | 按稳定身份关联页面、锚点和可选图片。地址跟随 Registry，历史名称和数值读取事实快照。 |

活动定义按业务含义归类。规则 ID 包含定义 ID 与规范化内容摘要，活动说明、挑战或奖励配置变化需核对新版本。伏击和突击都有挑战相同而第五档奖励不同的变体。开放记录使用原生排程项 UID，有序计划池使用排程 UID 和期间标识。名称相同、海报相同或日期接近都不能替代原生关联。

## 复核原生变动

在完整工程用[资源查询](../tools/asset_import/README.md)核对导出版本。在仓库根目录用项目 Python 执行以下命令。

```powershell
& $py -B -m tools.season_topic review
```

[`review`](../tools/season_topic/__main__.py) 先验证快照，再比较未结束的原生事实。差异和待审身份输出到终端，存在待处理项时返回非零。该操作不改快照、审核表或页面。原生读取范围以 [calendar.py](../tools/season_topic/calendar.py)、[native.py](../tools/season_topic/native.py) 和 [polar_light.py](../tools/season_topic/polar_light.py) 的引用为准。

1. 在 `resources/game/current/raw_files/hunter/game system data/juice/` 下从 `scheduling/activegameschedules.juice` 的启用槽定位 `season_wrapper_schedule.mgameschedule`，以期间和 wrapper 的 UID 核对赛季。新赛季先登记独立身份并核实排程依据。审核表中只有已结束的赛季时，已有档案无需再读旧原件。
2. 对照期间内的启用条目、公告、全域事件和普通活动。对照计划池的绝对时间、`OrderedFromStart` 与各步项目 UID，把同一条有序链作为一次开放。按实际区间关联赛季。原生结束时间含末秒的区间在读取时只加一次 1 秒。偏移日程从赛季起点按天计算。
3. 将未知、冲突或只有文件存在证据的身份留在 `pending`。有正式排程、游戏内显示或其他可核实证据后登记来源并设为 `approved`。测试、占位或不属于活动日历的身份标为 `excluded`。公开日历中的「敬请关注」只表达预告。物品仍按[收录审核](equipment-maintenance.md#新收录物品与名称)核实 `live`。
4. 再次复核候选差异。即使定义已准入，新的开放记录或变化的期间也需要独立确认。逐项核对 UID、类型、引用、简体中文、时间、数量、规则版本和开放证据。已确认的事实在首次收录时保存。将新增的赛季、规则、开放记录和详情写入独立快照文件，在索引的 `batches` 追加相对路径与对应资源 `source_id`。同一规则再次开放可直接引用原规则 ID。详情文件名去掉扩展名后即其标识。
5. 新增文件统一保存为 UTF-8、LF。用 `(Get-FileHash -Algorithm SHA256 -LiteralPath <文件路径>).Hash.ToLowerInvariant()` 核对实际字节，在索引 `files` 登记已审核摘要。快照加载拒绝重复身份、缺件、未知版本、摘要异常和断开的引用。普通生成器无权重算索引摘要。

[档案投影](../tools/season_topic/library.py)读取每批的 `supplements`。赛季专属档案以赛季代号作键，`catalog`、`voices`、`art`、`winter`、`handbook` 和 `updates` 分别登记目录、通讯、配图、冬季活动、活动手册与版本更新。每个键在全部批次中只登记一次。目录项可以仅有时间和名称。已有独立档案的条目须核对期间、赛季 UID 和主季票。收录旅程、猎捕与改装的档案还要核对项目、头号目标和改装归属。普通生成和 `review` 均不从当前资源重建这些档案。核查原生样本另用下方的 `resource_season_topic.py`。

## 更新与归档

所有时间使用 UTC Unix 秒，开放条件为 `start <= now < finish`。活动按自身结束时间冻结，赛季继续按自己的日程运行。原生复核保留已结束的事实和版本关联。普通生成仅消费审核后的本地快照，原始库替换、删除或更改显示名都不会自动更新历史名称和奖励。进行中条目的变动先审查差异，保留旧记录证据。历史勘误须单独核实和授权，不可通过日常重跑补写旧事实或覆盖过去的批次。文件摘要异常时先恢复已确认的原始字节并追溯原因。

Lua 按服务端时刻选择状态，输出北京时间和真实链接。Reader 按设备时区换算起止时刻、日期和日历分组，专题不附加时区文字。页面跨过边界、恢复可见或返回时校正状态。无脚本时依赖灰机重新解析，可能受缓存影响。到期不改 Registry 或发布回执。

- 首页只显示开放中的卡片。活动中心和单季日程共用「进行中」海报卡片，按首页的[优先级](homepage.md#赛季与当日活动)排列。限定活动卡片使用「限时活动」分类。后续活动按开始时间排列，已结束记录按结束时间倒序排列。单季日程只取该季开放记录，赛季归档后只显示历史区块。链接使用 `#event-<开放记录 ID>`，同一时刻只有一个对应锚点。
- 当前赛季入口与固定总览共用 `#timeline` 往期赛季目录。往期总览通过整卡直达已收录的当前赛季。没有开放赛季时隐藏切换区，当前赛季入口显示空状态。固定页保留原地址和正文，顶部显示归档状态。
- 赛季译名以快照为准。简中保留英文且其他官方中文包有译名时，在 [展示映射](../data/events/presentation.json) 的 `season_names` 登记经核实的赛季 UID、文本 GUID、原名和语言包。Y6S3 的「沉重真相」来自繁中同一条目，投影只替换当季名称及其季票标签中的赛季名。存档仍保留原始简中。核对 Registry 的正式标题后由地址生成器统一更新内部链接。

## 总览中的更新记录

更新记录随 `Module:TD2赛季目录` 一起生成。有固定总览的赛季在横幅下展示最近一次补丁，赛季结束后切换为「最终版本」。周年纪念活动展示活动内容。往期卡片仍直达总览。没有专题的时期在原行展开，新增专题后原行自动变为整卡链接。无脚本时直接展示更新记录。早期赛季使用行锚点，如 `#y3s9`。固定总览使用 `#updates-y7s2`。

1. 在本季 `notices` 中追加已核实的育碧新闻或《全境封锁 2》Steam 公告。填写公告日期 `date`、编号或标题 `title`、原文链接 `url` 和简短的 `summary`。有编号的小版本填写 `"patch": true`。投影按日期倒序排列。公告日期不做时区换算，与[构建和官方更新的对照](versioning.md)独立。
2. 在 `highlights` 记录本季要点。新增装备按种类写入 `gear`，使用登记的页面标识和实体 ID，保留当时的显示名称。不得用预告代替正式收录依据。第 8 季没有已确认的官方链接，保留空列表。
3. 核实来源并更新索引中该文件的摘要，执行下方的生成和检查。第 1、2 季按公告日期展示开放区间，快照里的原生期间保持不变。赛季切换、活动日程和首页不读取这两个展示日期。

## 赛季与限定活动的关联

- Y8S4 的主季票沿 wrapper 的 `myTieredRewardSet` 取值。同一文件中的活动通行证从自己的奖励轨道进入。旅程沿排程 `SCOUT_01` 的 `myAdditionalProjects` 确定。ISAC 阶段使用 `y8s4_season9_isac_core_max_stage_allowed`，不参与社区贡献。
- 极光的四件核心奖励取自 `mainmenu_primer.mretuigraph.decompiled` 的界面绑定。个人里程碑从 `community/communitychallenges.juice` 按追踪货币解析奖励组和实际发放项。服装贮藏箱从 LootTable 关联物品标签，保留引用到的往季物品。装备染色、武器皮肤与服装分别展示。
- `observations` 保留静态原件以外的证据。[育碧极光活动说明](https://www.ubisoft.com/en-us/game/the-division/the-division-2/news-updates/3uzDeXIWYA8ppeSIcmr0md/tuy8s41-the-polar-light-event)用于核对社区累计目标和参与条件。只有界面或独立证据明确绑定时，才把目标写在具体挑战下。未核实的开放顺序、服务器计数、个人进度和推测掉率不进入正文。

- 圣诞计划与极光各自保留开放记录。计划卡进入极光页的 `#project`，逐日核对有序项目和实际达标数。首日与第三日只需满足一项目标。
- 极光页的「活动地图」进入[地图](progress-and-map.md)的活动与悬赏图层。图层以固定活动页 ID 查询 `Module:TD2活动日程` 中不带章节锚点的开放记录。计划自己的起止时间只用于计划，不能代替活动时间。活动中心和单季日程共用顶部活动图鉴入口。
- 全域事件页绑定具体开放记录和规则版本。按日核对挑战 UID 与星数，按成就、奖励组和掉落表核对每档物品及替代项。只有机制资料的活动保留在索引中。

## 活动图鉴

「活动图鉴」打开 `event-global`，全域事件条目使用 `#global-<定义 ID>`。轮换活动通过 `event-rotation` 的 `#xp`、`#surge`、`#overdrive`、`#kenly` 分别进入经验值活动、涌动、过载和远征。每项保留 `#rotation-<定义 ID>`。

- 按活动定义关联已经审核的开放记录。优先取本季进行中的场次，再取本季最早的预告，开始时间相同时按开放记录 ID 排序。两者都没有时取本季最近结束的场次。本季没有排期时，详情仍可回看往季最近结束的场次，显示「上次开放」及起止日期。没有记录时不推测日期。
- 状态沿用简中 `menus.locpack` 的「进行中」「即将推出」「已结束」。列表按此优先级显示本季状态。本季场次全部结束时标灰字「已结束」，本季未排期或赛季空档期留空。全域事件的奖励链接取自选定场次，进行中或预告显示「奖励与每日挑战」，历史场次显示「查看往期奖励与挑战」。仅有机制资料时不借用其他场次的奖励页。
- 轮换活动按已核实的等级、材料、增益和奖励展示，奖励条件未核实时不标为满额奖励。带链接的材料保留快照中的名称，生成时按原生货币 UID 直达 `resource-index` 的 `#material-<小写 UID>`。装备组涌动和品牌涌动分别链接到 `equipment-index` 的 `#td2-index-gear_sets` 与 `#td2-index-brands`。常驻说明不显示远征开场推送。尚无完整审核资料的公告不设置跳转。

## 固定赛季专题

首次收录专题时，用[原生读取器](../tools/season_topic/details.py)的 `read_sections(export, season, observations)` 生成候选。参数分别为当前版本的 `Export`、已核实的赛季记录和独立核实的关联。用 `equipment_links` 检查奖励与装备实体。审核后将独立文件登记在同批次的 `sections` 和 `audio` 下，以赛季 ID 为键。录音文件清单可选。已登记专题由 `review` 复核原生差异，保留既有音频，已结束赛季跳过原生重读。

- [赛季改装](../tools/season_topic/modifiers.py)从赛季引用的 ISAC 配置取条目。按参数位置保留显示单位、运算和逐级值。以奖励中解锁的改装 UID 反查旅程项目。界面值和脚本中的结算过程分开核对。
- [旅程与侦察](../tools/season_topic/projects.py)沿项目、排程、战役和奖励组关联。阶段完成数与目标数分开。目标的 `myDescription` 是要求，侦察的 `myAdditionalText` 是线索。角色等级 40 的基础值取自[原生奖励与曲线](../tools/season_topic/rewards.py)，不叠加账号的经验加成。随机池保持池名。Y8S4 已开放侦察可补做到赛季结束，轮换周期仅用来定位开放时刻。
- [周年纪念活动](../data/seasons/season-10yearanniversary-archive.json)只收录总览与季票。原生排程按期间 UID 绑定十周年 wrapper。归档时其 `myTieredRewardSet` 为空，依据 `TenYear_Anniversary_EventPass`、官方通行证说明与 wrapper 引用，显式绑定 `tieredrewardset_10YA_eventpass`。按档位 UID 从专属表和 `tieredrewardcommon_seasons` 解析 50 级奖励。多件服装使用原生物品图，按奖励顺序在独立图集中排格。
- 季票保留奖励集合、轨道、等级和档位 UID。不同通行证允许引用同一档奖励。图纸按成品 UID 关联，普通装备组、具名装备、具名武器和奇特物品按各自实体及锚点寻址。历史奖励名称仍从快照读取。
- 往季侦察按实际周号保留空缺。缺少首周起点时不根据第二周倒推。猎捕行动的其他通讯按序列与通讯 UID 关联，使用 `#manhunt-comms` 和单条录音锚点。改装的逐级表保留每个原生参数的位置和单位，只有经过核对的效果进入说明。
- 固定日程直接读取本季已审核开放记录。底层数据按开始时间排列，展示时将进行中的活动单独按优先级排序。通用规则和一次开放分别引用，返场不复写早期日程。

[展示投影](../tools/season_topic/sections.py)只保留阅读所需字段。[配图工具](../tools/season_topic/artwork.py)的 `modifier_icon` 按 Sprite ID 裁图，`pass_sheet` 按档位引用的纹理去重复用。图集顺序、来源摘要和列数与登记一致。若档位示意图错指另一物品，只能在 `pass_art` 的 `inventory_icons` 中按档位 UID 绑定该档实际发放物的图标。材料、经验和轮换奖励的独立图标由 `reward_icons` 按身份关联。轮换的奇特贮藏箱使用原生物品的彩色图，品质取自共用奖励外观。

### 通讯与字幕

猎捕通讯随赛季数据一次收录，与[进度收藏品](progress-and-map.md#游戏更新)按 UID 对应。各周通讯及已有录音和字幕提前展示，侦察任务仍按排期从「尚未开放」切换为「开放时间」。Y8S4 第 11–13 周暂缺音频，保留通讯正文，待游戏更新提供声源后核对补录。

从每周奖励中的收藏品到对应过场时间轴，按[录音工具](../tools/recordings.py)的以下顺序核对。

1. `timeline` 保存说话轨、事件 GUID、绝对起止和全长。用 `resolve` 对照 `hunter/localization/packages/` 的 `oasisids.txt`、`durations.txt` 及中英文 `subtitles.locpack`。字幕中的 `split` 表示相对该事件起点的分句结束时间。`captions` 保留换行、颜色、静音和重叠段。
2. 只对已核准的序列提供同构建的英文 WAV 列表。每个 OASIS 行号必须唯一匹配以 `_<行号>.wav` 结尾的声源。`mix` 校验单声道、48 kHz、16 位 PCM 和样本长度，按绝对位置混合。`encode(sequence, files, ffmpeg)` 调用本机带 libvorbis 的 FFmpeg，在内存中返回 OGG 候选字节与清单。保留采样级证据，复听并在浏览器复核句界后登记。
3. `recordings` 按通讯 UID 关联 Registry 资产，核对语言、序列、文件与清单摘要。时长和波形按交付文件的采样数及采样率校验。字幕按每种语言的实际分句绑定，同一事件允许中英文分成不同句数。普通生成不调用编码器。缺声源时保留已核实的通讯信息和字幕，缺译文时不代填。无音频登记就不生成文件引用。实际媒体嵌入和浏览器解码能力分别验证。

## 页面与生成

[赛季页面](../wiki/pages/seasons/)和[活动页面](../wiki/pages/events/)为独立人工维护的 WikiText 外壳。赛季使用[赛季页模板](../wiki/templates/TD2赛季页.wiki)，活动分别使用限时活动、全域事件或轮换活动模板。页面调用[公共渲染器](../wiki/modules/TD2赛季活动.lua)，顶部栏目条提供同季导航。极光的补充正文单独维护在[补充模板](../wiki/templates/events/y8s4-polar-light-supplement.wiki)的 `includeonly` 内，空内容不占位。公共渲染器、样式、补充正文和数据模块分开登记。

- 新建固定页使用独立的主命名空间斜杠标题、稳定 ID 和唯一 `related_entity`。赛季示例为 `season-y8s4` 和 `season:y8s4`。赛季子页按已登记的后缀及实体关系显示真实链接，没有固定页面的栏目不显示。限定活动页关联具体开放记录。共用规则页的路由由定义和可选锚点决定。只有实际建页后才填写路由。
- 地址通过 `{{TD2页面地址|标识}}` 或 Lua 的等价解析取得。Registry 变动后执行 `node tools/equipment/catalog.cjs generate`，复查其生成差异。具名武器沿原有重定向定位型号。封面、徽章和物品图按[图片命名](IMAGE-NAMING-STANDARD.md)登记，历史专属图片保留独立身份。无图可省略展示映射。已登记引用的路径、纹理、图集或摘要不符会中止生成。未上传的合法登记仍生成引用，发布时按依赖顺序处理。
- [生成器](../tools/season_topic/projection.py)在写入前统一校验数据、图像关系、目标和所有权。首页的两个日程模块分别归 `tools.homepage_season` 和 `tools.homepage_events`，独立详情数据归 `tools.season_topic`。每个 Wiki 源按实际 UTF-8 正文单独计量，须小于 2,097,152 字节。展开 HTML、图片和脚本开销另计。
- 按赛季分开的[旅程与猎捕补充模板](../wiki/templates/TD2赛季补充/)各自为 `manual`。在对应 `#switch` 的默认分支之前按身份添加已核准的文字。阶段或周使用项目 UID，单项目标使用本季对应要求的 `task.guid`。旅程选中目标的补充与该项目标奖励一起显示在侧栏，无脚本和打印时紧随对应条件。阶段补充放在阶段内容之后。保留空的默认分支。不要在 Lua 数据中编辑攻略。更换目标前核实旧分支是否仍适用。

```powershell
& $py -B -m tools.season_topic generate
& $py -B -m tools.season_topic check
& $py -B -m unittest discover -s tests -p 'test_season*.py'
& $py -B -m unittest discover -s tests -p test_recordings.py
& $py -B -m unittest discover -s tests -p resource_season_topic.py
```

`check` 只检查派生一致性。最后一项使用完整工程的原生样本。共享模块、登记和发布依赖变化时按[部署验证范围](deployment.md#验证范围)运行离线验证。

## 预览与浏览器回归

沿用[首页预览](homepage.md)和[Reader 组件](td2-reader-component-architecture.md#赛季与活动)。预览输出到未占用目录。打开 `active/index.html`，也可按页面 ID 直接打开对应的 HTML。组合预览使用 `tools.frontend_review --output dist/site-review --sim-build dist/damage-simulator-wiki-ui --as-of 2026-12-21T08:00:00Z`。

```powershell
$dir = 'dist/season-review'
& $py -B -m tools.homepage_preview "$dir/active" --as-of 2026-12-21T08:00:00Z
& $py -B -m tools.homepage_preview "$dir/holiday" --as-of 2026-12-24T08:00:00Z
& $py -B -m tools.homepage_preview "$dir/polar-archive" --as-of 2027-01-07T08:00:01Z
& $py -B -m tools.homepage_preview "$dir/season-archive" --as-of 2027-03-16T08:00:01Z
& $py -B -m tools.homepage_preview "$dir/before" --as-of 2026-11-26T07:59:59Z
& $py -B -m tools.homepage_preview "$dir/no-art" --as-of 2026-12-21T08:00:00Z --without-assets
node tests/season-topic.browser.cjs $dir dist/season-review-check
node tests/season-library.browser.cjs "$dir/active" "$dir/recordings.json"
```

浏览器回归直接访问本地文件，检查标题、链接、无脚本内容、缺图、轮播、指定时刻前后各一秒的状态和不同视口。专题还覆盖跨周补做、深链、季票翻页、旅程目标与侧栏奖励联动、活动排期切换、打印、按需脚本失败、英文录音解码和字幕定位。资料库回归使用带素材的目录，逐页检查站内链接、锚点、声音解码、播放和双语字幕，写到新的 JSON 文件。组合回归使用由当前 Reader 构建的模拟器。需要测试自行调节浏览器时钟时，构建组合预览应省略 `--as-of`。实际灰机解析缓存及 Lua 消耗需在站点单独观测。
