# 首页维护

「首页」维护页首、左栏的赛季、活动和站点统计，以及右栏的游戏资料、游戏机制、实用工具和社区动态。「模板:TD2首页导航」维护「游戏资料」矩阵。普通编辑者可以使用这两页的「编辑源码」和「显示预览」。灰机顶栏提供站内搜索和 Ctrl K 快捷键。

## 修改栏目

每个栏目在「模板:TD2首页导航」中占一行。示例见下方。

```wikitext
{{TD2首页入口|名称=装备|图标=TD2-Gear-Chest-Icon.png|目标={{TD2页面地址|equipment-index}}}}
{{TD2首页入口|名称=技能|图标=TD2-UI-Skills-Icon.png|目标={{TD2页面地址|skill-index}}}}
{{TD2首页入口|名称=进度|图标=TD2-UI-Progress-Icon.png|目标={{TD2页面地址|progress-index}}}}
{{TD2首页入口|名称=地图|图标=TD2-UI-Map-Icon.png|目标={{TD2页面地址|map}}}}
```

移动整行即可调整顺序。新增栏目时填显示名和已登记的图标文件名。栏目有可读的总览页时再填「目标」，外部页面填「外链」。删除栏目时删除整行。模板末尾三个无参数调用供四列、三列、两列矩阵补齐尾行，编辑者无需计算空位。每个补位只显示细线叉号，读屏和 Tab 顺序均略过。

| 栏目 | 总入口与细分类归属 |
| --- | --- |
| 装备 | 「游戏资料/装备」调用「TD2装备导航」。品牌套装、装备组、具名装备、奇特装备由原 Navbox 维护。 |
| 武器 | 「游戏资料/武器」调用「TD2武器导航」。常规武器、具名武器、奇特武器、特有武器沿用该索引的分组。 |
| 技能 | 「游戏资料/技能」列出 12 个技能族，「TD2技能导航」链接各族页的变体。 |
| 制作与获取 | 「游戏资料/制作与获取」汇总装备获取、制作与图纸、材料转换表，目标为 `crafting-acquisition-guide`。 |
| 原型、资源 | 分别进入「游戏资料/原型」和「游戏资料/资源」。 |
| 敌人图鉴 | 进入「敌人图鉴」，目标为 `enemy-atlas`。 |
| 进度、地图 | 分别进入 `progress-index` 和 `map`。[游戏资料汇总页](../wiki/pages/site/hub-reference.wiki)另保留活动中心，顶栏的游戏资料菜单也有地图入口。 |
| 天赋、专长、专精 | 分别进入 `talent-index`、`specialization-index` 和 `expertise-index`。三页共用[成长资料模板](../wiki/templates/TD2成长资料.wiki)。 |
| 服务器状态 | 进入育碧服务器状态页。「彩蛋」参数指定首页可见停留满 60 秒后显示的名称，悬停或聚焦时恢复。 |

「游戏机制」依次链接威胁度与索敌机制、悖论机制与特例、[火力压制机制](../wiki/pages/mechanics/火力压制机制.wiki)。首页、[机制汇总页](../wiki/pages/site/hub-mechanics.wiki)和[机制导航](../wiki/templates/机制导航.wiki)通过「TD2页面地址」解析稳定 ID，显示文章短名。火力压制机制使用轻机枪弹药图标。顶栏前三项与文章顺序一致，第 4 项为「全部机制 →」。「实用工具」通过「TD2页面地址」链接配装伤害模拟器和配装仇恨模拟器。[实用工具汇总页](../wiki/pages/site/hub-calculators.wiki)还提供两份使用指南。每份指南位于对应模拟器的「使用指南」子页。

