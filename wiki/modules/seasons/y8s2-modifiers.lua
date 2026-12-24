return {
    sheet = { file = "TD2-UI-Y8S2-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "EACD811D69E08E840003D0FF5C06AB40", name = "清理街道", cell = 0, description = "在剧毒暗区中收集<span class=\"sd-emphasis\">样本罐</span>。将其交付至研究工作台处，便可提升<span class=\"sd-emphasis\">样本数量</span>并获得高级弹药层数。<br><br>随着样本数量的提升，<span class=\"sd-emphasis\">高级弹药</span>也会提供更多加成。<span class=\"sd-emphasis\">重新装填武器时</span>，会消耗一层高级弹药。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                {
                    uid = "205305C869D4FFF400039503BE0856D7",
                    name = "不可战胜",
                    cell = 1,
                    description = "激活时，<span class=\"sd-emphasis\">完全修复</span>你的装甲。<br><br>你在<span class=\"sd-emphasis\"> <b>20</b> </span>秒内，获得对所有伤害来源的<span class=\"sd-emphasis\"> 99% </span>减伤，且在面前 <span class=\"sd-emphasis\"><b>50</b></span> 米内存在敌人时，获得以下加成：<br>- 你的移动速度提升 <span class=\"sd-emphasis\"><b>20</b>%</span><br>- 不可战胜效果结束前，你的<span class=\"sd-emphasis\">每次击杀获得 <b>25</b>% 额外装甲</span><br>- 你对<span class=\"sd-emphasis\">掩体外目标造成 <b>10</b>% 伤害</span><br><br>不可战胜效果结束时，你立即受到不可战胜减伤生效期间，本应受到全额伤害的<span class=\"sd-emphasis\"> <b>100</b>%</span>。<br><br>冷却时间：<span class=\"sd-emphasis\"><b data-levels=\"150 100 100\">150 / 100 / 100</b></span> 秒。",
                    maximum = 3,
                    stage = 2,
                    effects = {
                        { level = 2, text = "冷却时间降低至 <span class=\"sd-emphasis\"><b>100</b></span> 秒。" },
                        { level = 3, text = "涌动所需的样本罐数量降低至 <span class=\"sd-emphasis\"><b>2</b></span>。" },
                    },
                    surge = "不可战胜会在激活时自动消耗<span class=\"sd-emphasis\"> <b data-levels=\"3 3 2\">3 / 3 / 2</b> 个样本罐</span>，来提升其效果：<br><br>- <span class=\"sd-emphasis\">击杀时的加成装甲</span>提升至 <span class=\"sd-emphasis\"><b>35</b>%</span>，且加成装甲在不可战胜效果结束后会保留 <span class=\"sd-emphasis\"><b>60</b></span> 秒<br>- 对<span class=\"sd-emphasis\">掩体外目标的伤害</span>提升至 <span class=\"sd-emphasis\"><b>25</b>%</span><br>- 在不可战胜效果结束后，你只会受到 <span class=\"sd-emphasis\"><b>80</b>%</span> 的伤害<br>- 位于剧毒暗区时，激活后可以使毒性降低 <span class=\"sd-emphasis\"><b>50</b></span>。",
                },
                {
                    uid = "205305C869D4FFD4000394F7223A89EE",
                    name = "气息",
                    cell = 2,
                    description = "武器切换速度提升 <span class=\"sd-emphasis\"><b>50</b>%</span>，持续 <span class=\"sd-emphasis\"><b data-levels=\"40 60 60\">40 / 60 / 60</b></span> 秒。使用武器击杀时，根据所用<span class=\"sd-emphasis\">武器的类型</span>获得三种<span class=\"sd-emphasis\">叠加增益</span>之一。<br><br>- <span class=\"sd-emphasis\">吸气</span>（精确射手步枪、步枪或手枪）：每层<span class=\"sd-emphasis\"> <b>5</b>% 爆头伤害</span>和<span class=\"sd-emphasis\"> <b>2.5</b>% 精准度</span><br>- <span class=\"sd-emphasis\">稳住</span>（突击步枪或轻机枪）：每层<span class=\"sd-emphasis\"> <b>2</b>% 暴击率</span>和 <span class=\"sd-emphasis\"><b>2.5</b>% 稳定度</span><br>- <span class=\"sd-emphasis\">呼气</span>（霰弹枪或冲锋枪）：每层<span class=\"sd-emphasis\"> <b>3</b>% 暴击伤害</span>和<span class=\"sd-emphasis\"> <b>2.5</b>% 换弹速度</span><br><br>每种增益最多能叠加<span class=\"sd-emphasis\"> <b>12</b> 层</span>，每次击杀会使相应增益层数提升 <span class=\"sd-emphasis\"><b>4</b></span>。<br><br>冷却：<span class=\"sd-emphasis\"><b>180</b></span> 秒。",
                    maximum = 3,
                    stage = 2,
                    effects = {
                        { level = 2, text = "持续时间提升至 <span class=\"sd-emphasis\"><b>60</b></span> 秒。" },
                        { level = 3, text = "涌动所需的样本罐数量降低至 <span class=\"sd-emphasis\"><b>2</b></span>。" },
                    },
                    surge = "气息会在激活时自动消耗<span class=\"sd-emphasis\"> <b data-levels=\"3 3 2\">3 / 3 / 2</b> 个样本罐</span>，来提升其效果：<br><br>- 最大叠加层数提升至 <span class=\"sd-emphasis\"><b>20</b></span><br>- <span class=\"sd-emphasis\">吸气</span>：爆头击杀能够获得 <span class=\"sd-emphasis\"><b>3</b></span> 层<br>- <span class=\"sd-emphasis\">稳住</span>：在上一次击杀后的 <span class=\"sd-emphasis\"><b>5</b></span> 秒内，再次击杀可以获得 <span class=\"sd-emphasis\"><b>3</b></span> 层<br>- <span class=\"sd-emphasis\">呼气</span>：击杀 <span class=\"sd-emphasis\"><b>10</b> 米</span>内的目标时，获得 <span class=\"sd-emphasis\"><b>3</b></span> 层<br>- 位于剧毒暗区时，激活后可以使毒性降低 <span class=\"sd-emphasis\"><b>50</b></span>。",
                },
                {
                    uid = "205305C869D4FFA6000394EBA35C6141",
                    name = "间接体验",
                    cell = 3,
                    description = "激活后，你周围<span class=\"sd-emphasis\"> <b data-levels=\"15 25 25\">15 / 25 / 25</b> 米</span>范围内的敌人和盟友分别获得层数效果，持续时间为下<span class=\"sd-emphasis\"> <b>35</b> 秒</span>：<br><br>- 每层使盟友获得<span class=\"sd-emphasis\"> <b>20</b>% </span>装甲修复<br>- 每层使敌人受到 <span class=\"sd-emphasis\"><b>20</b>%</span> 增强技能伤害<br><br>效果层数为间接体验激活时，范围内的<span class=\"sd-emphasis\">盟友和敌人</span>总量。<br><br>你还会获得<span class=\"sd-emphasis\"> <b>20</b>% 技能效率</span>，持续<span class=\"sd-emphasis\"> <b>35</b> 秒</span>。<br><br>冷却时间：<span class=\"sd-emphasis\"><b>120</b> </span>秒。",
                    maximum = 3,
                    stage = 2,
                    effects = {
                        { level = 2, text = "以你为中心的作用半径提升至 <span class=\"sd-emphasis\"><b>25</b></span> 米，且适用的主动技能半径提升至 <span class=\"sd-emphasis\"><b>15</b></span> 米。" },
                        { level = 3, text = "涌动所需的样本罐数量降低至 <span class=\"sd-emphasis\"><b>2</b></span>。" },
                    },
                    surge = "间接体验会在激活时自动消耗<span class=\"sd-emphasis\"> <b data-levels=\"3 3 2\">3 / 3 / 2</b> 个样本罐</span>，来提升其效果：<br><br>- <span class=\"sd-emphasis\">技能效率</span>在间接体验激活期间提升至 <span class=\"sd-emphasis\"><b>40</b>%</span><br>- 位于你<span class=\"sd-emphasis\">主动技能</span> <span class=\"sd-emphasis\"><b data-levels=\"10 15 15\">10 / 15 / 15</b></span> 米内的盟友和敌人也会受到间接体验影响，并会计入总叠加层数<br>- 位于剧毒暗区时，激活后可以使毒性降低 <span class=\"sd-emphasis\"><b>50</b></span>。",
                },
            },
        },
        {
            title = "被动改装 · 抗性",
            items = {
                { uid = "EACD811D69E76F480003D4A173021C5C", name = "星与焰", cell = 7, description = "状态效果提升 <span class=\"sd-emphasis\"><b>30</b>%</span>。<br>在剧毒暗区时，每拥有 <span class=\"sd-emphasis\"><b>10</b>%</span> 状态效果，则武器伤害提升 <span class=\"sd-emphasis\"><b>2</b>%</span>。", maximum = 1, stage = 5 },
                { uid = "EACD811D69E9CAD7000E122E593FCA01", name = "沙与石", cell = 8, description = "危害防护提升<span class=\"sd-emphasis\"> <b>30</b>%</span>。<br>在剧毒暗区时，每拥有 <span class=\"sd-emphasis\"><b>10</b>%</span> 危害防护，则装甲提升 <span class=\"sd-emphasis\"><b>50000</b></span>。", maximum = 1, stage = 3 },
                { uid = "19373B0069F1C2850003D493F84E4E53", name = "接种", cell = 10, description = "所有来源的毒性累积降低 <span class=\"sd-emphasis\"><b>50</b>%</span>。", maximum = 1, stage = 3 },
            },
        },
        {
            title = "被动改装 · 攻击",
            items = {
                { uid = "C541AEEB69EB36670003D5247672A5B2", name = "传染", cell = 9, description = "自身获得感染效果。当敌人位于<span class=\"sd-emphasis\"> <b>10</b> 米内</span>时，会将其传染。当受感染的敌人死亡时，感染效果将会转移至<span class=\"sd-emphasis\"> <b>15</b> 米</span>内的最近敌人。如果无人可以继续传染，则会返回到你身上。<br>感染不会对你造成影响，但被感染的敌人受到所有来源的伤害会<span class=\"sd-emphasis\">提升 <b>40</b>%</span>。", maximum = 1, stage = 5 },
                { uid = "19373B0069F20A4A0003CF55EB54AD7B", name = "毒蛇之咬", cell = 11, description = "每 <span class=\"sd-emphasis\"><b>4</b></span> 次击杀后，在 <b>8</b> 秒内射出的所有子弹会施加<span class=\"sd-emphasis\">持续 <b>2</b> 秒的中毒</span>。", maximum = 1, stage = 4 },
                { uid = "C541AEEB69F1FB600003D4A691CB97BF", name = "非友军误伤", cell = 12, description = "射击鬣狗护盾时子弹会产生偏转，对目标<span class=\"sd-emphasis\"> <b>10</b> 米</span>范围内的每位敌人造成原本伤害的 <span class=\"sd-emphasis\"><b>60</b>%</span>。", maximum = 1, stage = 4 },
            },
        },
        {
            title = "被动改装 · 配件",
            items = {
                { uid = "C541AEEB69F219E10003D4BE6EB54618", name = "弹药绑带", cell = 13, description = "高级弹药的最大容量提升 <span class=\"sd-emphasis\"><b>200</b></span>。卸下弹药绑带后，会失去所有超出常规容量的高级弹药。", maximum = 1, stage = 4 },
                { uid = "C541AEEB69F9DDBB0003D2427D8515D3", name = "免疫反应", cell = 14, description = "使用装甲包后，你受到的<span class=\"sd-emphasis\">伤害降低 <b>20</b>%</span>，持续<span class=\"sd-emphasis\"> <b>30</b> 秒</span>。<br>在剧毒暗区时，在此持续时间内，<span class=\"sd-emphasis\">不会受到负面毒性效果的影响</span>。（毒性条仍然会正常累积。）", maximum = 1, stage = 3 },
                { uid = "C541AEEB69F9E8C70003D9FB37FC00E6", name = "涌动驱力", cell = 15, description = "激活任意主动改装涌动效果的消耗减少<span class=\"sd-emphasis\"> <b>1</b> 样本罐</span>。<br>在剧毒暗区时，此消耗额外降低<span class=\"sd-emphasis\"> <b>1</b></span>。", maximum = 1, stage = 5 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "C541AEEB69D7B6AB0013127508254E81", name = "瘟疫医生", cell = 4, description = "拥有瘟疫医生效果的敌人及其 <span class=\"sd-emphasis\"><b>16</b> 米</span>内的盟友会以<span class=\"sd-emphasis\">每秒 <b>15</b>% 生命值</span>的速率进行恢复，但对自身或其他拥有瘟疫医生效果的敌人无效。<br>在剧毒暗区时，你在其生效范围内会以<span class=\"sd-emphasis\">每秒 <b>2</b> </span>的速率积累毒性。", maximum = 1 },
                { uid = "C541AEEB69DF3C9000037E038A9318E2", name = "催眠药剂", cell = 5, description = "被拥有催眠药剂的敌人伤害后，你会陷入昏昏欲睡状态，持续<span class=\"sd-emphasis\"> <b>20</b> 秒</span>。昏昏欲睡状态下受到任何其他伤害时，有<span class=\"sd-emphasis\"> <b>20</b>% </span>几率<span class=\"sd-emphasis\">混乱</span>，持续<span class=\"sd-emphasis\"> <b>3</b> 秒</span>。击杀带有催眠药剂的敌人会移除昏昏欲睡状态。<br>在剧毒暗区时，被拥有催眠药剂的敌人伤害会使毒性提升<span class=\"sd-emphasis\"> <b>20</b></span>。", maximum = 1 },
                { uid = "C541AEEB69E0831700037E1183693E7E", name = "双重狂想", cell = 6, description = "拥有双重狂想效果的敌人在首次造成或受到伤害后，每秒<span class=\"sd-emphasis\"> +<b>20</b>% 伤害</span>，最高 <span class=\"sd-emphasis\">+<b>100</b>%</span>。如果在加成达到最大后才被击杀，则双重狂想效果会转移至最近的敌人身上。<br>在剧毒暗区时，拥有双重狂想的敌人死亡和转移效果后，若你位于其 <span class=\"sd-emphasis\"><b>20</b> 米</span>内，则会使你身上的毒性提升<span class=\"sd-emphasis\"> <b>50</b></span>。", maximum = 1 },
            },
        },
    },
}
