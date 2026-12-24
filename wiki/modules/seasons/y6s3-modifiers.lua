return {
    sheet = { file = "TD2-UI-Y6S3-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "C487423D670E965000038279AB41719B", name = "叛变动能", cell = 0, description = "击杀敌人可积攒<span class=\"sd-emphasis\">动能</span>（击杀、多重击杀、爆头击杀、技能击杀、战术击杀）。加成随阶数上涨，但动能会随时间衰减。冲刺或使用脉冲时将暂时减缓衰减。<br><br><span class=\"sd-emphasis\">加成：</span><br><span class=\"sd-emphasis\">精打细算（1%-25%）</span>：+5% 武器/技能伤害<br><span class=\"sd-emphasis\">迅捷快手（26%-50%）</span>：+10% 武器/技能伤害，+10% 移动速度，+5% 换弹速度<br><span class=\"sd-emphasis\">冷酷无情（51%-75%）</span>：+15% 武器/技能伤害，+15% 移动速度，+10% 换弹速度，+15% 射速<br><span class=\"sd-emphasis\">凶猛残暴（76%-95%）</span>：+20% 武器/技能伤害，+20% 移动速度，+15% 换弹速度，+20% 射速<br><span class=\"sd-emphasis\">无人能挡（96%-100%）</span>：+20% 武器/技能伤害，+20% 移动速度，+20% 换弹速度，+25% 射速，<span class=\"sd-emphasis\">技能超载</span><br><br><span class=\"sd-emphasis\">黑名单敌人：</span><br>战斗期间标记的随机敌人被击杀时提供额外动能及 +10% 武器控制力&爆击机率。受到来自黑名单敌人的伤害时动能加速衰减<span class=\"sd-emphasis\">至多 15 倍</span>，持续 <span class=\"sd-emphasis\">+5 秒</span>", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                { uid = "9E75F5EF672A139900075CEE63803547", name = "过载", cell = 1, description = "立即将<span class=\"sd-emphasis\">叛变动能</span>提升至最大，并获得强力战斗加成。<br>过载结束后，<span class=\"sd-emphasis\">动能</span>获取暂时减少。<br><br>加成（10 秒）：<br><span class=\"sd-emphasis\">+30%</span> 武器伤害<br><span class=\"sd-emphasis\">+30%</span> 技能伤害<br><span class=\"sd-emphasis\">+30%</span> 射速<br><span class=\"sd-emphasis\">无限弹药</span>补给<br><br>惩罚：<br>过载结束后，动能获取减少 <span class=\"sd-emphasis\">70%</span>，持续 <span class=\"sd-emphasis\">150 秒</span>。<br><br>冷却时间：<span class=\"sd-emphasis\">150 秒</span>", maximum = 1, stage = 4 },
                { uid = "C487423D67320E5D0003BF6A76B8B509", name = "仇杀", cell = 2, description = "<span class=\"sd-emphasis\">将多个敌人标记为击杀目标</span>，使用特定手段击杀（主要武器，技能，或手枪）可以叠加防御加成。未能使用特定手段击杀则减少自身护甲值。<br><br>加成（每种击杀方法）：<br><span class=\"sd-emphasis\">主要武器：</span> +25% 额外护甲（10 秒）<br><span class=\"sd-emphasis\">技能击杀：</span> +70% 伤害减免（10 秒）<br><span class=\"sd-emphasis\">手枪击杀：</span>+50% 额外护甲（10 秒）<br><br>惩罚：<br>若未能使用特定手段击杀标记敌人，则会遭受 <span class=\"sd-emphasis\">-15% 护甲</span>惩罚。<br><br>附近玩家均可看到并能与仇杀标记交互。其加成和惩罚也会对附近玩家生效。<br>此外，仇杀标记会在激活后覆盖全部黑名单标记。黑名单标记会在其技能效果结束后回归。<br><br>标记持续时间：<br><span class=\"sd-emphasis\">30 秒</span><br><br>冷却时间：<br><span class=\"sd-emphasis\">30 秒</span>", maximum = 1, stage = 5 },
                { uid = "9E75F5EF672E0D8100036D02CCF211E7", name = "战术霸权", cell = 3, description = "<span class=\"sd-emphasis\">一定时间内提升所有已装备的被动改装模块加成。</span><br>此效果生效时动能无法增加（若已在究极阶段也可能会被取消）。特定动作将提升战术霸权持续时间。<br><br>获得加成（基础时间 15 秒）：<br>所有<span class=\"sd-emphasis\">被动改装</span>效果<span class=\"sd-emphasis\">提升 100%</span>。<br><br>爆头击杀将使战术霸权持续时间额外<span class=\"sd-emphasis\"> +2 秒</span>，技能击杀额外<span class=\"sd-emphasis\"> +1 秒</span>。<br>战术霸权最多可延长 <span class=\"sd-emphasis\">25 秒。</span><br><br>惩罚：<br>生效时<span class=\"sd-emphasis\">无法获得动能</span>。<br>若已达到无人能挡阶段（95%-100%），生效时将直接<span class=\"sd-emphasis\">取消</span>。<br><br>冷却时间：<br><span class=\"sd-emphasis\">60 秒</span>", maximum = 1, stage = 6 },
            },
        },
        {
            title = "被动改装 · 全部",
            items = {
                { uid = "A2264A16671A3EF400037406E0E97E77", name = "激进型无人机", cell = 4, description = "<span class=\"sd-emphasis\">前锋无人机</span>伤害增加 <span class=\"sd-emphasis\">50%</span>，但持续时间减少<span class=\"sd-emphasis\"> 40%</span>。", maximum = 1, stage = 5 },
                { uid = "A2264A16673DDE960018F01F5A58D030", name = "暴击动能", cell = 5, description = "暴击时有 40% 几率<span class=\"sd-emphasis\">获得 1% 动能。</span>", maximum = 1, stage = 3 },
                { uid = "A2264A166718B23D000373C0F76868DB", name = "暴击修复", cell = 6, description = "暴击时回复<span class=\"sd-emphasis\"> 0.5% </span>的最大护甲值。", maximum = 1, stage = 3 },
                { uid = "A2264A16673DEFC9000C2548E038F901", name = "爆破增幅", cell = 7, description = "<span class=\"sd-emphasis\">追踪地雷</span>对黑名单敌人造成双倍伤害。", maximum = 1, stage = 3 },
                { uid = "A2264A1667474421000DF590AC1406B3", name = "爆破专家", cell = 8, description = "爆破技能造成多重击杀时<span class=\"sd-emphasis\">减少该技能 30% 的冷却时间</span>。", maximum = 1, stage = 4 },
                { uid = "A2264A166745DA630003749AB2DD2B1F", name = "微波线圈", cell = 9, description = "最多 <span class=\"sd-emphasis\">4</span> 名同时受到<span class=\"sd-emphasis\">脉冲</span>影响的敌人各自有 <span class=\"sd-emphasis\">50%</span> 几率受到<span class=\"sd-emphasis\">燃烧</span>效果。每名影响到的敌人提供<span class=\"sd-emphasis\"> 5% 动能加成</span>。", maximum = 1, stage = 7 },
                { uid = "A2264A166747458C000DF59CAB72EE16", name = "动能涌动", cell = 10, description = "使用技能击杀<span class=\"sd-emphasis\">获得动能翻倍。</span>", maximum = 1, stage = 4 },
                { uid = "A2264A16674743F2000DF589CF704682", name = "超频放映机", cell = 11, description = "<span class=\"sd-emphasis\">诱饵</span>技能被摧毁或关闭时释放强烈闪光，令至多 <span class=\"sd-emphasis\">2</span> 名瞄准该目标的敌人致盲。每名影响到的敌人提供<span class=\"sd-emphasis\"> 5% 动能加成</span>。<br><br>范围：<span class=\"sd-emphasis\">40 米</span>", maximum = 1, stage = 7 },
                { uid = "A2264A16671A107F0003752580C38C6E", name = "应激强化", cell = 12, description = "自身<span class=\"sd-emphasis\">护盾</span>受到伤害时回复 <span class=\"sd-emphasis\">5%</span> 最大护甲值。<br>此效果的冷却时间为 <span class=\"sd-emphasis\">10 秒</span>。", maximum = 1, stage = 6 },
                { uid = "A2264A166719FF180003C11090E2E136", name = "防固护盾", cell = 13, description = "<span class=\"sd-emphasis\">护盾技能</span>的基础生命值提升 <span class=\"sd-emphasis\">100%</span>。", maximum = 1, stage = 6 },
                { uid = "A2264A166720A8AF000375398E8E5C25", name = "死神扫描", cell = 14, description = "被<span class=\"sd-emphasis\">脉冲</span>扫描的敌人有 <span class=\"sd-emphasis\">25%</span> 几率获得一枚<span class=\"sd-emphasis\">黑名单标记</span>。", maximum = 1, stage = 5 },
                { uid = "A2264A1667458A540003BF83AEECE52E", name = "特装电池", cell = 15, description = "玩家的无人机被摧毁或拆解时对<span class=\"sd-emphasis\"> 2 </span>名附近敌人造成<span class=\"sd-emphasis\">电击</span>效果。<br>每名影响到的敌人提供<span class=\"sd-emphasis\"> 5% 动能加成</span>。", maximum = 1, stage = 7 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "C487423D6753120D0003C67DB6EDF7DD", name = "狂化", cell = 16, description = "敌人的侵略性与坚韧度将随玩家动能增长愈发增强。狂化敌人具有较高<span class=\"sd-emphasis\">射速</span>、<span class=\"sd-emphasis\">移动速度</span>、以及快速<span class=\"sd-emphasis\">护甲/生命回复</span>。<br>赛季进度越高则狂化敌人越多，其自身增益效力也会越强。<br><br>章节3：<span class=\"sd-emphasis\">+20% 射速</span>、<span class=\"sd-emphasis\">+20% 移动速度</span>、<span class=\"sd-emphasis\">+5%/秒护甲/生命回复</span><br>章节4：<span class=\"sd-emphasis\">+20% 射速</span>、<span class=\"sd-emphasis\">+20% 移动速度</span>、<span class=\"sd-emphasis\">+7%/秒护甲/生命回复</span><br>章节5及以后：<span class=\"sd-emphasis\">+30% 射速</span>、<span class=\"sd-emphasis\">+30% 移动速度</span>、<span class=\"sd-emphasis\">+10%/秒护甲/生命回复</span><br><br>力量越大，面对的敌人也越加凶残——务必保持警戒！", maximum = 1 },
            },
        },
    },
}