灰机[站点顶栏](../wiki/pages/system/Subnav.wiki)按游戏资料、游戏机制、实用工具、娱乐分组。「装备与武器查询」从「实用工具」或游戏资料汇总页进入。「从夯到拉」与「品阶靶场」只在顶栏「娱乐」菜单提供入口。站标和站名由皮肤提供。下拉菜单的「页面名称」填写 Registry 中的实际标题，保留站点导航表单声明。资料与机制菜单末项分别链接[游戏资料](../wiki/pages/site/hub-reference.wiki)和[游戏机制](../wiki/pages/site/hub-mechanics.wiki)。站点[自定义页脚](../wiki/pages/system/Footer.wiki)在通用页脚之前显示授权、致谢及协作入口。

## 赛季与当日活动

首页调用 `{{TD2首页消息栏}}`。赛季和活动跟随原生日程，缺少条目时各自保留标题和一行空状态。[消息栏模板](../wiki/templates/TD2首页消息栏.wiki)

首页和[赛季与活动专题](seasons-and-events.md)共用已审核快照。在完整工程用 `python -m tools.season_topic review` 比较原生变化，审核并登记快照后用 `python -m tools.season_topic generate` 成批生成。可以通过[资源查询](../tools/asset_import/README.md)追溯原生定义。

赛季按启用排程和 wrapper UID 收录，使用 UTC 秒。封面和徽章按原生引用和 Registry 资产 ID 另行关联，可选图片缺项时保留文字。单独检查[赛季日程](../wiki/modules/TD2赛季日程.lua)用 `python -m tools.homepage_season`，附加 `--write` 只更新该模块。

封面下方居中显示赛季编号与名称，以及周、日、时倒计时。蓝环中央使用赛季定义 `mySeasonPassIcon` 指定的徽章，环下的结束时间随读者设备时区换算，时区未知或无脚本时显示北京时间。蓝环按「已过时间 ÷ 赛季总时长」从十二点方向顺时针填充，白色方块标出弧尾。首次渲染和浏览器更新均使用同一组赛季起止时刻，结束时切入下一条已登记赛季或空状态。[赛季模块](../wiki/modules/TD2首页赛季.lua)

活动日程涵盖赛季活动、全域事件、日历公告和启用的限时计划。名称按原生 UID 关联本地化，时间来自季内偏移和持续天数或计划池的绝对区间。有序计划链只占一张卡。单独检查[活动日程](../wiki/modules/TD2活动日程.lua)用 `python -m tools.homepage_events`，附加 `--write` 只更新该模块。

轮播首卡和活动中心的进行中列表按限定活动、限时计划、全域活动、常规轮换、预告排序。同类依次比较结束时间、开始时间和开放记录 ID。预告只标「预告」。读者选中的活动仍在开放时，跨边界更新保留该项和有效焦点。

有固定资料页的赛季和活动使用单个真实链接覆盖卡片，保留日期悬停区及轮播控件。目标由[展示关系](../data/events/presentation.json)解析。有资料、无详情页的条目保留可读信息。消息卡的「目标」接受站内页名，可用 `{{TD2页面地址|event-y8s4-polar-light}}` 取得。「来源」保留外链写法，手工同时给出时只用「目标」。

「赛季信息」标题进入 `season-current`，赛季卡直达对应的固定总览。「活动日程」标题进入 `event-index`，活动中心与固定赛季日程均从顶部进入活动图鉴。没有详情或规则的活动仅展示日程，结尾的「敬请关注」没有跳转。全域事件按开放记录进入已核实的版本或事件索引，常规轮换按定义进入规则锚点。圣诞计划链接到极光页的计划段落，仍按计划自身的排程展示。赛季页通过顶部栏目条切换已收录的资料。总览下方的「往期赛季」时间线显示归档记录，往期总览另有当前赛季整卡入口。固定赛季日程和活动中心依次列出进行中、接下来和已结束的开放记录。点击「已结束」整行标题可展开，禁用脚本或打印时完整显示。首页只读取摘要，不加载专题奖励表或录音播放器。

日历使用各条目的海报或公告背景。中央公园活动的公告直接指定 `dlc3_event_timeline.dds`。限时计划优先取自身的背景覆盖，否则按活动槽查所属计划来源。“牧羊人”活动的六步计划都使用行动基地来源的 `projects_ui_nz_boo.dds`。

