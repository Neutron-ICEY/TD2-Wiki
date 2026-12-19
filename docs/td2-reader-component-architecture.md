# Reader 与 Editor 组件

页面数据、共享规则和程序分开维护。字段及操作方法见 [装备维护](equipment-maintenance.md)。

| 层 | 入口 | 职责 |
| --- | --- | --- |
| 原生投影与比较 | `tools/equipment/native.py`、`merge.cjs`、`import.cjs` | 解析已登记原生关系，比较语义字段，保留未变化或不可确认的内容 |
| 固定资料 | `data/equipment/records.json`、`tools/equipment/database.cjs` | 按实体身份维护各系列固定事实、型号与属性配置，导入与生成共用 |
| 文本结构 | `ui/editor/src/parser.js`、`source-patches.js`；`tools/equipment/page.cjs` | 解析嵌套模板、定位字段和稳定记录、局部写回与重开检查 |
| 页面效果 | `page-effects.js`；`TD2资料记录.lua` | 统一效果传输合同、关联与 Reader 展示 |
| 装备领域 | `mapped-domain.js`、`page-fields.js`、`mapped-ui.js` | 共用身份、人工字段与表单 |
| Reader | `TD2资料映射.lua`、`TD2品牌投影.lua`、`TD2装备组投影.lua`、`TD2奇特装备.lua`、`TD2武器.lua` | 组合共享模板与各系列结构，独立于 Editor 运行 |
| 技能 Reader | `TD2技能.lua`、`TD2技能映射.lua`、`技能信息`、`TD2技能导航` | 原生身份绑定变体、分阶与美术，复用控制色、边框、数值行、模式切换及共用或分模式脚注。变体选择与装备检视器的方形磁贴一致，专长分支图标位于对应变体标题卡右侧。获取方式随当前变体展示，无脚本和打印时逐项保留。插件型号在各槽位内独立展开。[技能维护](skills-maintenance.md) |
| 公共展示 | `TD2装备槽行`、`TD2主属性列表`、`TD2天赋资料`、`品牌图纸列表`、`TD2材料行`、`TD2图标` | 属性、天赋、图纸、材料与图标格式 |
| 站点编辑 | `site-session.js`、`mediawiki-adapter.js`、`site-entry.js` | 最新修订读取、预览、冲突保护、保存与重开 |
| 共享目录加载 | `tools/equipment/catalog.cjs`、`TD2编辑数据值.lua`、`TD2编辑数据.lua` | 独立发布共享资料，Editor 打开时加载 |
| 样式与交互 | `ui/brand-sets/`、`ui/editor/editor.css`、`wiki/pages/site/Common.css` | 正式深色显示、字体、模式切换、导航折叠与编辑控件 |

装备组 Reader 模块维护源为 `tools/gear_sets/reader.lua`；生成到 Wiki 的文件归属由 registry 标记。品牌和奇特的主 Reader 模块直接维护在 `wiki/modules/`。

Reader 在文档解析完成后首次收集模式面板、查询行和图表。解析期间触发的内容钩子、DOM 观察器和重复脚本共用 `DOMContentLoaded` 入口，避免将尚未完整的表格标记为已挂载。解析后的动态内容仍由原有钩子和观察器处理。

普通与具名装备共用部位和属性模板；装备组保留件数、胸甲/背包增强、核心力量三核心；奇特保留自身属性槽、多个天赋和重新配置图纸。装备、武器和技能的正文分节标题只用于阅读与定位，章节保持展开。品牌与装备组的「外观收藏品」由 Lua 按部位输出独立原图和中英文名称。Reader 默认折叠，整行标题控制展开，切换部位或具名卡片时保持展开状态。同部位跨型号按外观品质从低到高稳定排列。桌面两列，窄屏单列，色条表示外观品质。具名卡片保持原锚点，复用外观显示原版名称和图片。「制作与获取」随选择切换装备图纸、图纸获取和装备获取三栏。武器页签同步切换原生枪图、裁切、名称、品质与资料。武器皮肤复用整行折叠和双列布局，卡片沿用技能外观的中性色，原型链接独立展示。装备和武器各类名称仅在中英文不同时显示英文副标题。导航、单件补充资料和技能插件型号独立开合。PvE/PvP 面板只显示该模式已有内容，切到 PvP 时用紫色底标记模式面板，包括装备组的件数加成和天赋位。

