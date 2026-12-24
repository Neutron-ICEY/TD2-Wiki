return {
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "205305C86A99648D0003DDC410A0CC4A", name = "未知科技", image = "TD2-UI-Y8S4-UnknownTechnologies-Icon.png", description = "获得一条分为 5 段的<span class=\"sd-emphasis\">增强轨道</span>，每段提供不同的<span class=\"sd-emphasis\">加成，且随推进逐步增强</span>。其余各段会在赛季期间陆续解锁，并按顺序填充。<br><br><span class=\"sd-emphasis\">消灭携带敌方改装的敌人</span>或<span class=\"sd-emphasis\">取消其对抗强化</span>即可推进增强轨道。启动等级越高，获得进度越多。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                { uid = "C541AEEB6A9AD1C70003E2BA2CEFD8C8", name = "高级杀伤力", image = "TD2-UI-Y8S4-AdvancedLethality-Icon.png", description = "消耗整个频率模式矩阵发动。对敌人造成伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"20 40 60 80 100\">20 / 40 / 60 / 80 / 100</b>%</span> 几率获得 <span class=\"sd-emphasis\"><b>3</b>% 对装甲的伤害加成</span>，持续至高级杀伤力结束。该加成只能获得一次。<br>持续时间：<span class=\"sd-emphasis\"><b>25</b> 秒</span>。<br><br><br><span class=\"sd-emphasis\">加成数值会乘以</span>发动高级杀伤力时所消耗的平均频率模式数值。", maximum = 5 },
                { uid = "C541AEEB6A9AD1ED0003E2BC2EB1C60B", name = "镜像破坏", image = "TD2-UI-Y8S4-MirroredSabotage-Icon.png", stage = 3, description = "消耗整个频率模式矩阵发动。根据最后取消的对抗强化类型，获得以下效果之一：<br><br>量子（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：对敌人造成伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"20 40 60 80 100\">20 / 40 / 60 / 80 / 100</b>%</span> 几率施加永久减益效果，使其受到所有来源的伤害提高 <span class=\"sd-emphasis\"><b>3</b>%*</span>。<br><br>回响（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：对敌人造成伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"20 40 60 80 100\">20 / 40 / 60 / 80 / 100</b>%</span> 几率施加永久减益效果，使其造成的所有伤害降低 <span class=\"sd-emphasis\"><b>12</b>%*</span>。<br><br>混合体（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：获得 <span class=\"sd-emphasis\"><b>40</b>% 危害防护</span>。你周围 <span class=\"sd-emphasis\"><b>30</b> 米</span>内的任何人受到燃烧、电击或诱捕时，有 <span class=\"sd-emphasis\"><b data-levels=\"5 10 15 20 25\">5 / 10 / 15 / 20 / 25</b>%</span> 几率使同一范围内<span class=\"sd-emphasis\">最多 <b>1</b> 名敌人陷入混乱*</span>。每 <span class=\"sd-emphasis\"><b>3</b> 秒</span>最多触发一次。<br><br>异常（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：对敌人造成伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"6 10 15 20 25\">6 / 10 / 15 / 20 / 25</b>%</span> 几率施加永久减益效果，使其所受伤害的 <span class=\"sd-emphasis\"><b>5</b>%*</span> 同时传递给其周围 <span class=\"sd-emphasis\"><b>30</b> 米</span>内的友军。<br><br><br><span class=\"sd-emphasis\">*数值会乘以</span>发动镜像破坏时所消耗的平均频率模式数值。", maximum = 5 },
                { uid = "C541AEEB6A9AD20D0003E2BEB95F067B", name = "镜像增幅", image = "TD2-UI-Y8S4-MirroredBoost-Icon.png", stage = 4, description = "消耗整个频率模式矩阵发动。根据最后取消的对抗强化类型，获得以下效果之一：<br><br>量子（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：受到伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"8 16 24 32 40\">8 / 16 / 24 / 32 / 40</b>%</span> 几率获得 <span class=\"sd-emphasis\"><b>70</b>% 伤害抗性*</span>，持续 <span class=\"sd-emphasis\"><b>1</b> 秒</span>。<br><br>回响（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：造成武器伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"20 40 60 80 100\">20 / 40 / 60 / 80 / 100</b>%</span> 几率额外造成 <span class=\"sd-emphasis\"><b>5</b>% 伤害*</span>。<br><br>混合体（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：造成武器伤害时有 <span class=\"sd-emphasis\"><b data-levels=\"5 10 15 20 25\">5 / 10 / 15 / 20 / 25</b>%</span> 几率施加一种随机状态效果，持续 <span class=\"sd-emphasis\"><b>0.5</b> 秒*</span>。同一敌人每 <span class=\"sd-emphasis\"><b>6</b> 秒</span>最多受影响一次。<br><br>异常（<span class=\"sd-emphasis\"><b>20</b> 秒</span>）：造成的技能伤害有 <span class=\"sd-emphasis\"><b data-levels=\"8 16 24 32 40\">8 / 16 / 24 / 32 / 40</b>%</span> 转化为生命值/装甲。发动时，技能冷却时间缩短 <span class=\"sd-emphasis\"><b>15</b>%*</span>。<br><br><span class=\"sd-emphasis\">*数值会乘以</span>发动镜像增幅时所消耗的平均频率模式数值。", maximum = 5 },
            },
        },
        {
            title = "被动改装 · 增强效果",
            items = {
                { uid = "04B83DF56AB2495300040A3AF87F161A", name = "强化轨道 I", image = "TD2-UI-Y8S4-AugmentedTrackI-Icon.png", stage = 1, description = "增强轨道第一阶段提供的加成提高 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
                { uid = "04B83DF56AB3890A0016905A53E54D6C", name = "强化轨道 II", image = "TD2-UI-Y8S4-AugmentedTrackII-Icon.png", stage = 2, description = "增强轨道第二阶段提供的加成提高 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
                { uid = "04B83DF56AB389170016914532A0F02C", name = "强化轨道 III", image = "TD2-UI-Y8S4-AugmentedTrackIII-Icon.png", stage = 3, description = "增强轨道第三阶段提供的加成提高 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
                { uid = "04B83DF56AB389250016923016BB3E10", name = "强化轨道 IV", image = "TD2-UI-Y8S4-AugmentedTrackIV-Icon.png", stage = 4, description = "增强轨道第四阶段提供的加成提高 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
                { uid = "04B83DF56AB3893A0016931BBE48E549", name = "强化轨道 V", image = "TD2-UI-Y8S4-AugmentedTrackV-Icon.png", stage = 5, description = "增强轨道第五阶段提供的加成提高 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 微调",
            items = {
                { uid = "205305C86AABAB840003E11C0C08FF7D", name = "涡轮增压镜像", image = "TD2-UI-Y8S4-TurbochargedMirroring-Icon.png", stage = 4, description = "发动主动改装时，最低的频率模式数值按<span class=\"sd-emphasis\">提高 <b>1</b></span>计算。", maximum = 1 },
                { uid = "205305C86AAAADE2001B11581EDA1DBC", name = "高级干扰器", image = "TD2-UI-Y8S4-AdvancedJammer-Icon.png", stage = 1, description = "在敌人的对抗强化达到<span class=\"sd-emphasis\"><br>最高充能等级</span>时将其取消，可使其范围内（<span class=\"sd-emphasis\"><b>20</b> 米</span>）的其他敌人在 <span class=\"sd-emphasis\"><b>5</b> 秒</span>内无法充能各自的对抗强化。", maximum = 1 },
                { uid = "205305C86AAAABCD001A2564F5B5288D", name = "矩阵频率放大器", image = "TD2-UI-Y8S4-MatrixFrequencyAmplifier-Icon.png", stage = 3, description = "主动改装的持续时间延长 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1 },
                { uid = "205305C86AAAAF0A001C174F25474CC8", name = "随机矩阵增益", image = "TD2-UI-Y8S4-StochasticMatrixGains-Icon.png", stage = 2, description = "每次取消敌人的对抗强化时，增强轨道可获得 <span class=\"sd-emphasis\"><b>1</b> 额外点数</span>。", maximum = 1 },
                { uid = "205305C86AAA947D001639A3673CD5DC", name = "模式信号增强器", image = "TD2-UI-Y8S4-PatternSignalReinforcer-Icon.png", stage = 5, description = "未命中敌人高亮显示的弱点时，对抗强化<span class=\"sd-emphasis\">不再加快充能</span>。", maximum = 1 },
                { uid = "205305C86AA93024002DAD465354BE74", name = "超频发射器", image = "TD2-UI-Y8S4-OverclockedTransmitter-Icon.png", stage = 6, description = "一个频率模式槽位的数值<span class=\"sd-emphasis\">永久设为最大值</span>。", maximum = 1 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "19373B006AAA84950010D09E94B9E1C4", name = "混合体", image = "TD2-UI-Y8S4-Amalgam-Icon.png", description = "被动加成：<span class=\"sd-emphasis\">+<b>30</b>%</span> 危害防护。<br><br>对抗强化：启动需 <span class=\"sd-emphasis\"><b>500 ÷ 14 ≈ 35.71</b> 秒</span>，生效后持续 <span class=\"sd-emphasis\"><b>40</b> 秒</span>。生效期间，命中时有 <span class=\"sd-emphasis\"><b>25</b>% 几率</span>施加一种随机状态效果（燃烧、电击、混乱或流血），冷却时间 <span class=\"sd-emphasis\"><b>8</b> 秒</span>。<br><br>对抗强化启动期间，对敌人高亮显示的弱点造成足够伤害即可取消该对抗强化，并将当前数值储存为一种频率模式。若频率模式矩阵已满，新数值会覆盖数值最低的频率模式槽位。", maximum = 1 },
                { uid = "19373B006AAA84AE0010D276D2CCFE9F", name = "异常", image = "TD2-UI-Y8S4-Anomaly-Icon.png", description = "被动加成：受到的伤害降低 <span class=\"sd-emphasis\"><b>30</b>%</span>，但受到手雷、机枪塔和技能的伤害提高 <span class=\"sd-emphasis\"><b>20</b>%</span>。<br><br>对抗强化：充能需 <span class=\"sd-emphasis\"><b>500 ÷ 17 ≈ 29.41</b> 秒</span>，生效后持续 <span class=\"sd-emphasis\"><b>60</b> 秒</span>。生效期间，手雷、机枪塔和技能造成的伤害会为该敌人及其 <span class=\"sd-emphasis\"><b>35</b> 米</span>内的友军修复装甲并恢复生命值，数值相当于所造成伤害的 <span class=\"sd-emphasis\"><b>200</b>%</span>。恢复的装甲和生命值不会超过其上限。<br><br>对抗强化充能期间，对敌人高亮显示的弱点造成足够伤害即可取消该对抗强化，并将当前数值储存为一种频率模式。若频率模式矩阵已满，新数值会覆盖数值最低的频率模式槽位。", maximum = 1 },
                { uid = "19373B006AAA839E0010C9269C5D81B3", name = "回响", image = "TD2-UI-Y8S4-Echo-Icon.png", description = "被动加成：<span class=\"sd-emphasis\">+<b>15</b>%</span> 射速，<span class=\"sd-emphasis\">+<b>15</b>%</span> 准确度。<br><br>对抗强化：充能需 <span class=\"sd-emphasis\"><b>500 ÷ 15 ≈ 33.33</b> 秒</span>，生效后持续 <span class=\"sd-emphasis\"><b>20</b> 秒</span>。生效期间，命中时有 <span class=\"sd-emphasis\"><b>80</b>%</span> 几率造成 <span class=\"sd-emphasis\"><b>200</b>% 伤害</span>。<br><br>对抗强化充能期间，对敌人高亮显示的弱点造成足够伤害即可取消该对抗强化，并将当前数值储存为一种频率模式。若频率模式矩阵已满，新数值会覆盖数值最低的频率模式槽位。", maximum = 1 },
                { uid = "19373B006AA94A3F0003E4EE54C54FA3", name = "量子", image = "TD2-UI-Y8S4-Quantum-Icon.png", description = "被动加成：<span class=\"sd-emphasis\">+<b>20</b>%</span> 增强武器伤害。<br><br>对抗强化：充能需 <span class=\"sd-emphasis\"><b>500 ÷ 13 ≈ 38.46</b> 秒</span>，生效后持续 <span class=\"sd-emphasis\"><b>20</b> 秒</span>。生效期间，受到伤害时有 <span class=\"sd-emphasis\"><b>50</b>%</span> 几率获得 <span class=\"sd-emphasis\"><b>40</b>% 伤害抗性</span>，持续 <span class=\"sd-emphasis\"><b>4</b> 秒</span>。该效果生效期间无法刷新。<br><br>对抗强化充能期间，对敌人高亮显示的弱点造成足够伤害即可取消该对抗强化，并将当前数值储存为一种频率模式。若频率模式矩阵已满，新数值会覆盖数值最低的频率模式槽位。", maximum = 1 },
            },
        },
    },
    ranges = {
        {
            { name = "射速", low = "2", high = "6" },
            { name = "击杀时回复装甲", low = "5", high = "10" },
        },
        {
            { name = "技能伤害", low = "5", high = "10" },
            { name = "技能修复", low = "5", high = "25" },
        },
        {
            { name = "对精英的防御", low = "2", high = "6" },
            { name = "武器控制力", low = "2", high = "10" },
        },
        {
            { name = "技能加速", low = "10", high = "20" },
            { name = "状态效果", low = "6", high = "12" },
        },
        {
            { name = "危害防护", low = "4", high = "20" },
            { name = "强化效率", low = "4", high = "20" },
        },
    },
}
