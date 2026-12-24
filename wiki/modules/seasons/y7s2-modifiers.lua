return {
    sheet = { file = "TD2-UI-Y7S2-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "C487423D685D45470014A241066125FF", name = "分而治之", cell = 0, description = "从当前地图上的每个<span class=\"sd-emphasis\">争夺中的具名区域</span>获得<span class=\"sd-emphasis\">射速</span>加成，最多<span class=\"sd-emphasis\"> +<b>30</b>% 射速</span>。从每个<span class=\"sd-emphasis\">完全受国土战略局控制的具名区域</span>获得<span class=\"sd-emphasis\">射速</span>和<span class=\"sd-emphasis\">武器伤害</span>加成，最多<span class=\"sd-emphasis\"> +<b>30</b>% 射速</span>且<span class=\"sd-emphasis\"> +<b>30</b>% 武器伤害</span>。<br> <br>具名区域总数 - <span class=\"sd-emphasis\"><b>0</b> </span><br>争夺中的具名区域 - <span class=\"sd-emphasis\"><b>0</b> </span><br>国土战略局控制的具名区域 - <span class=\"sd-emphasis\"><b>0</b></span><br>当前射速加成 - <span class=\"sd-emphasis\">+<b>0</b>%</span><br>当前伤害加成 - <span class=\"sd-emphasis\">+<b>0</b>%</span><br><br>即便地图的具名区域总数不同，最大加成也会保持一致，而每个具名区域的加成则会根据情况进行相应调整。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                {
                    uid = "C487423D684948250003706E59C6749C",
                    name = "添砖加瓦",
                    cell = 1,
                    description = "剥离自身的所有<span class=\"sd-emphasis\">装甲</span>。<br><br>此改装生效期间，自身无法<span class=\"sd-emphasis\">开镜瞄准</span>或是<span class=\"sd-emphasis\">修复装甲</span>。<br>但与此同时，每次成功命中敌人都可以获得一层<span class=\"sd-emphasis\">武器伤害</span>加成并恢复<span class=\"sd-emphasis\"> 1% 生命值</span>。<br><br>同时获得<span class=\"sd-emphasis\">生命值</span>、<span class=\"sd-emphasis\">换弹速度</span>以及<span class=\"sd-emphasis\">移动速度</span>加成，详情参见下表。<br><br>在装备此改装时击杀敌人，或者完成对鬣狗的报复行动，便可将其升级。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "生命值",
                            values = { "1500", "1600", "1700", "1800", "1900" },
                            unit = "%",
                        },
                        {
                            name = "伤害/层",
                            values = { "0.6", "0.7", "0.8", "0.9", "1" },
                            unit = "%",
                        },
                        {
                            name = "装弹速度",
                            values = { "50", "60", "70", "80", "90" },
                            unit = "%",
                        },
                        {
                            name = "移动速度",
                            values = { "12", "14", "16", "18", "20" },
                            unit = "%",
                        },
                        {
                            name = "持续时间",
                            values = { "20", "20", "20", "20", "20" },
                            unit = "秒",
                        },
                        {
                            name = "冷却时间",
                            values = { "30", "30", "30", "30", "20" },
                            unit = "秒",
                        },
                    },
                },
                {
                    uid = "9E75F5EF685BEEDD00078B4CF1F152E7",
                    name = "高端材料",
                    cell = 2,
                    description = "自身<span class=\"sd-emphasis\">技能</span>获得额外<span class=\"sd-emphasis\">技能分阶</span>，且自身<span class=\"sd-emphasis\">特有武器</span>对一般敌人的<span class=\"sd-emphasis\">武器伤害</span>增加，详情参见下表。<br>对抗具名敌人时，此加成变为 <span class=\"sd-emphasis\"><b>1.5</b></span> 倍。<br><br>除此之外，特有武器可以获得<span class=\"sd-emphasis\">射速</span>加成和<span class=\"sd-emphasis\">换弹速度</span>加成，且拥有<span class=\"sd-emphasis\">无限弹药</span>，详情参见下表。<br><br>用特有武器或技能击杀时会使改装持续时间增加 <span class=\"sd-emphasis\"><b>3</b></span> 秒。<br><br>在装备此改装时击杀敌人，或者完成对真实之子的报复行动，便可将其升级。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "特有武器伤害",
                            values = { "50", "60", "70", "80", "90" },
                            unit = "%",
                        },
                        {
                            name = "特有武器射速",
                            values = { "5", "10", "15", "20", "25" },
                            unit = "%",
                        },
                        {
                            name = "特有武器换弹",
                            values = { "10", "20", "30", "40", "50" },
                            unit = "%",
                        },
                        {
                            name = "技能分阶",
                            values = { "2", "3", "4", "5", "6" },
                            unit = "",
                        },
                        {
                            name = "持续时间",
                            values = { "45", "45", "55", "55", "55" },
                            unit = "秒",
                        },
                        {
                            name = "冷却时间",
                            values = { "60", "60", "60", "60", "50" },
                            unit = "秒",
                        },
                    },
                },
                {
                    uid = "9E75F5EF687789C70003BE6EE80DCE88",
                    name = "狂徒",
                    cell = 3,
                    description = "激活后，获得 <span class=\"sd-emphasis\"><b data-levels=\"15 15 20 20 20\">15 / 15 / 20 / 20 / 20</b></span> 层<span class=\"sd-emphasis\">狂徒</span>效果，每层都可以强化<span class=\"sd-emphasis\">武器伤害</span>和<span class=\"sd-emphasis\">伤害减免</span>，详见下表。<br><b>10</b> 秒过后，开始每秒损失 <span class=\"sd-emphasis\">1</span> 层，且每过 <span class=\"sd-emphasis\"><b>10</b></span> 秒层数损失速度会有所提升。<br>消灭敌人能够恢复<span class=\"sd-emphasis\">狂徒</span>层数。<br><br>变为 0 层时，自身位置会爆发伤害性电磁脉冲，且自身<span class=\"sd-emphasis\">生命值变为 1 点</span>。<br>此爆炸每击中一名敌人都会恢复<span class=\"sd-emphasis\">装甲</span>和<span class=\"sd-emphasis\">生命值</span>，详见下表。<br><br>在装备此改装时击杀敌人，或者完成对流亡者的报复行动，便可将其升级。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "伤害抗性/层",
                            values = { "6", "7", "8", "9", "10" },
                            unit = "%",
                        },
                        {
                            name = "武器伤害/层",
                            values = { "3", "3.5", "4", "4.5", "5" },
                            unit = "%",
                        },
                        {
                            name = "初始层数",
                            values = { "15", "15", "20", "20", "20" },
                            unit = "",
                        },
                        {
                            name = "冷却时间",
                            values = { "60", "60", "60", "60", "50" },
                            unit = "秒",
                        },
                        {
                            name = "层/击杀",
                            values = { "3", "3", "3", "3", "5" },
                            unit = "",
                        },
                        {
                            name = "恢复/电磁脉冲命中",
                            values = { "20", "20", "30", "30", "30" },
                            unit = "%",
                        },
                    },
                },
                {
                    uid = "C487423D685AADC50003BC4418EAFE7A",
                    name = "笑一笑",
                    cell = 4,
                    description = "<span class=\"sd-emphasis\">致盲</span>前方锥形区域内的敌人，详情参见下表。<br>如果在持盾时触发此改装，则会增加致盲效果的射程和半径范围。<br>击杀<span class=\"sd-emphasis\">被致盲</span>的敌人会减少此改装的冷却时间。<br><br>在装备此改装时击杀敌人，或者完成对赖克斯帮的报复行动，便可将其升级。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "冷却时间",
                            values = { "40", "35", "30", "25", "20" },
                            unit = "秒",
                        },
                        {
                            name = "范围",
                            values = { "10", "15", "20", "25", "30" },
                            unit = "米",
                        },
                        {
                            name = "半径",
                            values = { "60", "70", "80", "90", "100" },
                            unit = "°",
                        },
                        {
                            name = "护盾作用范围",
                            values = { "20", "25", "30", "35", "40" },
                            unit = "米",
                        },
                        {
                            name = "护盾作用半径",
                            values = { "90", "100", "110", "120", "130" },
                            unit = "°",
                        },
                        {
                            name = "冷却缩减",
                            values = { "1", "1", "1", "1", "2" },
                            unit = "秒",
                        },
                    },
                },
                {
                    uid = "9E75F5EF686E125D000606F4B60FFFE6",
                    name = "净化烈焰",
                    cell = 5,
                    description = "使一定范围内的敌人<span class=\"sd-emphasis\">着火</span>。<br>激活此改装效果后，从每位着火的独特敌人处获得 <span class=\"sd-emphasis\">1</span> 层<span class=\"sd-emphasis\">净化烈焰</span>，能够对<span class=\"sd-emphasis\">燃烧</span>的敌人造成额外伤害，存在上限。<br><span class=\"sd-emphasis\"><b>2</b>+ 层</span>：当前每有一个<span class=\"sd-emphasis\">燃烧</span>的敌人，则每秒修复<span class=\"sd-emphasis\">装甲</span>。<br><span class=\"sd-emphasis\"><b>3</b>+ 层</span>：<span class=\"sd-emphasis\">暴击</span>能够对敌人施加<span class=\"sd-emphasis\">燃烧</span>。<br><br>在装备此改装时击杀敌人，或者完成对净化者的报复行动，便可将其升级。",
                    maximum = 5,
                    stage = 2,
                    stats = {
                        {
                            name = "伤害/层",
                            values = { "5", "5.5", "6", "6.5", "7" },
                            unit = "%",
                        },
                        {
                            name = "持续时间",
                            values = { "45", "45", "55", "55", "55" },
                            unit = "秒",
                        },
                        {
                            name = "冷却时间",
                            values = { "60", "60", "60", "60", "45" },
                            unit = "秒",
                        },
                        {
                            name = "爆炸半径",
                            values = { "15", "15", "15", "15", "20" },
                            unit = "米",
                        },
                        {
                            name = "最大层数",
                            values = { "5", "6", "7", "8", "10" },
                            unit = "",
                        },
                        {
                            name = "修复/秒",
                            values = { "10", "35", "60", "85", "110" },
                            unit = "%",
                        },
                    },
                },
            },
        },
        {
            title = "被动改装 · 通用",
            items = {
                { uid = "9E75F5EF6824A8260003C174CD688EE9", name = "垫脚石", cell = 6, description = "<span class=\"sd-emphasis\">爆头</span>击杀<span class=\"sd-emphasis\">突击兵</span>后，在自身弹匣中添加<span class=\"sd-emphasis\">空尖弹弹药</span>。<br><br><span class=\"sd-emphasis\">空尖弹弹药</span>能够增强 <span class=\"sd-emphasis\">20%</span> 武器伤害并在命中后施加<span class=\"sd-emphasis\">流血</span>效果。", maximum = 1 },
                { uid = "9E75F5EF684A97C700209C51648B0DE3", name = "毁灭", cell = 7, description = "摧毁自身 <span class=\"sd-emphasis\"><b>5</b></span> 米范围内的全部<span class=\"sd-emphasis\">手雷</span>。<span class=\"sd-emphasis\">冷却时间：<b>30</b></span> 秒。<br>冷却过程中，自身手雷的<span class=\"sd-emphasis\">作用半径</span>提升 <span class=\"sd-emphasis\">+<b>100</b>%</span>。", maximum = 1 },
                { uid = "9E75F5EF682C3D640003BF9DBCB11C72", name = "陷入危机", cell = 8, description = "位于<span class=\"sd-emphasis\">掩体内</span>时，自身对<span class=\"sd-emphasis\">狙击手</span>的<span class=\"sd-emphasis\">爆头伤害</span>提升 <span class=\"sd-emphasis\">+<b>100</b>%</span>。<br>如果击中掩体内的狙击手，则会使其强制离开掩体。", maximum = 1 },
                { uid = "9E75F5EF6825F9F10015BE3616DAA001", name = "鲁珀特之泪", cell = 9, description = "<span class=\"sd-emphasis\">破坏</span><span class=\"sd-emphasis\">肉盾</span>任意一块装甲板时，所有其他装甲板也会被摧毁。<br><br>产生此效果时，能够对<span class=\"sd-emphasis\">目标 <b>15</b> 米</span>范围内的敌人施加<span class=\"sd-emphasis\">流血</span>效果。", maximum = 1 },
                { uid = "9E75F5EF6825954C0003BF8A0F77FC92", name = "禁止入内", cell = 10, description = "向<span class=\"sd-emphasis\">猛击兵</span>射击时，能够在<span class=\"sd-emphasis\"> <b>10</b> 米范围内将其吓阻</span>。<br>产生此效果时，自身能够获得<span class=\"sd-emphasis\"> +<b>20</b>% 移动速度</span>加成，持续<span class=\"sd-emphasis\"> <b>10</b> </span>秒。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 势力",
            items = {
                { uid = "9E75F5EF6825CB6D0015B64F352CDC6C", name = "非友军误伤", cell = 11, description = "<span class=\"sd-emphasis\">Hyenas</span><br><br>射击<span class=\"sd-emphasis\">鬣狗护盾</span>时子弹会产生偏转，对目标<span class=\"sd-emphasis\"> <b>10</b> </span>米范围内的全部敌人造成原本伤害的<span class=\"sd-emphasis\"> <b>50</b>%</span>。", maximum = 1 },
                { uid = "9E75F5EF6825E6AD001ECCDF6E64D579", name = "流沙", cell = 12, description = "<span class=\"sd-emphasis\">真实之子</span><br><br>击破<span class=\"sd-emphasis\">制动兵的弱点</span>能够对目标<span class=\"sd-emphasis\"> <b>20</b> </span>米范围内的所有敌人施加<span class=\"sd-emphasis\">泡沫</span>。", maximum = 1 },
                { uid = "9E75F5EF6825FA740015BE37EE4716E3", name = "焦土政策", cell = 13, description = "<span class=\"sd-emphasis\">流亡者</span><br><br>破坏<span class=\"sd-emphasis\">灼烧兵的气罐</span>能够对目标<span class=\"sd-emphasis\"> <b>7</b> </span>米范围内的所有敌人施加<span class=\"sd-emphasis\">燃烧</span>，并使其燃烧至死。", maximum = 1 },
                { uid = "9E75F5EF6825FADE0015BE386CAE7548", name = "管理不当", cell = 14, description = "<span class=\"sd-emphasis\">赖克斯帮</span><br><br>将<span class=\"sd-emphasis\">领袖</span>击杀后，<span class=\"sd-emphasis\"><b>80</b> </span>米范围内受到领袖<span class=\"sd-emphasis\">超量治疗</span>影响的所有敌人都会<span class=\"sd-emphasis\">流血</span>。<br><br>击杀领袖时，自身获得<span class=\"sd-emphasis\"> +<b>20</b>% 加成装甲</span>。", maximum = 1 },
                { uid = "9E75F5EF6825FB180015BE39167188C3", name = "信号不良", cell = 15, description = "<span class=\"sd-emphasis\">净化者</span><br><br>摧毁<span class=\"sd-emphasis\">控制员的无人机</span>便可击破其<span class=\"sd-emphasis\">弱点</span>，并电击控制员及其 <span class=\"sd-emphasis\"><b>20</b></span> 米范围内的全部敌人。", maximum = 1 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "9E75F5EF684189D600037063AF734766", name = "陷入疯狂", cell = 16, description = "如果 <b>5</b> 秒内<span class=\"sd-emphasis\">没有受到任何伤害</span>，则拥有此效果的敌人获得<span class=\"sd-emphasis\"> +<b>10</b>% 移动速度</span>和 <span class=\"sd-emphasis\">+<b>15</b>% 射速</span>加成，随时间不断增加，最多为<span class=\"sd-emphasis\"> +<b>20</b>% 移动速度</span>和 <span class=\"sd-emphasis\">+<b>30</b>% 射速</span>。<br>对敌人造成伤害则会移除增益且重置计时。", maximum = 1 },
                { uid = "9E75F5EF685A56260003C73D0660D530", name = "楔形攻势", cell = 17, description = "拥有此效果的敌人自身以及其<span class=\"sd-emphasis\"> <b>10</b> 米</span>范围内的盟友获得 <span class=\"sd-emphasis\">+<b>5</b>% 伤害输出</span>强化。<br>在<span class=\"sd-emphasis\"> <b>10</b> 米</span>范围内每多一名其盟友都会额外提升效果，最大为 <span class=\"sd-emphasis\">+<b>30</b>% 伤害输出</span>。", maximum = 1 },
                { uid = "9E75F5EF685A56FF0003C8288DC8332D", name = "掩护", cell = 18, description = "拥有此效果的敌人如果部署过<span class=\"sd-emphasis\">配件</span>，则获得等同于自身基础生命值 <b>2</b> 倍的<span class=\"sd-emphasis\">超量治疗</span>。<br>摧毁配件则会终止超量治疗。", maximum = 1 },
            },
        },
    },
}
