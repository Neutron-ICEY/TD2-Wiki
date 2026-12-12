# 技能资料维护

首页的「技能」入口指向技能索引。每个技能族拥有一个正式页面，变体通过页内锚点访问。页面的资料 ID 绑定军需官技能族，变体、插件和皮肤各自保留游戏物品身份。[技能页面源](../wiki/pages/skills/) · [技能导航](../wiki/templates/TD2技能导航.wiki)

族页采用 `技能/护盾` 这样的标题。变体入口 `技能/护盾/偏移` 与短名 `反弹护盾` 都直达 `技能/护盾#偏移`。新增变体按原生 UID 在 [准入登记](../data/equipment/admission.json) 核对实装证据和中英文名称。

族页使用「技能信息」模板。人工正文和脚注保存在族页中。变体说明、分阶和插件属性可以使用跨模式共用脚注，也可分别维护 PvE、PvP 注释。Editor 从技能投影读取脚注的稳定键，Reader 负责变体与分阶切换。[技能 Reader](../wiki/modules/TD2技能.lua) · [组件关系](td2-reader-component-architecture.md)

完整工程使用 `tools.skills review` 比较原生变动，`tools.skills accept` 录入经核实的候选，`tools.skills generate` 更新 Lua、导航和重定向。结构化原生维护数据、游戏导出、美术和研究证据保存在完整工程。协作仓共享生成工具、页面投影、维护源、图片登记和 ID 映射。[生成工具](../tools/skills/) · [技能投影](../wiki/modules/TD2技能映射.lua) · [双仓同步](github-sync.md)

在协作仓运行 `python -B -m tools.verify --public`，核对页面模板、实际 Reader 脚注位置、Editor 目录和前端组装。原件、分阶计算与图片字节在完整工程验证。线上状态按发布基准及实际回读核对。[部署流程](deployment.md)
