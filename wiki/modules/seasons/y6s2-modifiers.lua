return {
    sheet = { file = "TD2-UI-Y6S2-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "6CFEC5E664D10C7500036838076765B5", name = "自由自在", cell = 0, description = "有三种不同的<span class=\"sd-emphasis\">距离范围</span>：近、中以及远距离。<br><br>根据目标距离的远近，武器伤害会以固定倍率<span class=\"sd-emphasis\">增加</span>：<br><br>近距离：<span class=\"sd-emphasis\">1.2x</span><br>中距离：<span class=\"sd-emphasis\">1.35x</span><br>远距离：<span class=\"sd-emphasis\">1.5x</span><br><br>超过距离阈值时则没有增益。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                { uid = "6CFEC5E664DE22740003CDCEDB7E5151", name = "两极反转", cell = 1, description = "在一定时间内对换<span class=\"sd-emphasis\">近</span>和<span class=\"sd-emphasis\">远</span>距离的<span class=\"sd-emphasis\">伤害增益</span>及装备的<span class=\"sd-emphasis\">被动改装</span>，并提升 <span class=\"sd-emphasis\">25%</span> 每个范围的<span class=\"sd-emphasis\">伤害加成</span>增益。<br><br>在两个相应距离内爆头可以延长持续时间，最多为初始时间的 <span class=\"sd-emphasis\">100%</span>。<br><br>冷却时间：50 秒", maximum = 1, stage = 4 },
                { uid = "C487423D6672D9B10003BCF8EA80131E", name = "黄金时间", cell = 2, description = "触发后，所有装备的<span class=\"sd-emphasis\">被动改装</span>在 <span class=\"sd-emphasis\">15</span> 秒内会仅在<span class=\"sd-emphasis\">中距离</span>生效。期间每次范围内的<span class=\"sd-emphasis\">暴击</span>都会将此效果延长 <span class=\"sd-emphasis\">0.5</span> 秒。<br><br>冷却时间：50 秒", maximum = 1, stage = 5 },
                { uid = "C487423D66435EA10003BECBB35F7A0C", name = "全力以赴", cell = 3, description = "激活后有 <span class=\"sd-emphasis\">10 秒</span>时间在任意距离范围内消灭敌人。<br><br>击杀敌人的范围会算作全范围，但效果会逐步减弱——每减弱 <span class=\"sd-emphasis\">5%</span>，便会提升 <span class=\"sd-emphasis\">5%</span> 的<span class=\"sd-emphasis\">武器伤害</span>。<br><br>消灭额外的敌人会回复效果的 <span class=\"sd-emphasis\">2.5%</span>。<br><br>冷却时间：50 秒", maximum = 1, stage = 6 },
            },
        },
        {
            title = "被动改装 · 近距离",
            items = {
                { uid = "9E75F5EF661E7BEC000537B737E1E91F", name = "拉开距离", cell = 4, description = "有敌人位于<span class=\"sd-emphasis\">近距离</span>范围内时，提升等同于<span class=\"sd-emphasis\">爆头伤害</span> <span class=\"sd-emphasis\">50%</span> 的<span class=\"sd-emphasis\">武器控制力</span>。", maximum = 1 },
                { uid = "6CFEC5E66605913400331CE3A84FA900", name = "责任与义务", cell = 5, description = "对<span class=\"sd-emphasis\">近距离</span>范围内有护甲的敌人造成 <span class=\"sd-emphasis\">30%</span> 额外伤害。被有护甲目标的命中时，伤害提升 <span class=\"sd-emphasis\">15%</span>。", maximum = 1 },
                { uid = "6CFEC5E66605911300331CE158CB2378", name = "急不可耐", cell = 6, description = "<span class=\"sd-emphasis\">射速</span>和<span class=\"sd-emphasis\">装弹时间</span>提升 <span class=\"sd-emphasis\">30%</span>，但装备后标准<span class=\"sd-emphasis\">弹匣容量</span>降低 <span class=\"sd-emphasis\">50%</span>。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 中距离",
            items = {
                { uid = "A2264A16661E8A9600091923D13FF02D", name = "压力活塞", cell = 7, description = "有敌人位于<span class=\"sd-emphasis\">中距离</span>范围内时，提升等同于<span class=\"sd-emphasis\">暴击机率</span> <span class=\"sd-emphasis\">60%</span> 的武器<span class=\"sd-emphasis\">稳定性</span>。", maximum = 1 },
                { uid = "A2264A16662120FA00137C2EAD7F23FE", name = "惩戒", cell = 8, description = "在<span class=\"sd-emphasis\">中距离</span>范围内射击敌人能够积累最多 <span class=\"sd-emphasis\">100 层</span>增益，每层增加 <span class=\"sd-emphasis\">0.5% 暴击机率</span>。达到 <span class=\"sd-emphasis\">100</span> 层后每发射出的子弹都会使增益减少一层。", maximum = 1 },
                { uid = "6CFEC5E6660C2DC100036AB5B0160489", name = "加速", cell = 9, description = "每次对<span class=\"sd-emphasis\">中距离</span>范围内的敌人造成<span class=\"sd-emphasis\">暴击</span>，都会降低 <span class=\"sd-emphasis\">3%</span> 主动技能冷却时间。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 远距离",
            items = {
                { uid = "9E75F5EF6620C2260003BBD963B79F1B", name = "运用獠牙", cell = 10, description = "命中敌人身体后造成的伤害提升至最多 <span class=\"sd-emphasis\">2.5x</span>。每次命中都会使系数增加 <span class=\"sd-emphasis\">0.5x</span>，而成功爆头则会将其重置。<br><br>增益层数可以叠加在不同敌人身上。射击<span class=\"sd-emphasis\">远距离</span>之外的敌人会重置层数。", maximum = 1 },
                { uid = "6CFEC5E6660C2DD800036AB7B78E8652", name = "敲打", cell = 11, description = "<span class=\"sd-emphasis\">爆头伤害</span>提升 <span class=\"sd-emphasis\">150%</span>，但在<span class=\"sd-emphasis\">远距离</span>命中身体时所造成的伤害大大减少。", maximum = 1 },
                { uid = "8421BCF0661E82800003D0892830D816", name = "优胜劣汰", cell = 12, description = "在掩体后爆头<span class=\"sd-emphasis\">远距离</span>范围内的敌人后，每一击都会提升 <span class=\"sd-emphasis\">5% 精确射手步枪伤害</span>，最多 <span class=\"sd-emphasis\">30%</span>。<br><br>离开掩体后增益重置。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 多重区域",
            items = {
                { uid = "8421BCF06641F51D00119422A420F30F", name = "顶尖工程学", cell = 13, description = "突击与狙击机枪塔技能能同样受到<span class=\"sd-emphasis\">距离范围</span>所影响的<span class=\"sd-emphasis\">伤害加成</span>效果。", maximum = 1 },
                { uid = "9E75F5EF662103230003BB9166D8AF27", name = "持之以恒", cell = 14, description = "在任意距离范围内击杀敌人会获得以下增益，持续 <span class=\"sd-emphasis\">5 秒</span>。<br><br>近距离：<span class=\"sd-emphasis\">20% 移动速度</span><br>中距离：<span class=\"sd-emphasis\">30% 精准度</span><br>远距离：<span class=\"sd-emphasis\">20% 换弹速度</span><br><br>在不同距离击杀敌人后新的增益将会替代当前增益。增益无法叠加，持续时间也无法刷新。", maximum = 1 },
                { uid = "A2264A16661FE03700158962AD1F81F1", name = "诱售法", cell = 15, description = "在<span class=\"sd-emphasis\">近距离和中距离</span>内每存在一个敌人都会获得 <span class=\"sd-emphasis\">12% 危害防护</span>，持续<span class=\"sd-emphasis\"> 5 秒</span>。<br><br>有新敌人进入以上范围则会刷新增益持续时间。", maximum = 1 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "6CFEC5E666213A250003B2832D42FC96", name = "报偿", cell = 16, description = "射击<span class=\"sd-emphasis\">中程距离</span>的敌人会累积至多 <span class=\"sd-emphasis\">30 层</span>报偿层数。每层都会<span class=\"sd-emphasis\">反射</span>一部分伤害，其数值与报偿层数正相关，最高比例为 <span class=\"sd-emphasis\">2.25%</span>。<br><br>从<span class=\"sd-emphasis\">近距</span>或<span class=\"sd-emphasis\">远距</span>范围射击敌人会重置层数并防止伤害反射。", maximum = 1 },
                { uid = "6CFEC5E666213A780003B28F0D915670", name = "无所专精", cell = 17, description = "某些特定敌人同时配有两种特殊弹药。<br><br>一种是在<span class=\"sd-emphasis\">近距</span>命中时对你施加<span class=\"sd-emphasis\">燃烧</span>状态，另一种是在<span class=\"sd-emphasis\">远距</span>命中时令你短暂陷入<span class=\"sd-emphasis\">迷惑</span>状态。<br><br>这些敌人在<span class=\"sd-emphasis\">中程距离</span>时仅仅使用没有状态效果的常规弹药。", maximum = 1 },
                { uid = "6CFEC5E666213A680003B28B4034AB69", name = "合金外壳", cell = 18, description = "敌人身上会有一层与特定<span class=\"sd-emphasis\">距离范围</span>相对应的标记，显示在其头顶之上。<br><br>有标记的敌人在距离范围内拥有 <span class=\"sd-emphasis\">60%</span> 减伤。<br><br>每次在正确范围内命中便可少量减少此效果，直至标记完全移除。", maximum = 1 },
                { uid = "6CFEC5E666213A580003B287D02C7459", name = "震慑", cell = 19, description = "每次被敌人命中时会被窃取 <span class=\"sd-emphasis\">5%</span> 的<span class=\"sd-emphasis\">移动速度</span>，持续 <span class=\"sd-emphasis\">10 秒</span>，最多叠加 4 层，且永久提升对方的移动速度。在已有 4 层减益时再次被命中则会造成<span class=\"sd-emphasis\">混乱</span>状态，并移除所有层数。<br><br>被不同敌人命中会在自身累积相同减益。", maximum = 1 },
            },
        },
    },
}