活动日程的海报按游戏的 450 × 600 画框显示。顶部黑条持续显示状态与剩余时间。深色底栏显示类型、名称和图标，鼠标悬停时变为橙色并沿海报向上展开，停在中心徽记外圈下方。鼠标移开即收起。活动类型取原生中文本地化，图标按定义中的图集与 Sprite ID 关联已登记的图片。游戏用完整纹理坐标填充图片区，因此解包中以方形保存的日历图在网页上也按 3∶4 显示。手动填写的普通图片保持自身比例并裁入同一画框。

到开始时刻显示，到结束时刻撤下。剩余时间在首次渲染和浏览期间都按结束时刻计算。悬停剩余时间可查看完整起止时间，浏览器按读者时区显示，无法识别时区及无脚本时使用北京时间。打开的页面会在活动边界更新。多项每 12 秒轮换，鼠标悬停或键盘焦点在轮播内时暂停，Q/E 和方点可手动翻页。减少动态效果时手动翻页，无脚本时顺序显示渲染时正在进行的活动。编辑者仍可用消息栏的「活动」参数覆盖默认日程。[活动模块](../wiki/modules/TD2首页活动.lua) · [消息卡](../wiki/templates/TD2首页消息卡.wiki)

翻页时海报直接切换，底栏的活动类型、名称和右侧图标在 0.2 秒内从离散色块恢复。溶解时长取自游戏「最新消息」组件。启用减少动态效果时，翻页与底栏展开均即时完成。

## 页首、框体和布局

页首使用通栏华盛顿全景，官方英文 Logo 置于左下方，读屏名称为「全境封锁2」。正文宽度不超过 38rem 时调整取景，将纪念碑留在字标右侧。[官方 Logo](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2221490/logo.png) · [全景原图](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2221490/library_hero.jpg)

栏目图标的文件名见[首页导航](../wiki/templates/TD2首页导航.wiki)，原生图集、区域与来源可查[图片登记](../publishing/registry.json)。需要核实游戏原件时，在完整工程使用[资源查询](../tools/asset_import/README.md)。

首页按需调用「Html:TD2首页样式」。单元使用 Reader 的 `td2-frame` 和「TD2边框角节点」。赛季栏、资料矩阵、游戏机制、实用工具、最近更改和最新评论各自在顶部调用「TD2分割线」，两个方形端点与各自栏边对齐。游戏机制和实用工具两栏的容器使用 `div`，避免灰机在 `section` 之间插入占据网格位置的空段落。单列时分割线随栏目排列。[分割线模板](../wiki/templates/TD2分割线.wiki) · [角点模板](../wiki/templates/TD2边框角节点.wiki)

有目标的首页单元使用 `td2-home-link` 和 `td2-home-label` 实现整块链接与焦点框，悬停或聚焦加亮，按下切为橙底深色。站点配色和框体继续使用公共样式。`td2-navbox` 根类用于需要 Reader 移至词条页尾的导航箱。[Reader 样式](../ui/brand-sets/brand-sets.css)

首页布局、断点、间距及数字比例由[首页样式](../wiki/pages/site/TD2首页样式.wiki)维护。

## 真实数据与快照

