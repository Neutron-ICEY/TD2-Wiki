# 发布数据契约（v1）

所有 JSON 使用 UTF-8。Wiki 文本用 UTF-8 无 BOM、LF 换行，hash 为原始文件字节 SHA-256。`schema_version` 固定为 1。运行时校验在 `tools/publish/bundle.py`；此文档是字段说明。错误时 CLI 返回非零码，不输出 JSON 片段或凭据。

### 正文字节与跨包检查

容量按交付给 Wiki 的最终 UTF-8 字节计算，保留末尾 LF 和 JSON 实际空白。内容包、前端计划、模拟器和绑定后的 Entry 共用 [正文容量配置](../tools/publish/wiki-text-limits.json)。达到 85%、90%、95% 时报告达到的最高档，达到 2,097,152 B 即阻止输出。File 上传大小、模板展开限制及站点存储时的换行处理各自独立。

同批预检使用 Registry 命名空间别名及 Gadget / 零件、Gadget definition / 零件定义。标题名称按 NFC、空格与下划线、全名大小写折叠保守归一，站点实际规范标题仍需上线前确认。同名正文和文件须具有相同 SHA-256。模拟器清单内无上传正文的已确认 File 依赖不计作第二份上传，但若本批另有同名文件，仍须核对摘要。预检不扫描其他历史目录。

Editor 初次构建按含占位符的 Entry 计量，资源清单记录构建时容量配置的 SHA-256。绑定时须先核对该配置，再按实际修订号替换后的字节复验。阈值变化时重新构建候选。

## Registry

`publishing/registry.json` 中 `target` 是稳定的部署目标标识，不是凭据。`mode` 当前只能为 `MANUAL`。`namespace_prefixes` 是本地映射配置，初始值只是常用命名空间约定，发布前必须与目标 Wiki 确认。未配置 namespace 拒绝导出；主命名空间目前保守地拒绝含冒号的标题。

一个非实际游戏数据的登记示例：

```json
{
  "id": "example-item-data",
  "kind": "pages",
  "source": "wiki/pages/example-item-data.wiki",
  "title": "示例装备/数据",
  "namespace": 0,
  "related_entity": "item:example",
  "ownership": "generated",
  "generator": "tools/generate/example.py@v1",
  "change_reason": "更新实体数值；对应源数据变更记录",
  "asset_relationships": ["example-icon"]
}
```

| 字段 | 约束 |
| --- | --- |
| id | 稳定 ASCII 字母/数字/点/横线/下划线标识，不区分大小写查重 |
| kind | pages / templates / modules / categories / redirects / assets |
| source | 仓库相对路径，使用 `/`；Wiki 源在 `wiki/<kind>/`，资产在 `assets/` |
| title / namespace | 完整 MediaWiki 标题和数字 namespace；不能跨命名空间冒用标题 |
| related_entity | 字符串或显式 null（通用模板等基础设施可为 null） |
| ownership | generated 或 manual；不支持 mixed |
| generator | generated 必填，记录当前获准执行的生成维护所有者及版本，不表示历史生成来源；manual 不声明活动 generator |
| search_targets | 搜索入口生成器使用的目标列表。每项目标的 `page` 是正文的稳定登记 ID，`fragment` 为可选章节。单个目标生成一跳重定向，多义短名生成消歧义正文。 |
| change_reason | 必填的内部变更理由，随对应维护源更新。Wiki 编辑摘要独立填写 |
| content_sha256 | 每个资产必填，取当前确认版本原始文件字节的 64 位小写十六进制 SHA-256 |
| asset_relationships | 直接引用自动识别。此数组只补充由代码动态选择的资产 ID，通常为 `[]` |
| asset_relationship_source | 可选。动态消费者可指定提供文件名映射的模板 ID。全局资产地址模板使用 `registry-assets` 引用整个资产登记表 |

