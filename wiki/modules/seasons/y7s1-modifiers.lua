return {
    sheet = { file = "TD2-UI-Y7S1-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "6CFEC5E667B498120009FB091B75B397", name = "硬核", cell = 0, description = "获得三种新属性——<span class=\"sd-emphasis\">武器</span>、<span class=\"sd-emphasis\">耐力</span>和<span class=\"sd-emphasis\">电子元件</span>。<br>每项属性所提供加成都与当前品阶成比例。<br>在不同阈值条件下会提升品阶，最多为品阶 5。<br><br>分数的基础值取决于<span class=\"sd-emphasis\">装备上的核心</span>，且会在消灭拥有<span class=\"sd-emphasis\">敌方反制措施</span>标记的敌人时提升。<br><br><span class=\"sd-emphasis\">武器</span> - 获得暴击机率加成且不计入暴击机率上限。<br>达到品阶 5 时，补满所有弹药。<br>加成：<span class=\"sd-emphasis\">+<b>2</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>4</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>5</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>6</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>10</b>%</span>。<br><br><span class=\"sd-emphasis\">耐力</span> - 每受到 <b>300</b>000 伤害则获得装甲加成。<br>达到品阶 5 时，补满玩家所有装甲包。<br>加成：<span class=\"sd-emphasis\">+<b>1</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>1.5</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>2</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>2.5</b>%</span> &gt; <span class=\"sd-emphasis\">+<b>3.5</b>%</span>。<br><br><span class=\"sd-emphasis\">电子元件</span> - 每次使用技能，另一技能的冷却时间减少。护盾不会触发此效果。<br>达到品阶 5 时，重置所有技能的冷却时间。<br>加成：<span class=\"sd-emphasis\">-<b>7.5</b>%</span> &gt; <span class=\"sd-emphasis\">-<b>11.25</b>%</span> &gt; <span class=\"sd-emphasis\">-<b>13.75</b>%</span> &gt; <span class=\"sd-emphasis\">-<b>16.25</b>%</span> &gt; <span class=\"sd-emphasis\">-<b>22.5</b>%</span>。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                { uid = "A2264A1667C970710003C1D7124D7087", name = "突击链接", cell = 12, description = "<span class=\"sd-emphasis\">武器</span>属性变为<span class=\"sd-emphasis\">品阶 5</span>。<br> <br>在技能持续时间内，获得：<br>- 每装备一个非红色核心 <span class=\"sd-emphasis\">+<b>5</b>% 武器伤害</span>。<br>- 属性被冻结且加成变为 <span class=\"sd-emphasis\"><b>4</b></span> 倍。<br>- 被动改装值变为 <span class=\"sd-emphasis\"><b>2</b></span> 倍。<br> <br>激活时，<span class=\"sd-emphasis\"><b>25</b> 米</span>范围内的友军获得<span class=\"sd-emphasis\">武器</span>分数加成，且附近每有一名友军改装持续时间提升 <span class=\"sd-emphasis\"><b>3</b> 秒</span>。<br> <br>效果结束时，所有属性分数回归基础值。<br><br>持续时间：<span class=\"sd-emphasis\"><b>25</b> 秒</span><br>冷却时间：<span class=\"sd-emphasis\"><b>60</b> 秒</span>", maximum = 1, stage = 4 },
                { uid = "A2264A1667C970670003C1D6451B9EA6", name = "安全链接", cell = 13, description = "<span class=\"sd-emphasis\">耐力</span>属性变为<span class=\"sd-emphasis\">品阶 5</span>。<br> <br>在技能持续时间内，获得：<br>- 每装备一个非蓝色核心 <span class=\"sd-emphasis\">+<b>60</b>000 总装甲</span>。<br>- 属性被冻结且加成变为 <span class=\"sd-emphasis\"><b>4</b></span> 倍。<br>- 被动改装值变为 <span class=\"sd-emphasis\"><b>2</b></span> 倍。<br> <br>激活时，<span class=\"sd-emphasis\"><b>25</b> 米</span>范围内的友军获得<span class=\"sd-emphasis\">耐力</span>分数加成，且附近每有一名友军改装持续时间提升 <span class=\"sd-emphasis\"><b>3</b> 秒</span>。<br> <br>效果结束时，所有属性分数回归基础值。<br><br>持续时间：<span class=\"sd-emphasis\"><b>25</b> 秒</span><br>冷却时间：<span class=\"sd-emphasis\"><b>60</b> 秒</span>", maximum = 1, stage = 5 },
                { uid = "A2264A1667C9705D0003C1D5449A834A", name = "科技链接", cell = 14, description = "<span class=\"sd-emphasis\">电子元件</span>属性变为<span class=\"sd-emphasis\">品阶 5</span>。<br> <br>在技能持续时间内，获得：<br>- 每装备一个非黄色核心 <span class=\"sd-emphasis\">+<b>10</b>% 技能效率</span>。<br>- 属性被冻结且加成变为 <span class=\"sd-emphasis\"><b>4</b></span> 倍。<br>- 被动改装值变为 <span class=\"sd-emphasis\"><b>2</b></span> 倍。<br> <br>激活时，<span class=\"sd-emphasis\"><b>25</b> 米</span>范围内的友军获得<span class=\"sd-emphasis\">电子元件</span>分数加成，且附近每有一名友军改装持续时间提升 <span class=\"sd-emphasis\"><b>3</b> 秒</span>。<br> <br>效果结束时，所有属性分数回归基础值。<br><br>持续时间：<span class=\"sd-emphasis\"><b>25</b> 秒</span><br>冷却时间：<span class=\"sd-emphasis\"><b>60</b> 秒</span>", maximum = 1, stage = 6 },
                { uid = "A2264A1667E42DB8003461F8CFA9CFDC", name = "破碎链接", cell = 15, description = "激活后，所有属性的当前分数会被冻结，且当前属性加成数值会变为<span class=\"sd-emphasis\"> <b>2</b> </span><span class=\"sd-emphasis\">倍</span>。<br> <br><span class=\"sd-emphasis\">被动改装</span>数值在改装持续时间内变为<span class=\"sd-emphasis\"> <b>2</b> </span><span class=\"sd-emphasis\">倍</span>。<br> <br>效果结束时，所有属性分数回归基础值。<br><br>持续时间：<span class=\"sd-emphasis\"><b>25</b> 秒</span><br>冷却时间：<span class=\"sd-emphasis\"><b>30</b> 秒</span>", maximum = 1 },
                { uid = "A2264A1667D042800003D6172B91FCD1", name = "此地目标充足", cell = 16, description = "激活后，<span class=\"sd-emphasis\"><b>35</b> 米</span>内<span class=\"sd-emphasis\"><b>3</b> 个未被标记的目标</span>会各自获得不同标记。<br> <br>在接下来的<span class=\"sd-emphasis\"><b>15</b> 秒</span>内，所有击杀和协助都会产生<span class=\"sd-emphasis\">x<b>2</b> 属性分数倍率</span>。<br> <br>上述时间结束后，所有属性的当前分数会被冻结，且加成数值会在<span class=\"sd-emphasis\"> <b>25</b> 秒</span>内变为<span class=\"sd-emphasis\"> <b>4</b> </span>倍。<br> <br>被动改装数值在改装持续时间内变为<span class=\"sd-emphasis\"> <b>2</b> </span>倍。<br> <br>效果结束时，所有属性分数回归基础值。<br> <br>冷却时间：<span class=\"sd-emphasis\"><b>30</b> 秒</span>", maximum = 1, stage = 3 },
            },
        },
        {
            title = "被动改装 · 混合",
            items = {
                { uid = "A2264A1667BD89CC0003D005251A7FDA", name = "一日一品阶", cell = 1, description = "任意属性的每一品阶都能提供<span class=\"sd-emphasis\"> +<b>10</b>% 总生命值</span>。", maximum = 1 },
                { uid = "A2264A1667BD89E80003D1DD67C3186C", name = "多面手", cell = 6, description = "所有属性都达到品阶 <b>5</b> 或以上后，获得<span class=\"sd-emphasis\"> +<b>7.5</b>% 武器伤害</span>，<span class=\"sd-emphasis\">+<b>85</b>000 最大装甲</span>且<span class=\"sd-emphasis\"> +<b>1</b> 技能品阶</span>。", maximum = 1 },
                { uid = "A2264A1667BD8A030003D3B53782DD4B", name = "可靠支援", cell = 9, description = "耐力和电子元件属性都至少达到品阶 <b>3</b> 后，提升 <span class=\"sd-emphasis\"><b>25</b>%</span> <span class=\"sd-emphasis\">受到和施加的装甲修复</span>。", maximum = 1 },
                { uid = "A2264A1667BF276000040F52501DE860", name = "科技升级", cell = 10, description = "武器和电子元件属性都至少达到品阶 <b>3</b> 后，提升等同于当前<span class=\"sd-emphasis\">暴击伤害</span> <span class=\"sd-emphasis\"><b>25</b>%</span> 的<span class=\"sd-emphasis\">技能持续时间</span>。", maximum = 1 },
                { uid = "A2264A1667C6CADB0003C8A77CE4F081", name = "最佳防御", cell = 11, description = "武器和耐力属性都至少达到品阶 <b>3</b> 后，每拥有<span class=\"sd-emphasis\"> <b>100</b>000 总装甲</span>则 <span class=\"sd-emphasis\">+<b>2.5</b>% 爆头伤害</span>。", maximum = 1 },
            },
        },
        {
            title = "被动改装 · 单一",
            items = {
                { uid = "A2264A1667B5FA63002ED49CC03AC444", name = "额外护膝", cell = 2, description = "耐力属性品阶为 5 时，每个蓝色核心能对应获得<span class=\"sd-emphasis\"> +<b>5</b>% 对精英防御</span>。", maximum = 1 },
                { uid = "A2264A1667B6F930003CB94C3B3F4D45", name = "实践", cell = 3, description = "达到电子元件品阶 5 时，当前<span class=\"sd-emphasis\">技能加速</span>值的<span class=\"sd-emphasis\"> <b>50</b>%</span> 会添加至<span class=\"sd-emphasis\">技能伤害</span>加成。", maximum = 1 },
                { uid = "A2264A1667B6F8B20036B2D7735B6555", name = "干扰阻断器", cell = 4, description = "电子元件属性每有一品阶则增加 <span class=\"sd-emphasis\"><b>10</b>%</span> <span class=\"sd-emphasis\">干扰抗性</span>。", maximum = 1 },
                { uid = "A2264A1667B499A60003CF6DDEE374E5", name = "荷枪实弹", cell = 5, description = "武器属性品阶为 5 时，<span class=\"sd-emphasis\">暴击机率</span>的<span class=\"sd-emphasis\"> <b>25</b>% </span>也会加成至<span class=\"sd-emphasis\">暴击伤害</span>。", maximum = 1 },
                { uid = "A2264A1667B5FA43002ED2C472570AC3", name = "安全第一", cell = 7, description = "耐力属性每有一品阶则增加 <span class=\"sd-emphasis\"><b>7.5</b>%</span> <span class=\"sd-emphasis\">危害防护</span>。", maximum = 1 },
                { uid = "A2264A1667B5E9F2004721E785F7F031", name = "炉火纯青", cell = 8, description = "武器属性每有一品阶则增加 <span class=\"sd-emphasis\"><b>10</b>%</span> <span class=\"sd-emphasis\">特有武器伤害</span>。", maximum = 1 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "FB6E28D267F9542600077E0C0C2F82CE", name = "武器标记", cell = 17, description = "被标记的敌人获得<span class=\"sd-emphasis\">+<b>15</b>% 武器伤害</span>并<span class=\"sd-emphasis\"> +<b>20</b>% 移动速度</span>。<br> <br>击杀或协助击杀有<span class=\"sd-emphasis\">武器标记</span>效果的敌人会产生一些<span class=\"sd-emphasis\">武器</span>分数。", maximum = 1 },
                { uid = "FB6E28D267F954EE00077E1065258456", name = "耐力标记", cell = 18, description = "被标记的敌人获得<span class=\"sd-emphasis\">超量治疗</span>。此敌人受到的暴击伤害降低<span class=\"sd-emphasis\"> <b>20</b>% </span>。<br> <br>击杀或协助击杀有<span class=\"sd-emphasis\">耐力标记</span>效果的敌人会产生一些<span class=\"sd-emphasis\">耐力</span>分数。", maximum = 1 },
                { uid = "FB6E28D267F9534C00077E0839CC275A", name = "电子元件标记", cell = 19, description = "被标记的敌人受到的<span class=\"sd-emphasis\">技能伤害 -<b>33</b>%</span>，且<span class=\"sd-emphasis\">弱点伤害 -<b>33</b>%</span>。目标配件部署后，受到的<span class=\"sd-emphasis\">伤害 -<b>33</b>%</span>。<br> <br>击杀或协助击杀有<span class=\"sd-emphasis\">电子元件标记</span>效果的敌人会产生一些<span class=\"sd-emphasis\">电子元件</span>分数。", maximum = 1 },
            },
        },
    },
}
