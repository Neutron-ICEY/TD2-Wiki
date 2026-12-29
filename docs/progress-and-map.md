# 进度、收藏品、功勋与地图

[首页](homepage.md)的「进度」进入任务概览。正文顶部通往六类收藏品与功勋。地图可从首页、游戏资料、任务、收藏品和有坐标的活动进入。标题由[登记表](../publishing/registry.json)解析，定位以原生 UID 为主。

## 维护入口

| 内容 | 正式输入和消费关系 |
| --- | --- |
| 进度与功勋 | [进度目录](../data/progress/common.json)、[任务](../data/progress/tracks.json)和[功勋](../data/progress/commendations.json)。任务保留轨道、顺序与原生 UID。功勋保留条件、分值、阶段及历史状态。 |
| 收藏品 | [分类与条目](../data/progress/collections.json)、[收录](../data/progress/admission.json)、[原生关联证据](../data/progress/provenance.json)和[获取方式](../data/progress/sources.json)使用同一套 UID。缺少获取方式时仍可收录。 |
| 媒体 | [英文录音与字幕](../data/progress/recordings.json)、[寻获视频与字幕](../data/progress/videos.json)以资产 ID 指向实际文件。播放、定位和完整文字使用同一份时间线。录音当前句与视频叠字默认同时显示中英文，宽屏下全文左列显示中文、右列显示英文，窄屏下上下排列。 |
| 地图 | [区域与投影](../data/map/atlas.json)、[图层](../data/map/layers.json)、[地点](../data/map/locations.json)和[点位依据](../data/map/evidence.json)。收藏品的地图坐标来自获取方式。区域、图层与物理地点各用独立标识。 |
| 页面 | [进度](../wiki/modules/TD2进度.lua)和[地图](../wiki/modules/TD2地图.lua)各有人工维护的模板、Lua、外置 CSS 与按需脚本。[Reader 组件](td2-reader-component-architecture.md#进度与地图)提供公共外壳、分类栏和播放器。 |

[快照索引](../data/progress/index.json)记录已审核文件的 SHA-256 和资源来源 ID。`tools.progress` 读取这些输入和当前登记表，生成进度页面、栏目与分组录音数据。`tools.progress.map` 负责地图页及区域、图层、地点三个模块，同一次命令统一校验和写入。生成不需要安装游戏，也不读临时扫描缓存。

## 游戏更新

猎捕通讯随赛季数据一次收录。按侦察奖励中的通讯 UID 核对[收藏品收录表](../data/progress/admission.json)与[赛季专题](seasons-and-events.md#通讯与字幕)，提前展示各周条目及已有录音和字幕。侦察任务的开放状态随排期切换，无需逐周调整收录表。先生成并检查赛季专题，再生成进度，核对获取方式中的录音锚点。

1. 按[资源更新](game-resources.md)核对现行版本。核对[原生会话清单](../data/progress/exports.json)列出的地图桶、地图模型、场景、英语语音、视频和字幕参照。优先复用已通过检查、游戏版本与容器摘要相符的导出。缺失时按各自依赖增量补导。输出文件名与路径保留原生身份。
2. 运行下方复核。`$py` 为项目解释器，`$exports` 指向已检查的导出会话父目录，`$review` 指向新的隔离输出目录。复核使用 Pillow、NumPy、工程拼音索引，以及能解码原生语音的 FFmpeg 和 ffprobe。可用 `--config` 指向待审版本的会话清单。

```powershell
& $py -B -m tools.progress review --exports $exports --output $review
```

3. 阅读 `differences.json`。完成比较且无差异时退出码为 0。有差异时返回非零并写出前后记录。执行异常时先检查日志是否完成全部步骤。新增项为 `pending`，变动项为 `review`，原生缺项为 `retain-history`。按身份、所在分组、顺序、图片和双向引用分别复核。历史赛季、绝版收藏品、历史猎捕和曾开放的功勋保留原始身份和来源。保留已确认的旧版证据与媒体，不用新导出整体替换正式数据。
4. 以 `data/` 下的复核结果为依据逐字段合并，检查 `review.json`、`evidence.json`、`missing-audio.json`、`video-subtitles.json` 和 `asset-proposals.json`。猎捕通讯按上述赛季规则加入 `admission.included`，其他新条目须先确认实际实装、归类和本地化。未归类和未实装占位按 UID 进入 `withheld`。同组卡牌沿收藏品、物品、套牌标签、掉落表、NPC 和场景序列核对。ECHO 逐条核对触发脚本、奖励和放置证据。继承只填缺少的字段，显式空值与 `NULLREFERENCE` 阻止继承。字段声明自身的 UID 不作引用目标。循环与找不到父模板均应中止。
5. 任务与入口按目标 UID 关联。地图的横坐标为 `x - west`，纵坐标为 `north - z`。共用地点的任务保留主入口，并从任务轨道派生其余回链。猎捕只链到已登记的固定赛季，录音锚点还需在对应专题数据中出现。检查无法闭合的来源，获取条件、当前可得性和掉率分别核实。集齐奖励逐层检查原生奖励组与下述实测记录。
6. 审定后按[图片命名](IMAGE-NAMING-STANDARD.md#进度与地图)和[发布契约](publishing-contract.md)核对文件名、路径、标题、摘要、变更原因及全部依赖。同步正式来源 ID，按实际 UTF-8 文件字节更新索引中改动文件的摘要，可用 `(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()` 核对。新页面和模块先登记所有者。人工模板、Lua 与生成目标分开。投影会在写入前校验整批输入、引用、路径和所有权。地址或资产登记变化时先更新目录，再运行生成和检查。

```powershell
node tools/equipment/catalog.cjs generate
& $py -B -m tools.progress generate
& $py -B -m tools.progress check
& $py -B -m unittest discover -s tests -p 'test_progress_topic.py'
```

## 小节标题与集齐奖励

Y6S3 猎捕通信按小节 UID `F46FC1EF6784E4C000036DFD97830FE3` 对应[赛季目录](../data/seasons/catalog.json)和[官繁译名](../data/events/presentation.json)中的「沉重真相」。原生审查仅替换这个 UID 的原始题名。生成时核对全名和分类栏短名，并以同一全名生成小节页、地址和录音模块名。原生 UID、文件名与录音锚点保持稳定。

[集齐实测](../data/progress/completion.json)记录 40 级、关闭全部政令，在一般、困难、挑战、英雄、传奇五档的相同结果。集齐一个引用通用奖励组的小节，基础奖励为 **8,300 E点数和 37,400 经验值**。一条政令带来 25% 加成，37,400 × 1.25 = 46,750。原生经验参数曲线代入 40 得到 21,800，这个中间值不能代替实机结算。E点数曲线 `5L² + 5L + 100` 在 40 级得到 8,300，与实测一致。

审查直接和间接引用 `rwg_collectible_subsetcompletion.mreward` 的小节，保留另发的挂饰或数据库条目。未引用通用奖励组的小节省略整行。原生审查复算 E点数，核对通用奖励组和经验引用文件的摘要。文件或点数有变化时，审查结果留空经验值并报告差异。复测后同步实测文件、[展示数据](../data/progress/common.json)和快照索引。玩家页面只写两项数值与实际附加奖励。

## 录音与视频

通用语音索引未列出片段时，可在会话清单用 `audio_` 前缀登记已核验的英语专项导出。按 OASIS 数字 ID 精确匹配，重叠文件必须同名同内容，不能按相近周号补录。录音从原生通信记录、语音事件和 WEM 构建，保留英文声轨和官方中文、英文的分句与时刻。核对 `native_sha256` 和 `content_sha256`，同一 UID、语言、序列且文件摘要相符时复用现有 OGG。原声改变时重新审听并比较字幕和波形，不以旧成片代替新证据。只登记有正式依赖的文件。没有署名时不补说话人。没有可还原音轨时保留正文，纯文字记录不制作音频。

视频复核先比对 `myBinkFile` 与原生字幕包。参照其他剪辑前须核对原件摘要、帧数、帧率、声音和逐句时间并记录核准的配对。仅同名或时长接近不足以复用字幕。下列独立转换使用已校验的本机 64 位解码库、视频会话的 `raw_files` 和两个尚不存在的输出目录。`--uid` 可重复使用。新收录或换源时用 `--manifest`（第一条）和 `--clips`（第二条）指向审核中的视频清单。

```powershell
& $py -B -m tools.progress.bink $library $raw $masters
& $py -B -m tools.progress.video "$masters/manifest.json" $masters $encoded --library $library --raw $raw
```

保留原件。转码时从原生英语声道混合立体声。两遍 VP9 加 Opus 输出 WebM，前置索引，逐文件核对 9.5 MiB 预算。静电和闪变画面容易被帧间滤波抹平。逐帧对照确认有改善后，可在该片记录上设置 `vp9_qmax`（1 至 63），关闭替代参考帧并限制最大量化值。仍须检查普通帧和最差片段，以及编码是否落在容量上限内。第二步需要 FFmpeg 的 libvpx-vp9、libopus 和 libvmaf。审阅 `results.json` 和 `audit/` 中的逐帧评分、同帧画面，再在实际浏览器中播放、跳转，核对双语叠字、字幕显隐与关闭后的资源释放。上传格式与限额按[部署说明](deployment.md)复核。

## 地图和活动

深链示例为 `#region=dc&layer=main,comms&id=UID&past=1`。`region` 为区域 ID，`layer` 可为图层或分组列表，`id` 为点位 UID，`past=1` 显示已结束的活动。省略不需要的字段。点位链接自动聚焦，缩放和拖动只留在本次视图。核对返回、前进和复制链接后恢复的区域、图层、点位和历史开关。

图层大类默认逐点显示。只有在大类上显式设置 `cluster: true` 才合并邻近点位，目前仅收藏品启用。活动收录经原生脚本确认的玩法目标和悬赏区域，不收录聚落内的活动兑换商店、贮藏箱或社区捐赠箱。复核时同步检查地点与点位依据，按 UID 一一对应。

仅限时图层设置活动 `page`，从[活动日程](../wiki/modules/TD2活动日程.lua)按页面 ID 读取起止时间，跳过同页的规则或计划锚点。活动详情反查图层生成入口。结束后默认收起，可用历史开关或深链查看。历史收藏品和猎捕不使用限时图层。无脚本和打印模式保留地点清单、日期、底图链接以及已有的资料回链。

## 本地验收

用新的输出目录。Lua 预览需 Lupa 的 Lua 5.1，浏览器检查需项目 Node 环境与 Google Chrome。`--portable` 仅为本地文件提供按需录音小节，HTTP 预览仍走原请求。省略 `--as-of` 时跟随实际时钟。先核对预览目录与端口，端口占用时改用空闲端口。

```powershell
$dir = 'dist/progress-review'
$reports = 'dist/progress-reports'
New-Item -ItemType Directory -Path $reports -ErrorAction Stop
& $py -B -m tools.homepage_preview $dir --portable --as-of 2026-12-25T09:00:00Z
& $py -B -m tools.progress.preview $dir --port 8767 --check progress map topic-skin topic-integration
node tests/topic-portable.browser.cjs $dir "$reports/media.json"
& $py -B -m tools.progress.measure $dir "$reports/size.json" --as-of 2026-12-25T09:00:00Z
```

浏览器检查使用回环地址，完成后关闭服务。手动预览可直接打开 `index.html`。若需 HTTP 拖动和分段请求，省略 `--check`，检查完按 Ctrl+C 退出。同步执行[赛季与活动回归](seasons-and-events.md#预览与浏览器回归)、[首页导航](homepage.md)和[部署验证](deployment.md#验证范围)。

体积报告分列源码、展开 WikiText、页内样式和完整 HTML 的 UTF-8 字节数。保守展开估算仍为模板返回量、Lua 返回量与两份内联 Html 样式之和。Reader 站级样式通过独立请求加载，按文件单列体积。测量时核对预览文件与源码字节一致，每页仅引用一次。另在禁用脚本与打印模式下检查分类栏、标题和静态清单。Lua 内存按指令间隔采样，大页和地图再用较小的分配上限重跑。按 2 MiB 展开量、50 MiB Lua 内存和 7 秒计算时间的 70% 设本地预警，达到阈值时单独审查。实际解析器计费、缓存、上传与转码结果取决于目标站点。