内容构建与 Reader / Editor 完整组装都从本次使用的 Wiki 源解析文件链接（包括 `Media:`）、`{{TD2资产|稳定ID}}` 和模板返回的已登记文件名。构建还从 `Module:TD2装备映射` 实际写出的 `image` 字段识别武器与皮肤图片，按文件名核对 Registry，未登记的引用会阻止构建。同一文件在一个消费者内只列一次。生成源更新后，新图片会自动进入发布清单，已有 baseline 不是纳入依赖的条件。注释、nowiki 等展示用文本不产生依赖。无法静态识别的动态选图由上述两个关系字段表达。

`catalog.cjs` 只对 `equipment-mapping-data` 使用紧凑 Lua 表。合法 ASCII 标识符可作裸键，`["image"]`、保留字（含 `goto`）、数字串及其他键保留引号。该模块只承载数据，模板依赖从双引号字符串提取，避免把相邻表括号识别为模板。若引入可执行逻辑，须同步调整依赖扫描。前端组装要求解析出的模板与模块已登记，站点提供的 Infobox 除外。

`templates`、`modules`、`categories`、`assets` 默认要求 namespace 10、828、14、6；`redirects` 可以在已配置的文本 namespace 中使用，源必须为单一 `#REDIRECT [[目标]]` 指令。Wiki 扩展名支持 `.wiki`、`.wikitext`、`.lua`、`.json`，JSON 会检查语法；不声称解析所有 wikitext 或执行 Lua。资产支持常见图片、音视频及 PDF 后缀，但具体上传许可、MIME、安全与授权需人工核验。资产 title 使用 `File:名称.扩展名` 等已配置别名。

[进度与地图](progress-and-map.md)的数据模块按本批实际使用的图片、英文 OGG 和 WebM 声明 `asset_relationships`。Lua 拼接的文件名由生成器和资产登记逐一核对。通讯以原生 UID、语言、时间轴和摘要确认复用，寻获视频按收藏品 UID 核对英文成片。

路径不允许越界、隐藏文件、跨根符号链接；标题采用保守归一化查重，发布前核对实际规范标题。未登记文件不会导出。

规范标题使用斜杠表达内容层级；源文件仍从稳定登记 ID 的 `source` 读取。发布包按 ID 和真实源后缀命名，构建前检查 Windows 保留名称、长度和重名。prepare 同时核对当前待迁移事务与包内事务。生成搜索页使用 `python -m tools.search_pages generate`，检查使用 `check`。

## 分发登记

`publishing/distribution-holds.json` 按原文件的 SHA-256 和稳定 ID 登记隔离对象，改名后仍能识别。退役图可以只留摘要、来源、原文件名与替换关系。同一 File 地址可登记独立来源的新版本。`local_only_paths` 记录完整维护仓专用的内部路径。

灰机按原有 Registry 构建资产及文本。实际匹配隔离摘要的文件及其已登记消费者列为 `distribution_holds`。`prepare` 核对隔离登记及包中实际摘要。Reader 与 Editor 的内容组装使用同一资产判定，Entry 绑定以实际 Runtime 回读为准。GitHub 同步另依协作仓的既有公开规则。[双仓同步](github-sync.md)

## 身份和待执行地址迁移

Registry `id`、`related_entity`、`title`、`source` 分别表示登记身份、业务实体、Wiki 地址与本地文件。它们不能互相推导。资产额外记录 `content_sha256` 与 `naming` 英文语义命名及证据。消费目录以 `asset_ref` 指向资产 ID，派生模板不属于第二套维护映射。

可选 `publishing/pending-moves.json` 使用 `status: LOCAL_ONLY_NOT_PUBLISHED` 和 `entries`，每项包含 `id`、`namespace`、`from_title`、`from_source`。目标来自相同 ID 的 Registry 项。build 生成 `address_moves`，每项状态为 `NOT_EXECUTED`，包含已有 baseline 和本次快照中实际存在的源/目标观察。条目带 `ADDRESS_MIGRATION_REQUIRES_REVIEW`，旧标题从删除候选中排除。地址迁移不是新建/上传授权。