武器共用一个 Reader 骨架。原版和具名子记录位于同一实体，通过顶部磁贴切换，奇特武器与特有武器独立成页。使用共享品质标题卡、分节标题、天赋与图标、属性行、图纸、获取、人工脚注和页面操作。天赋紧接属性之后、位于武器控制力之前，使用共享灰底标题和天赋正文模板。随机槽以中性正文显示「随机武器天赋」。具名装备的固定天赋名称可用具名金，其他名称随正文或原文色标着色。完整武器图按原始透明边界排版，保留全部非透明像素，原图文件不裁剪、不重绘。内联宽度受原图有效像素限制，点击使用共享图片查看器。`weapons.py` 复用装备 Navbox 的 markup。装备与武器导航高亮同一页面的全部条目。具名锚点保留在正文中，用于深链选中对应磁贴。检视器启用后，左侧目录不再重复列出已合入磁贴的具名章节和子项。

具名防具、装备组、奇特装备及武器的固定天赋使用 `TD2天赋资料`。名称为 18px、字重 600，正文为 16px。天赋图标直接请求登记原图，显示为 96px，视口宽度不超过 700px 时显示为 64px。模式面板保留独立正文和脚注。装备组按件数和增强部位分组。技能分阶、原型强化和专精保留各自布局。

主命名空间的阅读页仅调整可见大标题。管理员保留完整路径，其他读者隐藏首段并以「 · 」连接其余各段。浏览器标题、真实页面名、URL 和复制链接保持原值。

装备导航使用 `navbox-records.cjs` 只读解析当前页面与 `records.json` 获取名称和关联，不依赖 Editor Runtime；`ui/brand-sets/equipment-navbox.json` 只负责排序与展开。`TD2图标` 保留冻结资源映射，图片可用性由对应场景判断。站点 Infobox 是外部基础组件，项目维护自己的参数和样式。

同一型号和模式下，相邻固定天赋共用正文细分隔线。装备组的件数奖励和部位增强沿用各自的分组标题。详情页导航按 214 px 最小列宽和 6 px 间距排布，余宽在各列间均分。容器窄于两列时使用单列，末行沿用上方列宽。装备、武器、技能和机制导航的总标题链接到各自的索引（机制为首页「游戏机制」栏目），Reader 另加右侧折叠按钮；在索引页本身，MediaWiki 输出自链接，标题只保留折叠按钮。读者不使用原生分类导航；仅供维护追踪的分类页加 `__HIDDENCAT__`。最后一个正文区块与导航标题的间距由导航上方的 2 rem 控制。

型号、资源、计算器、套装件数和指南仿真的文字胶囊共用 Reader 样式。普通标签为灰字灰框，具名、警告、原型和套装件数保留各自的语义色。

正文提示框统一使用 `TD2提示框`：类型为校对、信息、指南（蓝）、变动、待补充（琥珀）和失效（红），左侧色块内是已登记的原生 `TD2-UI-*-Icon.png` 图标。校对类只记录「最后校对」的赛季与适用范围，不与当前版本比较；规则改动时由编辑者改用变动或失效。`机制页头` 是机制文章顶部的校对提示框。`机制导航` 与其他导航共用 `td2-navbox` 结构，在页尾以卡片列出各机制主题，当前页卡片由 Reader 按页面名高亮，新增主题时在模板中追加一张卡片。

指南图解使用 `Module:TD2仿真UI`：`{{#invoke:TD2仿真UI|render|<数据页>|<功能块>}}` 单独成行，参数写在 `Module:TD2仿真UI/<数据页>`。每个功能块是固定壳体（preset）加引线标注，壳体宽度只取 320、360、400、440px，标注的 `at` 只能是该壳体的语义槽位，未知或重复槽位、超范围的宽度与折线偏移都会报错。输出为单行 div/span/ol/li，图标是模块内写死的已登记 `[[File:]]`，不使用行内自定义属性或 `data:`。壳体 `aria-hidden`、不可选中也不响应指针；标签与图例保持可选中，图例始终在 DOM 中。默认样式 `line` 为锁定块锚点、1px 白线和白色端点；密集标注用 `key`（编号角标 + 侧栏图例）。容器窄于 640px 时都降级为编号角标和下方图例。样式在 Reader 的「仿真界面与引线标注」段，几何不变量写在该段注释中。

