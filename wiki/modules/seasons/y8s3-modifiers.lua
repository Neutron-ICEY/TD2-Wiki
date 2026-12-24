return {
    sheet = { file = "TD2-UI-Y8S3-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "205305C86A3A86D20003EB8CE2D04A20", name = "抗压", cell = 0, description = "用各种方式消灭敌人都可以积累<span class=\"sd-emphasis\">压力</span>，填充<span class=\"sd-emphasis\">量表</span>，且在超过一定阈值后获得逐步增强的属性加成并<span class=\"sd-emphasis\">解锁主动改装的运用</span>。<br>在战斗中，若<span class=\"sd-emphasis\">在开阔地停留</span>太久会使压力量表<span class=\"sd-emphasis\">衰减</span>。在战斗时停留在<span class=\"sd-emphasis\">掩体</span>中或掩体间移动可以<span class=\"sd-emphasis\">避免衰减</span>。<br><span class=\"sd-emphasis\">消灭敌人</span>也会暂时停止衰减。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                {
                    uid = "19373B006A4CF1290003F92DB3498C42",
                    name = "烈焰光环",
                    cell = 4,
                    description = "激活期间，获得<span class=\"sd-emphasis\">冲刺时会增强</span>的<span class=\"sd-emphasis\">伤害抗性</span>增益。<br>附近敌人首次进入效果范围时，会被施加<span class=\"sd-emphasis\">燃烧状态效果</span>。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "持续时间",
                            values = { "30", "30", "30", "40", "40" },
                            unit = "秒",
                        },
                        {
                            name = "压力量表阈值",
                            values = { "90", "90", "90", "90", "85" },
                            unit = "%",
                        },
                        {
                            name = "伤害抗性",
                            values = { "25", "35", "45", "55", "65" },
                            unit = "%",
                        },
                        {
                            name = "冲刺伤害抗性",
                            values = { "35", "35", "35", "35", "35" },
                            unit = "%",
                        },
                        {
                            name = "燃烧范围",
                            values = { "5", "7", "7", "8", "10" },
                            unit = "米",
                        },
                        {
                            name = "燃烧持续时间",
                            values = { "4", "4", "5", "5", "6" },
                            unit = "秒",
                        },
                    },
                },
                {
                    uid = "19373B006A55F93D0003D166547B5778",
                    name = "间接燃烧",
                    cell = 5,
                    description = "<span class=\"sd-emphasis\">爆头</span>命中<span class=\"sd-emphasis\">燃烧</span>的敌人时，会对其<span class=\"sd-emphasis\">一定范围内的所有敌人</span>施加燃烧效果。<br>燃烧伤害在改装生效期间<span class=\"sd-emphasis\">降低</span>。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "持续时间",
                            values = { "45", "45", "45", "60", "60" },
                            unit = "秒",
                        },
                        {
                            name = "压力量表阈值",
                            values = { "90", "90", "90", "90", "85" },
                            unit = "%",
                        },
                        {
                            name = "燃烧范围",
                            values = { "10", "12", "12", "14", "20" },
                            unit = "米",
                        },
                        {
                            name = "燃烧持续时间",
                            values = { "2", "2", "3", "3", "4" },
                            unit = "秒",
                        },
                        {
                            name = "燃烧伤害",
                            values = { "50", "40", "30", "20", "10" },
                            unit = "%",
                        },
                    },
                },
                {
                    uid = "19373B006A573A2500124DB8A781DA79",
                    name = "签署、保护、送达",
                    cell = 6,
                    description = "激活期间，<span class=\"sd-emphasis\">特有武器射程</span>和<span class=\"sd-emphasis\">伤害</span>均获得提升，且获得<span class=\"sd-emphasis\">护盾生命值</span>和<span class=\"sd-emphasis\">护盾主动回复</span>。<br>用<span class=\"sd-emphasis\">特有武器</span>或使用<span class=\"sd-emphasis\">护盾</span>期间击杀敌人时，能够不消耗储备弹药将弹匣填满。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "持续时间",
                            values = { "35", "35", "35", "45", "45" },
                            unit = "秒",
                        },
                        {
                            name = "压力量表阈值",
                            values = { "90", "90", "90", "90", "85" },
                            unit = "%",
                        },
                        {
                            name = "特有武器射程",
                            values = { "5", "10", "10", "15", "25" },
                            unit = "%",
                        },
                        {
                            name = "特有武器伤害",
                            values = { "20", "30", "30", "40", "50" },
                            unit = "%",
                        },
                        {
                            name = "护盾生命值",
                            values = { "200", "200", "300", "300", "500" },
                            unit = "%",
                        },
                        {
                            name = "护盾主动回复",
                            values = { "50", "50", "75", "75", "150" },
                            unit = "%",
                        },
                    },
                },
            },
        },
        {
            title = "被动改装 · 工具",
            items = {
                { uid = "EACD811D6A3D13DC0003E2C9858354A4", name = "全新模块", cell = 7, description = "<span class=\"sd-emphasis\">K8 激流火焰喷射器</span>的全面改进型号。<br>对具名敌人造成<span class=\"sd-emphasis\"> +100% </span>伤害<br>射速<span class=\"sd-emphasis\"> -50%</span><br>散布<span class=\"sd-emphasis\"> -<b>50</b>%</span><br>范围<span class=\"sd-emphasis\"> +<b>100</b>%</span><br>装备速度<span class=\"sd-emphasis\"> +<b>25</b>%</span><br>拾取专长弹药时，数量<span class=\"sd-emphasis\">翻倍</span>。", maximum = 1 },
                { uid = "C541AEEB6A4CA018000381009087C7C7", name = "模块护板", cell = 8, description = "使用装甲包还会提供 <span class=\"sd-emphasis\">+<b>100</b>% 额外装甲</span>，持续<span class=\"sd-emphasis\"> <b>40</b> 秒</span>。<br><br>快捷使用装甲包能获得 <span class=\"sd-emphasis\">+<b>25</b>% 额外装甲</span>，持续<span class=\"sd-emphasis\"> <b>20</b> 秒</span>。<br><br>两种行动也能提供<span class=\"sd-emphasis\"> +<b>400</b>% 主动护盾回复</span>和<span class=\"sd-emphasis\"> +<b>200</b>% 收起武器护盾回复</span>，持续<span class=\"sd-emphasis\"> <b>20</b> 秒</span>。", maximum = 1 },
                { uid = "EACD811D6A56005C0006D7A1811F8C89", name = "微波线圈", cell = 21, description = "最多<span class=\"sd-emphasis\"> <b>4</b> 名</span>受到<span class=\"sd-emphasis\">脉冲</span>影响的敌人有<span class=\"sd-emphasis\"> <b>30</b>% 几率</span>受到<span class=\"sd-emphasis\">燃烧</span>效果。<br>每名影响到的敌人提供<span class=\"sd-emphasis\"> <b>3</b>% 压力加成</span>。", maximum = 1 },
                { uid = "EACD811D6A4FB6E7000ED369C20EF7B2", name = "后燃催化", cell = 22, description = "击杀一名燃烧中的敌人后，获得<span class=\"sd-emphasis\"> +<b>20</b>% 移动速度</span>，持续<span class=\"sd-emphasis\"> <b>30</b> 秒。</span>", maximum = 1 },
                { uid = "EACD811D6A5642C600037AB4C4D32602", name = "以火攻火", cell = 23, description = "在战斗中受到燃烧效果影响时，燃烧伤害提升<span class=\"sd-emphasis\"> +<b>50</b>%</span>，持续<span class=\"sd-emphasis\"> <b>30</b> 秒</span>。", maximum = 1 },
                { uid = "EACD811D6A5790290003EF2521872973", name = "火种", cell = 24, description = "震荡、闪光和集束手雷获得<span class=\"sd-emphasis\"> +<b>100</b>% 有效半径</span>，且能对爆炸范围内的敌人施加持续<span class=\"sd-emphasis\"> <b>2</b> 秒的燃烧效果</span>。", maximum = 1, stage = 2 },
                { uid = "04B83DF56A5A37C4000B4CF689615C08", name = "火石与钢铁", cell = 25, description = "在你的<span class=\"sd-emphasis\">技能</span>正在对敌人造成伤害时向其射击会<span class=\"sd-emphasis\">使其燃烧</span>。冷却：<span class=\"sd-emphasis\"><b>12</b> </span>秒。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 压力",
            items = {
                { uid = "04B83DF56A50AC5400038254E581B858", name = "量表调节器", cell = 9, description = "每次<span class=\"sd-emphasis\">填充压力量表时</span>都会产生额外<span class=\"sd-emphasis\"> <b>10</b>% </span>的量表生成值。", maximum = 1, stage = 2 },
                { uid = "04B83DF56A4FA04C000382693EE3F525", name = "节流阀", cell = 10, description = "每次行动可以获取的压力量 <span class=\"sd-emphasis\">+<b>25</b>%</span>，但衰减加速 <span class=\"sd-emphasis\"><b>50</b>%</span>。", maximum = 1, stage = 2 },
                { uid = "04B83DF56A4FA5580005E891BB412EEE", name = "通量稳定器", cell = 11, description = "压力量表的<span class=\"sd-emphasis\">衰减</span>产生速率<span class=\"sd-emphasis\">降低 <b>25</b>%</span>。", maximum = 1 },
                { uid = "C541AEEB6A5740B20003D34C75E02D93", name = "新配方：贝塔", cell = 12, description = "压力量表的基础加成从<span class=\"sd-emphasis\">状态效果</span>变为<span class=\"sd-emphasis\">特有武器伤害</span>。<br>若与<span class=\"sd-emphasis\">新配方：伽马</span>同时装备，则两者均会失效。", maximum = 1 },
                { uid = "C541AEEB6A5740D70003D34EA5CBB65B", name = "新配方：伽马", cell = 13, description = "压力量表的基础加成从<span class=\"sd-emphasis\">状态效果</span>变为<span class=\"sd-emphasis\">危害防护</span>。<br>若与<span class=\"sd-emphasis\">新配方：贝塔</span>同时装备，则两者均会失效。", maximum = 1 },
                { uid = "C541AEEB6A578DC8000C071C6C4C8B0A", name = "真空密封", cell = 14, description = "压力量表<span class=\"sd-emphasis\">不再衰减</span>。所有行动的压力量表获取量减少<span class=\"sd-emphasis\"> <b>50</b>%。</span>", maximum = 1 },
                { uid = "04B83DF56A50AD9A0003825651C1B316", name = "压力控制", cell = 15, description = "压力量表的衰减产生速率<span class=\"sd-emphasis\">降低 <b>50</b>%</span>，但所有行动的压力量表获取量都减少 <span class=\"sd-emphasis\"><b>20</b>%</span>。", maximum = 1 },
                { uid = "04B83DF56A50B0BD0003825E377D086C", name = "质量认证", cell = 16, description = "压力量表<span class=\"sd-emphasis\">衰减</span>的启动时间延后。", maximum = 1, stage = 2 },
                { uid = "04B83DF56A50AE8A00038258EE060E1C", name = "延迟通风", cell = 17, description = "压力量表效果的阈值变为：<span class=\"sd-emphasis\"><b>0</b>%</span> - <span class=\"sd-emphasis\"><b>20</b>%</span> - <span class=\"sd-emphasis\"><b>50</b>%</span> - <span class=\"sd-emphasis\"><b>80</b>%</span>。<br>主动改装可以在比正常阈值低 <span class=\"sd-emphasis\"><b>10</b>%</span> 的情况下使用。", maximum = 1, stage = 2 },
                { uid = "04B83DF56A50AF460003825AF0B7CB26", name = "阀门泄漏", cell = 18, description = "压力量表不会再因停留在掩体中或掩体间移动而<span class=\"sd-emphasis\">停止衰减</span>。<br>所有行动获得的压力量表数值提升 <span class=\"sd-emphasis\">+<b>50</b>%</span>。<br>无论装备了何种被动改装，主动改装只能在超过<span class=\"sd-emphasis\"> 95% 压力</span>时激活。<br>战斗外仍会停止衰减。", maximum = 1 },
                { uid = "C541AEEB6A58CCD50003833A3C009A5E", name = "成王败寇", cell = 19, description = "量表加成若低于 <span class=\"sd-emphasis\"><b>80</b>%</span>，则降低为 <span class=\"sd-emphasis\">0</span>。<br>量表加成若高于 <span class=\"sd-emphasis\"><b>80</b>%</span>，则提升为<span class=\"sd-emphasis\">其数值的 <b>25</b>%</span>。<br>若与<span class=\"sd-emphasis\">平稳启动</span>同时装备，则两者均会失效。", maximum = 1 },
                { uid = "C541AEEB6A58CD5E000383414204D517", name = "平稳启动", cell = 20, description = "量表加成若高于 <span class=\"sd-emphasis\"><b>80</b>%</span>，则降低为 <span class=\"sd-emphasis\">0</span>。<br>量表加成若低于 <span class=\"sd-emphasis\"><b>80</b>%</span>，则提升为<span class=\"sd-emphasis\">其数值的 <b>50</b>%</span>。<br>若与<span class=\"sd-emphasis\">成王败寇</span>同时装备，则两者均会失效。", maximum = 1 },
                { uid = "EACD811D6A57709D00037AE958A6D1DA", name = "储备罐", cell = 26, description = "使用主动改装后，压力量表会重置为 <span class=\"sd-emphasis\"><b>30</b>%</span>，而非原本的 0%。", maximum = 1 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "C541AEEB6A3A40290003EE6459634D63", name = "疲惫气场", cell = 1, description = "与此敌人的距离小于<span class=\"sd-emphasis\"> <b>5</b> 米</span>时，自身每秒损失<span class=\"sd-emphasis\"> <b>10</b>% </span>弹匣和 <span class=\"sd-emphasis\"><b>1</b>%</span> 量表。<br><span class=\"sd-emphasis\">对敌人施加燃烧</span>能够永久移除敌人拥有的此种改装，并恢复损失的压力。", maximum = 1 },
                { uid = "C541AEEB6A3A40480003EE65BBD02BC4", name = "阿喀琉斯之愈", cell = 2, description = "<span class=\"sd-emphasis\">击破</span>此敌人的任意<span class=\"sd-emphasis\">弱点</span>或<span class=\"sd-emphasis\">装甲部位</span>后，其会<span class=\"sd-emphasis\">治疗自身 <b>50</b>% </span>且同时作用于所有<span class=\"sd-emphasis\"> <b>10</b> 米内的盟友</span>。<br>破坏的每个弱点/装甲部位都会使你损失<span class=\"sd-emphasis\"> <b>5</b>% </span>压力量表。<br><span class=\"sd-emphasis\">对敌人施加燃烧</span>能够永久移除敌人拥有的此种改装和敌人的任何过量治疗效果，并恢复损失的压力。", maximum = 1 },
                { uid = "C541AEEB6A3A40660003EE66F44B8897", name = "千刀万剐", cell = 3, description = "此敌人每次<span class=\"sd-emphasis\">命中你</span>时，都会使你失去<span class=\"sd-emphasis\"> <b>1</b>%</span> 压力量表，并获得一层 <span class=\"sd-emphasis\"><b>0.5</b>%</span> 输出伤害降低减益效果，持续<span class=\"sd-emphasis\"> <b>15</b> 秒</span>，且会在受到后续攻击时刷新。<br><span class=\"sd-emphasis\">对敌人施加燃烧</span>能够永久移除敌人拥有的此种效果，并恢复损失的压力。", maximum = 1 },
            },
        },
    },
}