主命名空间页面可另填 `suppress_page_redirect: true`，表示此次移动取消旧标题重定向。发布包每项 `move_options` 固定使用 `method: native_move`、`preserve_history: true`、`reason: ""`。正文默认 `noredirect: false`，显式取消时为 `true`，File 一律为 `true`。源存在、已知源基准相符且目标不存在时，对应的 `execution_action` 为 `MOVE_PAGE_KEEP_REDIRECT`、`MOVE_PAGE_NO_REDIRECT_KEEP_HISTORY` 或 `MOVE_FILE_NO_REDIRECT_KEEP_HISTORY`。源没有历史基准时仍须观察两端。未知观察为 `HOLD_ADDRESS_PREFLIGHT`，目标占用为 `HOLD_TARGET_OCCUPIED`。两端均确认不存在且源无历史基准时，才列首次创建或上传待批。

迁移项的 `source_baseline` 保存原地址的最近确认修订、内容摘要及适用的文件版本。目标为空时，源观察与已知基准相异或原地址已消失，行动为 `HOLD_SOURCE_DRIFT`，冲突为 `MOVE_SOURCE_DRIFT`。prepare 用同一规则复核。

顶层 `file_write_policy` 固定摘要和新文件简介为空，原有文件简介保留，已有文件改名只能原生移动，运行时地址只从 Registry 解析。图片不额外填写原因、说明或摘要；站点若强制要求则停止。禁止复制上传替代移动、旧文件别名、重定向或旧地址回退。迁移项只列在地址迁移清单和冲突清单，不进入普通 CREATE/UPDATE/UPLOAD/UNCHANGED 指令列表。