Reader 视觉与排版以桌面端灰机 Wiki 为基准。普通窄屏下的换行、间距、图标占位和局部遮挡不单独优化；任务明确要求或出现实际影响操作的布局与交互缺陷时，仍按对应视口做视觉核查。

主命名空间阅读页由 `#firstHeading` 的 `--td2-page-gap` 独自留出分割线到首块内容的 18px。正文、索引和检视器的首块不再加顶距。目录、隐藏占位和章节外壳不计作首章。后续章节保留各自段间距。

Reader 的 `:root` 为页面、计算器和局部样式提供角点几何。以边框盒外缘为起点，方点中心向内半个线宽。无边框侧用 `--td2-node-edge`（线宽减点宽再除以二），有边框侧用 `--td2-frame-node-offset`（再减线宽，换算到内边距边缘）。线宽 1px、点宽 4px 时分别是 −1.5px 和 −2.5px。滚动容器用 `--td2-node-buffer` 留出半个点宽的绘制空间，同量负外边距维持内容对齐。

灰机把 `[[File:]]` 输出为 `span[typeof="mw:File"]`，无链接的图片内层再包一个 `span`。弹性或网格图标容器中的图片按块显示，不受皮肤行高影响。以内联标签开头的源码行会被包进 `<p>`，网格和弹性容器的每一行须以块级标签开头。装饰图和旁边已有名称的图片写 `alt=`；没有相邻名称的语义图标由容器的 `role="img"` 与 `aria-label` 命名；带链接的图片保留替代文字作为链接名称，由样式隐藏加载中显示的文字。`tools.frontend_review` 的离线页面按同样的图片结构和段落规则渲染，并保留皮肤的浅色 `code`。

Node 使用 `equipment-inputs.cjs` 直接读取本地目录；浏览器只加载 `catalog.cjs` 生成的实体身份摘要。完整固定事实由 `projection.cjs` 生成 Reader 数据模块。Runtime 只包含程序、人工字段合同、样式与工具链，普通数据更新不改变 Runtime 版本。正式构建由 `ui/editor/production/build.cjs` 执行（`--verify-inputs` 校验完整输入集与产物，不重新编译），`tools.brand_sets.production` 按 `publishing/reader-editor-production.json` 组装前端资源，Entry 须按实际 Runtime 回读绑定；详见 [Editor 构建](../ui/editor/production/README.md)。Editor 集中回归入口为 `ui/editor/production/formal.test.cjs`，全套离线检查入口为 `tools.verify`。

## 属性机制链接

`TD2资料记录.lua` 的 `attributeLinks` 集中维护稳定属性 ID、允许的完整属性名称及经 Registry 核实的目标页面标题。`body` 渲染品牌/装备组效果，`attributeName` 供生成的 `TD2词条名称`、`TD2次属性名称` 使用；后者也覆盖具名和奇特装备的固定词条。名称模板的生成源是 `tools/brand_sets/build.py`。

增加关联时先核实目标身份，再添加映射；映射直接使用已核实的页面标题。当前 `bonus_increased_threat` 的“威胁度／提升威胁度”和 `minor_attribute_reduced_threat` 的“降低威胁度”将完整属性名称链接到“威胁度与索敌机制”（Registry ID `mechanic-threat`）。新增关联也统一链接完整属性名称；数值、单位和描述不变。未知 ID、未登记名称、天赋名称、人工正文均不做替换。链接继承所在属性的颜色，并提供下划线和键盘焦点。

## 深色原生控件

