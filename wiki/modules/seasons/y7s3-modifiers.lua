return {
    sheet = { file = "TD2-UI-Y7S3-Modifiers-Icon.png", columns = 8 },
    ranges = {  },
    groups = {
        {
            title = "全域改装",
            items = {
                { uid = "1B3836EE68DBCD00000371A784A85AE5", name = "指挥链接", cell = 0, description = "<span class=\"sd-emphasis\">指挥链接</span>能使玩家及其真实之子同伴形成一支协调一致的火力小队。每次<span class=\"sd-emphasis\">团队合作行动</span>都会获得<span class=\"sd-emphasis\">指挥链接点数</span>和短暂的战斗增益，并为同伴的<span class=\"sd-emphasis\">主动技能</span>充能。指挥链接条积满后，<span class=\"sd-emphasis\">长按【赛季技能】</span>便可进行部署。<br><br><span class=\"sd-emphasis\">团队合作行动</span><br><br>- <span class=\"sd-emphasis\">优先击杀</span> - 同伴击杀玩家施加过标记的目标。获得<span class=\"sd-emphasis\"> 40% 武器控制力</span>和<span class=\"sd-emphasis\"> 10% 射速</span>，持续<span class=\"sd-emphasis\"> 10 秒</span>。奖励 30 指挥链接点数。<br>- <span class=\"sd-emphasis\">交叉火力击杀</span> - 玩家和同伴对同一敌人造成伤害，随后将其击杀。获得<span class=\"sd-emphasis\"> 25% 暴击伤害</span>，持续<span class=\"sd-emphasis\"> 10 秒</span>。奖励 40 指挥链接。<br>- <span class=\"sd-emphasis\">转移</span> - 同伴完成一次移动到掩体的命令。获得<span class=\"sd-emphasis\"> 40% 换弹速度</span>，持续<span class=\"sd-emphasis\"> 10 秒</span>。奖励 10 指挥链接点数。<br>- <span class=\"sd-emphasis\">援护</span> - 玩家击杀正在攻击同伴的敌人，或同伴击杀正在攻击玩家的敌人。获得<span class=\"sd-emphasis\"> 15% 武器伤害</span>，持续<span class=\"sd-emphasis\"> 10 秒</span>。奖励 20 指挥链接点数。<br>- <span class=\"sd-emphasis\">战友支援</span> - 玩家或同伴在战斗中将对方复活。获得<span class=\"sd-emphasis\"> 35% 额外装甲</span>，持续<span class=\"sd-emphasis\"> 10 秒</span>。奖励 45 指挥链接点数。<br>- <span class=\"sd-emphasis\">附带击杀</span> - 同伴独自击杀敌人。奖励 15 指挥链接点数。<br><br>所有指挥链接增益都拥有<span class=\"sd-emphasis\">叠加层数持续时间</span>。<br><br><span class=\"sd-emphasis\">同伴指令</span><br><br><span class=\"sd-emphasis\">瞄准 + 【赛季技能】：</span>攻击目标<br><span class=\"sd-emphasis\">长按 【赛季技能】：</span>主动技能<br><span class=\"sd-emphasis\">掩体 + 【赛季技能】：</span>移动到掩体<br><br><span class=\"sd-emphasis\">被动招募奖励</span><br><br>全域改装激活后，即便没有同伴生成，招募来的同伴也能提供<span class=\"sd-emphasis\">被动加成</span>。若玩家没有生效中的同伴，则加成翻倍。<br><br>- 招募的突击兵（<b>X</b>/<b>10</b>）：每位<span class=\"sd-emphasis\"> +1.5% 武器伤害</span>（最多 15%）<br>- 招募的医疗兵（<b>X</b>/<b>10</b>）：每位<span class=\"sd-emphasis\"> +2% 危害防护</span>（最多 20%）<br>- 招募的工程师（<b>X</b>/<b>10</b>）：每位<span class=\"sd-emphasis\"> +1.5% 技能效率</span>（最多 15%）<br><br><span class=\"sd-emphasis\">协作规则</span><br><br>- 小队只能有一位生效中的同伴。<br>- 召唤出一位同伴后，会有<span class=\"sd-emphasis\"> 90 秒的锁定时间</span>。<br>- 诸如交叉火力、援护、战友支援和附带击杀等协同行动会为所有玩家提供奖励。<br>- 而优先击杀和转移只会由发起的玩家获得奖励。", maximum = 1 },
            },
        },
        {
            title = "主动改装",
            items = {
                {
                    uid = "1B3836EE68DBE12A0003C62BB2CBF317",
                    name = "先锐",
                    cell = 1,
                    description = "<span class=\"sd-emphasis\">突击兵同伴</span>用<span class=\"sd-emphasis\">火箭筒</span>进行射击，对<span class=\"sd-emphasis\"> 5 米</span>范围内的敌人造成<span class=\"sd-emphasis\">爆炸伤害</span>并施加<span class=\"sd-emphasis\">流血</span>。使用后，玩家和盟友获得<span class=\"sd-emphasis\">对掩体外目标 +15% 伤害</span>，持续 10 秒。<br> <br>指挥链接消耗：<span class=\"sd-emphasis\">100</span>",
                    maximum = 3,
                    effects = {
                        { level = 2, text = "<span class=\"sd-emphasis\">+15% </span>爆炸伤害，且<span class=\"sd-emphasis\">爆炸半径</span>提升至<span class=\"sd-emphasis\"> 7 米</span>。" },
                        { level = 3, text = "<span class=\"sd-emphasis\">+20%</span> 爆炸伤害，爆炸半径为<span class=\"sd-emphasis\"> 10 米</span>且爆炸后留下<span class=\"sd-emphasis\">一片燃烧区域，持续 5 秒</span>。" },
                    },
                },
                {
                    uid = "1B3836EE68DBE1F50003C63372F59714",
                    name = "科技专线",
                    cell = 2,
                    description = "<span class=\"sd-emphasis\">工程师同伴</span>部署一座<span class=\"sd-emphasis\">机枪塔</span>，能够在<span class=\"sd-emphasis\"> 20 秒</span>内攻击<span class=\"sd-emphasis\">所有敌人</span>。玩家和盟友在持续时间内获得<span class=\"sd-emphasis\"> +15% 技能伤害</span>。<br><br>指挥链接消耗：<span class=\"sd-emphasis\">70</span>",
                    maximum = 3,
                    effects = {
                        { level = 2, text = "机枪塔造成的<span class=\"sd-emphasis\">伤害 +15% </span>且会在被摧毁或持续时间结束后触发<span class=\"sd-emphasis\"> 10 米范围的电磁脉冲爆炸</span>。" },
                        { level = 3, text = "机枪塔造成的<span class=\"sd-emphasis\">伤害 +20% </span>且会发射<span class=\"sd-emphasis\">爆破子弹</span>。" },
                    },
                },
                {
                    uid = "1B3836EE68DBE1E90003C62FF5C4E502",
                    name = "快速修复",
                    cell = 3,
                    description = "<span class=\"sd-emphasis\">医疗兵同伴</span>部署一处<span class=\"sd-emphasis\">支援平台</span>，能够<span class=\"sd-emphasis\">复活、治疗和净化</span><span class=\"sd-emphasis\"> 7 米</span>范围内的所有盟友，持续<span class=\"sd-emphasis\"> 20 秒</span>。玩家和盟友在持续时间内获得<span class=\"sd-emphasis\"> +15% 击杀回复装甲</span>。<br><br>指挥链接消耗：<span class=\"sd-emphasis\">80</span>",
                    maximum = 3,
                    effects = {
                        { level = 2, text = "<span class=\"sd-emphasis\">支援平台</span>范围提升至<span class=\"sd-emphasis\"> 9 米</span>。医疗兵在其持续时间内获得<span class=\"sd-emphasis\">电击子弹</span>。" },
                        { level = 3, text = "<span class=\"sd-emphasis\">支援平台</span>范围提升至<span class=\"sd-emphasis\"> 12 米</span>。被摧毁或持续时间结束后，会在半径<span class=\"sd-emphasis\"> 20 米</span>范围内释放<span class=\"sd-emphasis\">电击</span>脉冲。" },
                    },
                },
            },
        },
        {
            title = "被动改装 · 防御",
            items = {
                { uid = "A2264A1668D284B7000379BA5D3EFE10", name = "战场生命线", cell = 4, description = "使用装甲包为同伴恢复<span class=\"sd-emphasis\"> <b>70</b>% </span>生命并提升<span class=\"sd-emphasis\"> +<b>20</b>% </span>移动速度，持续 <b>10</b> 秒。", maximum = 1, stage = 5 },
                { uid = "9E75F5EF68DBC3D80003E64C119D6BF8", name = "肾上腺素反应", cell = 7, description = "如果同伴在 <b>15</b> 秒内承受超过 <b>30</b>% 的伤害，则其会回复<span class=\"sd-emphasis\"> <b>50</b>% </span>装甲，并获得<span class=\"sd-emphasis\"> +<b>25</b>% </span>射速，持续 <b>10</b> 秒（<b>15</b> 秒冷却）。", maximum = 1, stage = 5 },
                { uid = "9E75F5EF68DBC3F10003E64D06BB7764", name = "集结号令", cell = 8, description = "玩家复活同伴后，<b>10</b> 米范围内的友方恢复<span class=\"sd-emphasis\"> <b>40</b>% 装甲</span>，并获得<span class=\"sd-emphasis\"> +<b>20</b>% 武器控制力</span>，持续 <b>10</b> 秒（<b>30</b> 秒冷却）。", maximum = 1, stage = 5 },
                { uid = "9E75F5EF68DBC4090003E64EE9189537", name = "堡垒阵地", cell = 9, description = "如果同伴成为至少 <b>3</b> 名敌人的目标，则其会获得 <span class=\"sd-emphasis\"><b>10</b>% </span>装甲回复，持续 <b>5</b> 秒。", maximum = 1, stage = 5 },
                { uid = "9E75F5EF68DBC3BC0003E64B5D421F70", name = "特殊措施", cell = 13, description = "同伴使用<span class=\"sd-emphasis\">主动技能</span>后，玩家获得<span class=\"sd-emphasis\"> +<b>40</b>% 额外装甲</span>，持续 <b>10</b> 秒。", maximum = 1, stage = 4 },
                { uid = "A2264A1668E4D830000379A53B8DF25F", name = "装甲军团", cell = 16, description = "同伴的<span class=\"sd-emphasis\">主动技能</span>激活期间，其受到的伤害降低<span class=\"sd-emphasis\"> <b>50</b>%</span>。", maximum = 1, stage = 3 },
            },
        },
        {
            title = "被动改装 · 攻击",
            items = {
                { uid = "A2264A1668D28738000379DA2C1B05E5", name = "补给线", cell = 5, description = "同伴每进行 <span class=\"sd-emphasis\"><b>3</b> 次击杀</span>便会立即装填玩家的武器，并获得<span class=\"sd-emphasis\"> <b>30</b> </span>发高速子弹。", maximum = 1, stage = 7 },
                { uid = "A2264A1668D28D58000379FE2AB06B68", name = "系统整合", cell = 6, description = "在同伴 <b>10</b> 米范围内使用/部署任意技能便可获得<span class=\"sd-emphasis\"> +<b>1</b> 技能品阶</span>和<span class=\"sd-emphasis\"> +<b>20</b>% 技能效率</span>，持续 <b>10</b>s 秒（<b>20</b> 秒冷却）。", maximum = 1, stage = 4 },
                { uid = "9E75F5EF68DBC4520003E65183098FDC", name = "简易目标", cell = 10, description = "同伴对受状态效果影响的敌人造成<span class=\"sd-emphasis\"> +<b>20</b>% </span>伤害。", maximum = 1, stage = 7 },
                { uid = "9E75F5EF68DBC43C0003E6505ED4D335", name = "轰炸训练", cell = 11, description = "同伴投出手雷后，玩家 <b>10</b> 秒内的下一颗手雷获得<span class=\"sd-emphasis\"> +<b>35</b>% </span>伤害和<span class=\"sd-emphasis\"> +<b>30</b>% </span>范围。", maximum = 1, stage = 7 },
                { uid = "9E75F5EF68DBC4240003E64FA4ECAEFB", name = "无路可逃", cell = 12, description = "玩家和同伴瞄准同一目标时，玩家会获得<span class=\"sd-emphasis\"> +<b>15</b>% </span>爆头伤害。", maximum = 1, stage = 3 },
                { uid = "A2264A1668E4D924000379BBFB0B0F75", name = "目标涂料", cell = 17, description = "被同伴伤害的敌人也会<span class=\"sd-emphasis\">受脉冲影响</span>，持续 <b>5</b> 秒。", maximum = 1, stage = 4 },
                { uid = "A2264A1668D287F2000379F073C232F0", name = "疾速战术", cell = 18, description = "当同伴使用其<span class=\"sd-emphasis\">主动技能</span>时，玩家的<span class=\"sd-emphasis\">技能冷却</span>降低 <span class=\"sd-emphasis\"><b>30</b>%</span>。", maximum = 1, stage = 3 },
            },
        },
        {
            title = "被动改装 · 策略",
            items = {
                { uid = "9E75F5EF68DBC46F0003E652AE9503A7", name = "冲击与推进", cell = 14, description = "同伴使用<span class=\"sd-emphasis\">主动技能</span>后，玩家和同伴均会获得<span class=\"sd-emphasis\"> +<b>20</b>% </span>移动速度和<span class=\"sd-emphasis\"> +<b>15</b>% </span>射速，持续 <b>10</b> 秒（<b>15</b> 秒冷却）。", maximum = 1, stage = 6 },
                { uid = "9E75F5EF68DBC4810003E6536FCFFBF8", name = "锁定", cell = 15, description = "同伴使用<span class=\"sd-emphasis\">主动技能</span>后，玩家有<span class=\"sd-emphasis\"> <b>10</b>% </span>的几率立即获得<span class=\"sd-emphasis\"> <b>50</b>% </span>指挥链接。", maximum = 1, stage = 6 },
                { uid = "A2264A1668D294DC00037A1D0A96ABEB", name = "指挥纪律", cell = 19, description = "玩家的指挥链接增益持续时间延长<span class=\"sd-emphasis\"> <b>50</b>%</span>。", maximum = 1, stage = 4 },
                { uid = "A2264A1668E4D9F2000379D17E77532F", name = "优先频道", cell = 20, description = "指挥链接的累积效率提升<span class=\"sd-emphasis\"> <b>12</b>%</span>。", maximum = 1, stage = 6 },
                { uid = "9E75F5EF68DBC49E0003E654977AC04F", name = "战术专家", cell = 21, description = "同伴<span class=\"sd-emphasis\">主动技能</span>的范围效果半径提升<span class=\"sd-emphasis\"> +<b>20</b>%</span>。", maximum = 1, stage = 6 },
            },
        },
        {
            title = "敌方改装",
            items = {
                { uid = "C487423D68F5F6B800080A4DE84C763D", name = "指挥官", cell = 22, description = "能够为 <b>7</b> 米内的附近 3 名盟友提供 +<b>15</b>% 伤害的重甲敌人（+<b>40</b>% 伤害抗性，+<b>25</b>% 伤害）。<span class=\"sd-emphasis\">反制：</span>和同伴保持<span class=\"sd-emphasis\">交叉火力</span>来削弱伤害抗性，降低指挥官的防御。将其击杀后会<span class=\"sd-emphasis\">打断</span>获得其增益的盟友，且获得<span class=\"sd-emphasis\"> +<b>20</b>% 暴击率（<b>10</b> 秒）</span>。", maximum = 1 },
                { uid = "9E75F5EF68F78568001A177B07BA4D5A", name = "干扰者", cell = 23, description = "能够在被发现并消灭前<span class=\"sd-emphasis\">减缓指挥链接获取效率（-<b>50</b>%）</span>且<span class=\"sd-emphasis\">禁用被动改装</span>的隐藏敌人。<span class=\"sd-emphasis\">反制：</span>命令同伴<span class=\"sd-emphasis\">攻击</span>或贴近来发现干扰者。将其消灭后便能回复技能并获得<span class=\"sd-emphasis\"> +<b>35</b>% 技能加速（<b>25</b> 秒）</span>。击杀时，会触发<span class=\"sd-emphasis\"> <b>7</b> 米范围的电磁脉冲</span>。", maximum = 1 },
                { uid = "C487423D68FB6E79000371E97F9E1E4D", name = "火力小队", cell = 24, description = "两名联结的敌人，共享 <b>20</b>% 伤害抗性和治疗。<span class=\"sd-emphasis\">反制：</span><span class=\"sd-emphasis\">在 <b>4</b> 秒内同时对两人</span>造成伤害，可将其联结打破并触发持续 <b>8</b> 秒的易伤状态。消灭他们后能获得<span class=\"sd-emphasis\"> +<b>3</b>% 每秒装甲回复（<b>20</b> 秒）</span>。", maximum = 1 },
            },
        },
    },
}
