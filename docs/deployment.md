# 本地构建与发布

Wiki 页面、模板、Lua、图片以 `publishing/registry.json` 登记；前端资源与 Gadget 登记以 `publishing/reader-editor-production.json` 为准。所有工具采用 MANUAL 模式，构建和 prepare 只生成本地审核资料。灰机 Wiki 线上写入由具有站点权限的维护者在浏览器中完成。

## 内容与前端

更新[装备与武器查询](td2-reader-component-architecture.md#装备与武器查询)时，先核对图标、局部样式与 `Gadget:TD2WeaponPlots.js`，再准备 `Gadget:TD2EquipmentQuery.js`、`Gadget:TD2EquipmentRecipes.js` 和公共 Reader。确认查询页可打开、装备与武器可往返、材料可反查后，再切换入口。变更武器所在页面时先确认新宿主页锚点，再改旧标题的重定向。

[进度与地图](progress-and-map.md)使用按需加载的 `Gadget:TD2Progress.js`、`Gadget:TD2Map.js` 与共用的 `Gadget:TD2Comms.js`。先核对[Reader 默认纯样式模块](publishing-contract.md#reader--editor)的全部 CSS 和定义依赖，确认禁用脚本后仍有完整样式，再切换引用它们的模板。另核对站内地址、英文媒体和图像清单，再检查模块与页面。上传前在[目标站点配置](https://td2.huijiwiki.com/api.php?action=query&meta=siteinfo&siprop=fileextensions%7Cgeneral&format=json)复核格式与大小。寻获视频使用 WebM，单文件控制在 9.5 MiB 以内。原生 Bink 和本地 MP4 母版不列入发布清单。

灰机 Wiki（huijiwiki）的上传表单未开放 SVG。发布清单应排除 SVG 文件。威胁度的距离图与视野图由 Reader 在页面内绘制，静态 SVG 仅作本地研究资料保留。

先按 [装备维护](equipment-maintenance.md) 回收本批线上修改、导入并生成资料。上游完成字段、关系及代表页面验证，发布工具负责路径、目标、所有权和产物一致性。

命中分发登记的现行文件及其消费者列入 `distribution_holds`。原生图档按 Registry 正常进入审核包。[分发登记](publishing-contract.md#分发登记)

从仓库根目录运行，`$py` 按 [README](../README.md) 或 [AGENTS](../AGENTS.md#python-与验证) 指向项目 Python 3.12+ 解释器：

```powershell
& $py -B -m tools.publish build --output dist/content-review

node ui/editor/production/build.cjs dist/frontend-review
& $py -B -m tools.brand_sets.production --output dist/frontend-review
& $py -B -m tools.publish prepare --bundle dist/content-review --frontend dist/frontend-review
```

每次使用新输出目录。Reader / Editor 组装检查当前完整输入清单、工具链及产物。`--resources-only` 可仅组装前端资源与 Gadget 登记。

在同一批次交付的包须一起预检。单独审核内容包可省略 `--frontend`。同时交付模拟器时，在上述 `prepare` 或完整 `tools.verify` 命令中追加 `--simulator dist/模拟器审核包目录`。只传本批实际使用的包。预检重读正文并核验摘要，按命名空间和规范化标题查重。同一目标的字节必须一致，冲突时从同一份维护源重建相关包。通过预检仍须按实际回读绑定 Entry 并按站点权限审核。

站点页脚的授权与致谢、协作与反馈两栏由 [Footer.wiki](../wiki/pages/system/Footer.wiki) 维护，对应灰机的 `MediaWiki:Footer` 原生插槽，位于通用页脚之前。页脚样式由 [Common.css](../wiki/pages/site/Common.css) 中的 `.td2-site-footer` 规则维护，GitHub 图标复用皮肤的 Font Awesome。批准发布后，先交付公共样式，再更新站点页脚消息。

按 `publish-report.md` 的“资产依赖顺序”核对本批文件与消费者。每个消费者的完整前置资产 ID 在 `manifest.json` 的 `asset_relationships` 中。Reader / Editor 完整组装的 `resource-plan.json` 也列出对应 File 标题。导航新增链接时，先就绪目标页面及具名装备等章节锚点，再更新导航模板。

切换入口前，按[发布契约](publishing-contract.md#reader--editor)逐页核对新发布或复用的 Gadget 脚本与数据页。先根据页面信息和站点用户组权限确认实际可编辑范围。灰机 Gadget 命名空间的 `gadgets-edit` 已排除普通用户且满足交付要求时沿用默认限制。再核实实际加载通道、响应类型及内容，区分 ResourceLoader 登记与直接请求 JavaScript 的 `action=raw`。若权限不足、通道拒载或状态未知，保留现有入口和回退资源，查清原因后再切换。追加或解除页面保护均按授权单独处理。

Runtime 和 Entry 分别位于 `Gadget:TD2EditorRuntime.js`、`Gadget:TD2EditorEntry.js`。Entry 初始为 UNBOUND。获得发布授权、保存 Runtime 并确认实际编辑限制和脚本可加载后，通过 `ui/editor/production/build.cjs --bind-entry <resources-directory> <runtime-receipt.json> <new-bound-directory>` 绑定实际回读的修订。运行时只加载被绑定的版本。构建方法见 [Editor 构建](../ui/editor/production/README.md)。

## 保存与基准

发布前通过浏览器读取目标最新修订、存在性与完整内容。将线上改动与最近确认版本、本地内容比较；互不冲突的局部修改可回收，同一字段冲突先解决。即使本地显示 unchanged，也不能推断线上未变。

`publishing/baseline.json` 记录真实确认的线上文本 hash、revision，以及文件的上传版本。它用于发布比较；`data/equipment/native-baseline.json` 用于原生语义比较，两者不能互相替代。首次纳管线上对象时记录实际状态，不把本地预期内容登记成已发布。

保存后按实际成功对象更新发布基准和回执，文件上传结果可通过站点返回的文件版本核对。

同名原生图档替换按 `UPLOAD` 的 `update` 候选处理。核对现行文件修订和站内前置关系，获批后在原 File 地址上传新版本，保留描述页和文件历史。文件现行版本已与候选一致时只核实回执。

构建报告里的 create / update / unchanged 是本地意图。没有新远端观察时会报告未核实；删除仅列候选，不执行。完整字段见 [发布契约](publishing-contract.md)。

## 地址迁移

原生移动保留历史。正文默认保留旧标题重定向。主命名空间页面的迁移项显式登记 `suppress_page_redirect: true` 时，核对所有入口已指向新标题，并在移动时取消“保留重定向”。图片移动一律取消“保留重定向”。逐项按发布包 `address_moves.move_options` 操作。已有图片不能通过复制上传改名，旧 File 地址不作为运行时别名或回退。

共享「TD2页面地址」的页面分批移动时，先保留线上旧版模板和旧入口。逐页移动并验证原地址直接重定向到目标，不连带移动另行登记的子页。核实新版模板中所有变更的目标均可读后，再一次切换模板、引用新标题的脚本入口和导航。若中途暂停，已移动的页面由重定向承接旧链接，其余旧标题仍直接提供正文。旧模板缓存及旧版模拟器的指南链接仍依赖这些重定向。

先对完整内容和前端候选检查旧图片地址引用，并在移动前核对两端最新修订、权限、保护、共享文件解析、引用及移动选项，能力或状态未确认即停止。保留原始地址、文件历史、实际远端文本及逐项回执。将共享消费者关联的文件安排在同一维护窗口，移动并核实文件后立即切换相应消费者，全部图片依赖就绪后切换全局 Helper / Reader / Editor。无 File 重定向时短暂引用失效无法完全消除；版本漂移、占用、身份或历史核验失败即停止扩大批次。回退 File 时先重新核实原地址空闲（不假设旧地址仍可访问），再按成功回执逆向无重定向移动（`noredirect: true`）并恢复消费者备份；正文回退前按回执核实原地址。保留过重定向的页面须核对其历史与实际目标，取消过重定向的页面须确认原地址仍空闲，再逆向移动。不能凭计划更新 baseline，不能自动删除新旧地址解决失败。

## 验证范围

复用已有结果的条件见 [AGENTS 的验证规则](../AGENTS.md#python-与验证)。按本次改动选择检查。公开协作副本使用 `tools.verify --public` 运行源码验证，完整维护工程沿用下列范围。

- 维护说明或命令帮助只改措辞时，核对涉及的链接、参数和实际入口。单页或素材改动检查对应页面与引用。共享 Reader / Editor 改动检查受影响的代表页面及交互。
- 修改发布工具或契约，涉及清单字段、包内报告的生成、资产依赖排序、地址冲突判定或回执校验时，运行对应专项测试，并用当前候选在新目录执行一次离线 `build` 和 `prepare`。
- 生成器、Reader / Editor 或发布工具共用的接口发生跨模块变化，或排查后仍难以限定受影响的离线路径时，运行完整 `tools.verify`。它已包含离线 `build` 和 `prepare`。

完整验证会在当次输出目录生成 `assets-manifest.json`，用它检验配装导入和兼容转换。公开协作副本缺少这组样本和原始图片，使用 `--public` 对分发范围做验证。每个测试套件都必须有可读的非空统计且全部通过。零用例、跳过、TODO、取消、统计缺失或矛盾均视为验证未完成。单独运行 Python 打包时，装备导航会把当前解释器路径传给 Node 子进程。

## 线上即时验收

发布后统一使用已登录会话的 `?debug=1` 页面核对保存的修订、实际加载的资源和页面交互。权限负例由本地自动化测试覆盖。报告性能观测时请注明登录状态与缓存条件。

## 敌人图鉴

默认 `python -m tools.verify` 运行图鉴核心单测和正式分片检查，无需保留历史渲染目录。验收已有产物时，运行 `python -m tools.verify --enemy-atlas-work dist/enemy-reader-<批次>`。参数指向包含 `native.json` 和渲染输入的工作目录，成品子目录默认为 `d-review-01`，可用环境变量 `TD2_ATLAS_PRODUCT` 指定其他名称。

完整工程显式指定工作目录会追加 `tests/enemy_reader_product_checks.py` 的投影与成品验收。缺少所需原生输入、渲染文件或成品时，验证失败，详情见结果目录中的 `enemy-atlas-product.log`。可与 `--preflight` 同用，不能与 `--public` 同用。

核对外观映射和三张固定图表时，指定含 `hd/manifest.json` 和配套渲染图的工作目录，运行 `python -m tools.enemy_reader.artwork check --work dist/enemy-reader-<批次>`。正式投影由 `python -m tools.enemy_reader.production <已复核产品目录>` 比对，经审核更新时加 `--write`。图片身份变更先核对命名和共用依据，再用 `python -m tools.enemy_reader.artwork register --work dist/enemy-reader-<批次>` 登记，执行 `node tools/equipment/catalog.cjs generate` 更新资产与地址模板。

用 `python -m tools.enemy_reader.production --check` 核对分片，再按前端资源计划与内容包分别核对目标。依次确认图片、数据、脚本和样式、Lua 与模板、Reader 入口、正文。验收静态封面、深链接、筛选和部件交互后再开放导航。回退时先撤入口，按修订恢复受影响页面，不覆盖或移除已被引用的不可变资源。

## 配装伤害模拟器

在 `tools/damage_simulator/huiji` 执行 `npm ci` 安装锁定的构建依赖。回到仓根，运行 `python -m tools.damage_simulator.huiji --output dist/<新目录>`，生成带 SHA-256 的 `manifest.json`、页面正文和待上传文件。在该目录已存在时，构建停止。新增图片先按[图片命名](IMAGE-NAMING-STANDARD.md)登记独立文件，再构建正式候选。玩家指南随常规 Reader 批次发布。计算器候选同时包含公共模板、配装伤害模拟器与配装仇恨模拟器页面及其依赖。打包前校验基础、战斗、原型与[威胁度投影](damage-simulator/配装仇恨模拟器.md#数据维护)的版本绑定。

正文通过 `模板:TD2计算器` 提供加载文字。现有默认 Gadget 随正文 hook 检查挂载节点，按需加载公共外壳、公共样式和已登记工具的资源。两个工具复用 Reader、配装工作台样式和相同数据页的内容地址，各自加载专用 Runtime、样式和独立的同源经典 Worker。伤害模拟器初始化读取六份输入，配装仇恨模拟器额外读取 `threat.json`。首次装备搜索另取一份构建生成的名称与拼音索引。各数据页按内容哈希命名，读取压缩页时校验解压后的字节。图片与 Reader 共用登记的独立 File，构建时校验路径、文件名和摘要。单个页面源码必须小于 2 MiB，单个文件最大 10 MiB。静态发布和同步都排除待核实的第三方选项字典。[模板与接入约定](damage-simulator/前端接入.md#公共计算器)

发布前先回读目标修订，核对 File、Reader 和现有工具的数据依赖。先准备新增的哈希资源、公共模板和本批涉及的 Reader 改动，再切换稳定 Gadget 入口，最后更新本批工具页正文。入口兼容上版缓存中的空挂载节点，正式页面外层仍可供旧缓存入口使用。已发布的同名不可变资源须与清单相符。在工具页的 `?debug=1` 入口检查首次计算、版本提示、图表、桌面和手机布局。伤害页检查「使用指南」链接，仇恨模拟器检查沙盘、两种生命模式、原生输入与实验性合成模型。在没有计算器挂载节点的阅读页同样带上 `?debug=1`，核对请求清单，确认计算器专用资源保持按需加载。

回退时按本批回执和切换前快照恢复工具页正文及稳定 Gadget 入口，如改动过 Reader 或 Gadget 定义，逐项核对后恢复。保留两侧已被缓存引用的哈希资源。只有实际保存及回读后才更新发布基线与回执。

专用候选清单的 `baseline_matches` 表示候选是否匹配已确认的发布基准。正文沿用内容包和前端计划的[比较规则](publishing-contract.md#输出契约)。原始字节相同，或本地正文末尾只有一个 LF 且去掉它后与灰机存储正文一致，均视为匹配。File 资产、包内摘要和远端漂移仍按精确字节核对。

本地验收可运行 `node tools/damage_simulator/huiji/preview.cjs dist/<候选目录> 8767`。该服务只绑定回环地址，启动时按清单核实候选及登记图片，按标题供应已校验的字节。`/tool` 运行正式包，`/multi` 嵌入两份实例，`/loaders` 可单独查看和暂停三种动效，`/ordinary` 用于检查无挂载页。浏览器专项为同目录下的 `browser-check.cjs`，首个参数为候选目录。可追加最近正式版的本地候选目录，逐次比较两套预设 60 秒实战和 1.5 秒爆发的完整 Worker 请求及返回值摘要。服务模拟 ResourceLoader 接口与当前模板的单参数展开。

[灰机 Gadget 帮助](https://huijiwiki.com/wiki/帮助:Gadget) · [GTNH 站内按需入口](https://gtnh.huijiwiki.com/wiki/MediaWiki:Common.js)