带表单的新 Wiki 组件在自有根节点使用 `.td2-control-palette`。默认加载的 Reader 样式在该范围和装备 Editor 根节点内提供文字输入、按钮及下拉选项的基础配色。灰机皮肤直接给 `option` 指定深色文字，`color-scheme: dark` 只能选择原生控件外观，因此 `option` 和 `optgroup` 需要显式的文字与不透明底色。浏览器或操作系统可以接管原生菜单高亮。提示文字按字段自身的前景色计算。

方案 A 直角复选框只作用于 `.td2-control-palette`、`.td2-atlas`、`.td2-calculator` 和 `#td2-damage-simulator` 内的原生复选框。沿用键盘操作和可见焦点，强制配色时由系统绘制。单选框保留原生外观。

阅读页背景适用于整页，控件样式只作用于自有容器。页头搜索、源码编辑和灰机弹窗由皮肤管理。嵌入平台组件时将其放在自有表单容器之外。`Common.css` 维护站点字体与页脚。业务组件负责布局、按钮语义色及有意设置的字段配色，例如装备 Editor 的浅色输入区和只读字段。

回归时在仓根运行 `node tests/native_controls.browser.cjs chrome firefox webkit`，需有可用的 Playwright 运行环境和对应浏览器。用灰机皮肤样本检查控件状态、平台隔离与 390 / 1440 像素视口，再通过[配装工作台](damage-simulator/前端接入.md#共用配装工作台)的浏览器专项检查两种计算器的 Reader 加载、预设计算和同页隔离。

## Reader 离线交互与图标对齐

从仓根用 `python -m tools.frontend_review --output dist/<预览目录>/pages` 生成本地页面。使用 Playwright 和 Chrome 运行以下检查，灰机模拟器候选按[部署说明](deployment.md)组装。

- `node tests/reader-interactions.browser.cjs dist/<预览目录>` 检查权限、键盘顺序、显示标题、目录、具名锚点和导航高亮。
- 在预览目录启动仅限回环地址的静态服务，运行 `node tests/frontend-review-reader.browser.cjs http://127.0.0.1:8767/ dist/<新报告目录>` 检查外观收藏品、锚点和获取资料切换。该检查还覆盖新旧正文标题结构、天赋图标源尺寸、三栏字号、320px 窄屏换行和原型表格解析期间的脚本重复加载。
- `node tests/page-layout.browser.cjs dist/<预览目录>/pages dist/<灰机模拟器包> [dist/<截图目录>]` 检查 1920、1440、970、390 像素视口下正文和两款配装模拟器的首块顶距、角点中线、分割线端点及横向滚动边界，覆盖带目录占位与章节外壳的技能页。
- `node tests/icon-alignment.browser.cjs dist/<预览目录>/pages dist/<灰机模拟器包> dist/<报告名>.json` 检查 1280、970、375 像素视口的可见图片、分节标题和属性标签。同行图标与文字的垂直中心差不得超过 2px，水平间隙不得小于 3px。双语名称按整个名称块测量，独立插图、水印与上下布局另计。报告按页面、视口和交互状态记录，同一图片可能多次出现。

## 从夯到拉

[娱乐/从夯到拉](../wiki/pages/site/从夯到拉.wiki) 引入 [局部样式](../wiki/pages/site/TD2排名样式.wiki) 和公共边框。Reader 检测到 `#td2-tier` 时才加载 `Gadget:TD2TierList.js`。脚本由 [tools.tier_list](../tools/tier_list.py) 组装，包含 [布局与交互](../ui/tier-list/)、共享拼音搜索和卡片数据。每个类别按稳定 ID 独立保存在浏览器中。

- 装备与武器跟随各自 Navbox 的分组、次序和图标。武器裁切沿用装备记录中的 `art_fit`。仅在 [简称表](../ui/tier-list/short-names.json) 维护简称，缺省显示原名，搜索同时匹配两者。
- 势力与兵种读取 [敌人导航数据](../data/enemies/navigation.json) 和已登记图集。图鉴更新时，先核对 Registry 中的两张图集与审核产物一致，再运行 `python -B -m tools.enemy_reader.navigation <图鉴产物目录> --write`。省略 `--write` 可核验原生图标、图集和导航数据。日常组装直接读取正式源。
- 未选中卡片时点击档名可改名，回车或失焦确认，Esc 取消。清空后按回车恢复该档默认名称，清空后直接失焦保留原名。预览和复制图片使用当前档名，刷新页面恢复全部默认档名。选中卡片时点击档名仍会放置或移动卡片。
- 分类、五个档位和待排区从上到下排列。排名栏提供撤销、重置、预览和复制图片。导出时 Canvas 单独绘制标志、标题、分类及当前档名。
- 运行 `python -B -m tools.tier_list --write` 将[页面样式](../ui/tier-list/style.css)和公共加载组件组装为 `Html:TD2排名样式`。切换分类不加载计算器脚本。
- 对 [离线构建](deployment.md#内容与前端) 生成的完整目录运行 `node tests/tier-list.browser.cjs dist/<验证目录>`。该检查使用 Playwright 和 Chrome，在本地读取内容包与前端包，模拟剪贴板接收和拒绝写入两种情况。线上 PNG 导出需要图片重定向后的地址允许匿名跨域读取。

## 品阶靶场

[娱乐/品阶靶场](../wiki/pages/site/品阶靶场.wiki) 引用 [局部样式](../wiki/pages/site/TD2品阶靶场样式.wiki)。Reader 仅在页面含 `#td2-tier-range` 时加载 `Gadget:TD2TierRange.js`。[构建模块](../tools/tier_range.py) 按固定外观键核对图鉴的单位 ID、品阶和[兵种图标](../data/enemies/navigation.json)，排除无阶名和同图异阶的配置，将题库直接写入脚本。完整工程还会通过该模块的 `check_native` 对照「制胜」和「裹尸布」的原生权重，逐一复核兵种品阶。

[靶场](../ui/tier-range/) 在加载时将登记的正面图去底，与兵种图标一起上传到一张 WebGL 2 纹理。灰机图片重定向的目标需要允许匿名跨域读取。天赋按钮和结算页使用[奇特装备](../data/exotic-gear/talents.json)与[武器](../data/brand-sets/talents.json)登记的天赋图标。独立预览和 Wiki 页面共用 Reader 的控件与分隔线样式。

桌面端点击靶场锁定鼠标，Esc 暂停。主指针为粗指针或浏览器不支持 Pointer Lock 时直接点击目标。锁鼠请求失败时保持暂停，稍后再点继续。「重开」退出锁定并回到准备状态，倒计时保持在 01:00。结算页的「再来一局」直接开始。

每局 60 秒，制胜按 3 阶 → 2 阶 → 1 阶，裹尸布按 1 阶 → 2 阶 → 3 阶，同阶不限先后。正确加 10 分，错阶扣 5 分并按兵种计入错题，空枪扣 1 分。准确率为正确次数除以总射击次数。浏览器保存灵敏度，并按天赋和图标是否隐藏分别保存最高分。暂停时切换天赋或图标会重置本局。

- 修改 [样式源](../ui/tier-range/style.css) 后运行 `python -B -m tools.tier_range --write`。省略 `--write` 可检查样式与原生品阶。
- 在完整工程中运行 `python -B -m tools.tier_range serve`，按终端输出访问本机地址。用 `build` 可只生成独立预览、题库 JSON 和所需图片。

## 公共页面操作

默认加载的 `Gadget:TD2Reader.js` / `TD2Reader.css` 在主命名空间阅读页面的 `#firstHeading` 挂载唯一 `#td2-page-actions`，包括无装备容器的人工词条。特殊页面、讨论、模板、编辑操作不挂载。历史和差异视图只提供当前词条的复制链接。

两张娱乐页保留标准标题，标题下只显示 Reader 自动生成的页面操作。「从夯到拉」的分享链接不包含个人排名。「品阶靶场」的灵敏度、静音和重开位于计分栏右侧。Reader 按正文起点更新 `--td2-calculator-top`，用于计算桌面可用高度。

两页的[样式生成器](../tools/brand_sets/page_tools.py)复用计算器的 `loader.js` 原生圆环和 `loader.css`。加载超过 200 毫秒才显示动画。排名页在交互就绪后显示，靶场等待图集与天赋图标就绪、场景和立牌首帧绘制完成后显示。加载失败可原地重试。

背景由 `ui/brand-sets/brand-sets.css` 统一管理，以灰机页面的 `body.ns-0.action-view` 覆盖所有主命名空间阅读页，沿用装备页的背景图、灰度处理和渐隐效果；`body`、`#wiki-outer-body`、`#wiki-body` 设为透明，避免皮肤的灰色正文底板遮住背景。装备 Reader 与表单编辑器仍匹配同一组规则，本地 Reader 预览也可复用，无需修改各词条。

游客和普通用户可以复制链接和使用页面自带的操作。管理员入口要求当前有效组包含 `sysop`，并通过 `action=query&meta=userinfo&uiprop=groups|rights&prop=info&intestactions=edit` 核实账号、页面 ID、完整标题、`edit` 权限和该页 `actions.edit`。权限未知或请求失败时不展示编辑操作。复用皮肤的源码编辑链接，无此链接的皮肤由同一框架生成。

“编辑表单”仅接纳现有 `site-entry.js` 核实顶层模板、页面合同和权限后生成的入口，不按名称、装备容器或单纯模板转入推断。`mediawiki-adapter.js` 仍在保存前重新核实管理员身份、实际编辑权、账号及最新修订；公共按钮不改变保存合同。

“复制链接”优先复制灰机分享菜单所称的“pid 链接”，格式为 `/p/页面ID`。通过官方 `mw.huijiApi` / `$cockpitUtil.getPageUrlById(pageId, 'td2')` 生成；工具未加载时使用已核实的官方路由，同站 `index.php?curid=ID` 也可归一到该路由。仅接受正安全整数 ID、同源且同 ID 的结果，异常时使用 canonical 完整页面链接并移除锚点。`/p/ID` 打开同一页面身份，不要求地址栏跳回 `/wiki/标题`。复制在点击事件内启动，保留移动端用户激活；使用 HTTPS 页面提供的 Clipboard API，按钮反馈“成功复制／复制失败”；权限拒绝或接口不可用时不会误报成功。

### 服务端编辑限制

按钮和 JS 保存检查不能阻止用户直接访问 `action=edit` 或调用编辑 API。灰机普通注册组没有 `edit`，但 `verified` 认证用户有；页面未保护时，仅发布 Reader 不能实现“只有管理员能写”。上线此策略前必须同步配置服务端限制，且保留灰机平台管理人员的既有管理权限。

主命名空间整体限制应由机长联系灰机平台管理员，为 TD2 站点合并以下 MediaWiki 配置（保留已有命名空间限制）：

```php
$wgNamespaceProtection[NS_MAIN] = array_values(array_unique(array_merge(
    $wgNamespaceProtection[NS_MAIN] ?? [], ['editprotected']
)));
```

`editprotected` 在 TD2 由管理员、机长及相应平台管理组持有，认证用户和高级用户不持有；不要仅移除 `user` 的 `edit`，权限组会叠加。该配置由灰机托管服务端维护，不能写进 Common.js、模板或零件；官方机长室功能文档未提供可自行修改这项设置的开关。平台尚未配置时，可通过页面左栏“保护”，将编辑等级设为“管理员”、期限设为永久；页面保护只覆盖已处理的页面，后续新页面仍需保护，故不是全站长期策略。

配置后以管理员、非管理员认证用户、游客分别检查正文、源码编辑入口、表单入口和 `intestactions=edit`；在获准的测试页确认直接编辑 API 也拒绝非管理员写入。仅前端模拟测试或按钮隐藏不能作为服务端验收。本地改动不自动应用上述线上配置。

官方依据：[编辑页面](https://www.huijiwiki.com/wiki/帮助:编辑页面)、[用户权限](https://www.huijiwiki.com/wiki/帮助:用户权限)、[cockpit 组件](https://www.huijiwiki.com/wiki/帮助:使用cockpit组件)、[保护页面](https://www.huijiwiki.com/wiki/帮助:保护页面)、[可配置的站点功能](https://www.huijiwiki.com/wiki/帮助:可配置的站点功能)、[MediaWiki 命名空间保护](https://www.mediawiki.org/wiki/Manual:$wgNamespaceProtection)。