无 File 重定向的切换不是原子操作，过程可能出现短暂引用失效；执行前备份、按依赖组短维护窗口切换、异常止损以及 File / 正文逆向回退步骤统一见 [部署说明的地址迁移](deployment.md#地址迁移)。

baseline 和图片回执继续保存最后确认的线上旧地址，不能用本地新名替换。只有另行授权、成功移动并核实后才按成功项更新 baseline、回执和临时迁移事务。旧名称仅存在于历史证据或未完成事务中，不作为第二套当前地址。

## Reader / Editor

正式源、资源名和 Gadget 定义由 `reader-editor-production.json` 登记。站点深色公共样式为 `MediaWiki:Common.css`，namespace 8、content_model 为 css。

Reader 的默认样式模块使用 `type: styles`，默认启用并隐藏，脚本、权限、操作和皮肤限制列表均为空。`resource_naming.reader` 的基础 CSS 与 `resource_naming.topic_styles` 登记的专题 CSS 必须与定义的 `module.styles` 顺序一致。`TD2Reader.css` 之后依次加载 `TD2Topic.css`、`TD2Comms.css`、`TD2Picker.css`、`TD2Progress.css` 和 `TD2Map.css`。样式源只包含 CSS，按组件选择器限定范围。Gadget 定义依赖这些资源，页面模板不重复嵌入。

`resource_naming.tier_list` 和 `resource_naming.tier_range` 分别登记按需加载的 `Gadget:TD2TierList.js` 和 `Gadget:TD2TierRange.js`，默认 Reader 脚本列表只包含公共入口。`resource-plan.json` 在各脚本下列出图片依赖，在「娱乐/从夯到拉」和「娱乐/品阶靶场」页面下列出各自的脚本、局部样式与 Reader 资源。排名页另依赖边框模板。

`resource_naming.talent_pages` 将三张[成长资料页](td2-reader-component-architecture.md#天赋专长与专精)分别绑定到 `Gadget:TD2Talents.js`、`Gadget:TD2Specializations.js`、`Gadget:TD2Expertise.js`。脚本各自声明图片依赖，正文依赖公共 Reader、`TD2成长资料` 模板、局部样式和对应脚本。专长树仍含已登记的 `pending` 奖励时，`resource-plan.json` 将专长脚本和正文标为 `BLOCKED_PENDING_ADMISSION`，脚本的 `pending_uids` 列出待核身份。此时仅用于离线核对，确认正式服证据并重新组装后才能发布相关资源与入口。

敌人图鉴的正文只调用 `Module:TD2敌人图鉴` 输出静态封面。Reader 仅在有图鉴根节点且支持作用域样式、解压和摘要校验时并行读取独立脚本、样式和首屏数据。`resource_naming.enemy_atlas` 登记三类不可变资源，标题取构建正文 SHA-256 的前 20 位。灰机保存时可能移除一个末尾换行，回执分别记录候选与实存正文的摘要。Runtime 固定引用同一批次的索引、明细、搜索和标注数据。每个数据页的正文是 gzip 压缩后经 Base64 编码的 JSON 字符串，客户端解压后核对完整摘要、结构版本和游戏版本。切换配置时并行请求明细、所选阶级成长、模型标注与当前正面图。首屏复用 Lua 封面的原尺寸地址，文件名或解码尺寸不符时回退到登记的 `Special:FilePath`。其他视角、检索和透明部件图集仅按需加载。同名异文停止发布，保留旧代资源供缓存中的入口使用。

切换入口前，逐页核实所有新发布或复用的 `Gadget:*.js`，包括 Reader、Editor、计算器入口、Shell、Runtime、Worker、数据分片和按需加载的娱乐页脚本。文件名含内容哈希、固定修订或正文未变均须核验。

- **编辑权限**。结合命名空间限制、用户组实际授权和单页保护，确认普通用户（含认证用户）无法编辑。灰机 Gadget 默认要求 `gadgets-edit`，满足要求即可沿用。缺少单页 `edit=sysop` 本身不阻断发布。
- **实际加载**。核对来源、登记、标题、修订和正文摘要。按实际通道验证 ResourceLoader 模块及其依赖，或回读实际 raw 地址的响应类型和完整正文。若平台对 JavaScript 响应另有保护要求，须满足后再接入。编辑限制与脚本可加载性分别核验。
- **保护变更**。仅在默认限制不足、加载通道确需或有明确的更严格要求时，按授权追加保护。解除既有保护前单独核实授权和所有消费者。记录变更前后实际限制、修订与正文摘要，保持移动等无关权限不变。保护操作可能产生同正文的新修订，不据此改绑已验证的旧入口。

Editor 新候选按当前源码核对输入集合、工具链、版本与产物。Entry 根据已确认编辑限制和加载结果的实际 Runtime 回读绑定，未绑定产物不得上线。操作命令见 [部署](deployment.md)。

查询通过 `resource_naming.equipment_query`、`weapon_plots`、`equipment_recipes` 登记三个按需脚本。查询正文依赖局部样式、Reader 与查询脚本，查询脚本依赖图表数据。图鉴通过 Reader 加载单件用量脚本，保留通往查询页的普通链接。脚本引用的图片在 `resource-plan.json` 按文件标题登记。

## Baseline 与远端快照

`publishing/baseline.json` 的条目示例（hash 必须替换为真实 64 位十六进制摘要）：

```json
{
  "schema_version": 1,
  "target": "huijiwiki-td2",
  "entries": [{
    "title": "示例装备/数据",
    "namespace": 0,
    "content_hash": "<真实线上文本的 SHA-256>",
    "revision_id": 123,
    "reviewed_by": "编辑者标识",
    "published_at": "2026-10-03T12:00:00Z"
  }]
}
```

只有已验证发布回执而缺少确切发布时间时，允许显式 `published_at: null`，并必须增加：

```json
"confirmation": {
  "observed_at": "<原始回执中的回读时间>",
  "receipt": "<已核实回执的仓内相对路径>",
  "receipt_sha256": "<回执原始字节的 SHA-256>"
}
```

缺少 `published_at`、空字符串或不合法时间仍拒绝。回执必须为本仓库内无链接跳转的受控 JSON、schema 1、相同 target、顶层 `PUBLISHED_VERIFIED`，并且在 `entries` / `completed` 中对该规范目标仅有一个严格匹配的成功记录；标题、namespace、revision、content_hash、observed_at 及资产 file_revision 必须对应。重复 JSON 键、修改的回执和旧字段与 confirmation 冲突均拒绝。现有 `reviewed_by` 要求不变。`observed_at` 只表示回读证据时间，不替代发布时间或新的实时远端观察。

`reviewed_by` 必须是非空文本。历史回执欠缺审核人时，核对成功回执、留存正文或文件版本后，可署本次复核人的标识，并明确复核日期和依据。原修订、摘要、发布时刻及回执保留原值。

保留而退役的历史资源可在真实baseline记录上增加`retired: true`；revision和content_hash保持原值，该标记仅排除自动删除候选，不表示线上已删除。

`retired` 也不表示禁用线上资源，不能阻止仍在 registry 中的对象被导出；应用前须核对精确标题/namespace及正式资源集合。只对已批准保留的历史对象补状态，保留原revision、hash、发布时间及回执，不按Sandbox等名称前缀批量处理。

资产 namespace=6 另需 `file_revision`，记录可识别实际上传版本的标识，例如站点提供的文件时间戳/版本键。`revision_id` 同时保留文件描述页 revision。

可选快照放入忽略的 `.publish-local/remote-snapshot.json`，顶层结构也是 schema_version、target、entries。存在的条目包含 title、namespace、`exists: true`、content_hash、revision_id、observed_at，资产另需 file_revision；不存在的条目只需 title、namespace、`exists: false`、observed_at。未列出的对象视为未核实，绝不推断不存在。

```powershell
& $py -B -m tools.publish build --snapshot .publish-local/remote-snapshot.json --output dist/<new-review>
```

快照只包含公开内容状态，不包含账户会话。采集时用准确页面源文本或原始资产字节计算 hash，不能对浏览器渲染后的 HTML 或复制后被改换行的文本计算。baseline 只能记录审核者实际验证的线上状态，不可把整个 manifest 直接改名充当 baseline。

## 输出契约

`manifest.json` 顶层包含版本、模式、目标、UTC 构建时间、hash_algorithm、comparison、entries、address_moves、file_write_policy、delete_candidates。每个 entry 保留 registry 映射，并增加：

- `file`：包内相对路径，按 kind 分目录，以稳定 id 命名。
- `operation` 表示相对 baseline 的 create / update / unchanged。灰机保存 Wiki 文本时可能省略文件末尾的一个 LF。若本地文本以单个 LF 结尾，且仅去掉这个 LF 后恰好命中已确认的存储摘要，记作 unchanged。包内原文、产物摘要、资产字节和远端漂移检查仍按各自的精确字节核对。只有未参与地址迁移的 assets create/update 对应报告 UPLOAD。
- `content_hash`：产物原始字节 SHA-256。
- `asset_relationships`：本次源文件、地址提供模板和显式补充共同得到的资产 ID。每项前置文件在 `entries` 中排在消费者之前。
- `declared_asset_relationships`：仅在 Registry 有显式补充时保留，用于离线复算完整关系，并发现漏项或多项。
- `baseline_revision`：上次确认 revision，无记录时为 null。
- `remote_observation`：可选的人工观察记录，无则 null。
- `conflicts`：REMOTE_UNVERIFIED / REMOTE_EXISTS_WITHOUT_BASELINE / REMOTE_DELETED / REMOTE_DRIFT。

删除候选单列在 `delete_candidates` 中。筛选 baseline 时排除现行 Registry 标题、待移动源、已退役对象、reader-editor-production.json 管理的正式资源，以及计算器专包回执逐条确认为已发布的入口和哈希资源。这些专管资源保留原发布渠道。报告中的 CREATE、UPDATE、UPLOAD 表示本地意图，同一对象还可能有 CONFLICT。UNCHANGED 也要检查远端修订差异。

`validation.json` 记录离线 validation 结果、manifest/report hash、条目数，`production_approved` 永远为 false。`prepare` 从包内原文重新核对可解析的资产依赖及顺序，并验证所有产物 hash、地址迁移与登记项的对应、两类重定向选项、空图片说明策略、未执行状态及报告一致性。报告的“资产依赖顺序”列出本批待创建、更新或移动的前置文件及受影响的消费者。旧合同的历史包只作证据，需要重新 build 才能 prepare。

每个审核包有生成时间，因此包元数据不保证逐字节重现；源内容不变时条目 hash、映射和操作保持一致。构建不改 baseline、不改源、不写线上。失败输出不能作为可发布包使用；换一个新目录重新构建，不手工修补 validation。