「模块:TD2首页统计」把编辑数 `NUMBEROFEDITS:R` 放在圆心，对应内侧橙环。下方的页面数使用 `NUMBEROFARTICLES:R`，与「特殊:统计」的内容页面数一致，对应外侧紫环。读数及悬停时的目标均直接显示整数。每圈从十二点顺时针绘制，白色方块跟随弧末端。下一里程碑取严格大于当前计数的最小 2 的幂，弧长占比为「计数 ÷ 下一里程碑」。零和未知都显示空轨道，读数分别显示 0 和破折号。[灰机魔术字](https://www.huijiwiki.com/wiki/帮助:魔术字)

游戏道具栏引用 `styleguide_progressrings`。网页复用其轨道、弧宽、间距和等宽白色端点的关系。中心大数字参照启用等宽数字的 `Number 04`，按圆径缩放，长数字自动缩小。站点优先使用已安装的 Borda Medium，其次使用现有的 Sansation。本地预览从原生导出加载 Borda 数字。统计标题字号为「活动日程」的 1.6 倍，编辑数标签、页面数标签和页面读数均与「活动日程」同字号。环下方用「关注数:」和凤凰图标引出灰机 `NUMBEROFFOLLOWERS` 的实际读数。原生依据位于完整维护环境的 `styleguide_circlecentertext_new.mcompoundnode.decompiled`、`presetfonts.juice` 与 `styleguide_progressrings.mcompoundnode.decompiled` · [首页统计模块](../wiki/modules/TD2首页统计.lua)

「最近更改」使用灰机原生 `<siteactivity style="log" limit="6" />` 显示最近 6 条动态。头像、包含作者和页面链接的动作描述，以及右侧的相对时间均由灰机组件排版。[灰机 Siteactivity](https://www.huijiwiki.com/wiki/帮助:解析器扩展标签#Siteactivity)

「最新评论」紧接「最近更改」，使用灰机原生 `<commentsoftheday />`。评论、回复及空状态均由灰机显示。[灰机 CommentsOfTheDay](https://www.huijiwiki.com/wiki/帮助:解析器扩展标签#CommentsOfTheDay)

本地生成器使用相同的页面、模板、Lua、Reader 样式和脚本。线上服务独有的计数与动态取自注明时间的公开站点快照，相对时间以采集时刻为准。目录中同时生成可点击的装备和武器索引。`$py` 按 [README](../README.md) 或 [AGENTS](../AGENTS.md#python-与验证) 指向项目 Python 3.12+ 解释器：

```powershell
# 源码副本离线预览（省略本地登记图片与站点快照）
& $py -B -m tools.homepage_preview dist/home-review --without-assets

# 完整维护环境（含本地登记图片、站点快照与原生字体；若 Lua 依赖在 .cache/python 则先设置 TD2_LUA_TEST_PATH）
$env:TD2_LUA_TEST_PATH = (Resolve-Path '.cache/python').Path
& $py -B -m tools.homepage_preview dist/home-review
```

`index.html` 可加载本地游戏数字字体，`release.html` 使用站点的字体设置，两者均渲染登记的首页原文。`empty.html` 展示赛季与活动的空状态。站点计数、最近更改和最新评论使用快照，赛季和活动默认跟随实际时钟。传入 `--as-of 2026-11-24T07:59:59Z` 可从指定时刻回放，省略时区时按北京时间解释。附加 `--skin-snapshot` 并指定保存有 `manifest.json` 和 `media/` 的站点备份目录可复现皮肤底图和字体。

附加 `--portable` 后可直接打开本地 HTML，在[进度与地图](progress-and-map.md)中按需读取录音小节。同一预览目录下可按页面 ID 打开固定页，例如 `season-y8s4-journey.html#journey-02` 和 `season-y8s4-manhunt.html#scout-01`。在独立输出目录追加 `--without-assets` 可核对无图片、无音频文件时的正文和链接。多组回放命令见[专题预览](seasons-and-events.md#预览与浏览器回归)。

使用 `tools.frontend_review --output dist/site-review --sim-build dist/damage-simulator-wiki-ui` 将已构建的模拟器与 Reader 示例打包。打开 `pages/a/site.html` 核对首页、模拟顶栏和自定义页脚。运行 `node tests/site-navigation.browser.cjs dist/site-review dist/site-review-check` 可验证链接和排版。灰机菜单的实际显示由站点皮肤决定。

## 部署与回退

先按部署流程核对远端修订并备份。Registry 登记页首与导航素材、赛季和活动的配图及日程、Reader 资源、首页样式、统计模块与首页模板。回退时先还原首页及专用模板和样式。共享 Reader 文件按差异撤回首页调用并保留其他词条的修改。[部署流程](deployment.md)
