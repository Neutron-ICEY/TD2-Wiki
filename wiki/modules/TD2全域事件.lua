return {
    events = {
        {
            definition = "shd-exposed",
            name = "国土战略局曝光",
            icon = "TD2-UI-GlobalEventExposed-Icon.png",
            art = "TD2-UI-GlobalEventSHDExposed-Overview-Background.jpg",
            description = { "我们的敌人设法分离出了国土战略局信号，并利用信号反过来对付我们。特工被敌人目击时会增加“曝光”状态，提升所有受到的伤害，而曝光程度更会随特工移动而增加。不过，特工可以对敌人使用赋能近战攻击，借此转移曝光以扭转局势。此外，完全曝光的特工可以完成一次掩体间移动，通过产生的脉冲效应降低自己所受伤害的同时，将自己的曝光值发散给附近所有敌人。", "善用能力来使国土战略局的敌人曝光，但别太鲁莽。美国还需要各位活着贡献己力。" },
            effects = {
                {
                    name = "曝光",
                    values = {
                        { name = "上限", value = "100 层" },
                        { name = "脉冲半径", value = "40 米" },
                        { name = "脉冲持续", value = "10 秒" },
                    },
                },
            },
        },
        {
            definition = "corrosive-shell",
            name = "腐蚀躯壳",
            icon = "TD2-UI-CorrosionGlobalEvent-Icon.png",
            art = "TD2-UI-GlobalEventCorrosiveShell-Overview-Background.jpg",
            description = { "所有敌对势力都装备了一种名为<span class=\"sd-emphasis\">“腐蚀躯壳”</span>的不稳定化学护盾，能够抵挡大多数的常规伤害。但是，这种护盾受到<span class=\"sd-emphasis\">状态效果</span>影响时，会丧失稳定性且变得无比危险。", "用带有<span class=\"sd-emphasis\">状态效果</span>的攻击命中带有护盾的敌人后，会烧毁其护盾，并引发有毒的紫火爆炸。爆炸半径内的所有目标都会被<span class=\"sd-emphasis\">腐蚀</span>减益所影响，包括特工本身。如果敌人在爆炸后幸存，则 15 秒后其<span class=\"sd-emphasis\">腐蚀躯壳</span>会重生。", "击败<span class=\"sd-emphasis\">被腐蚀</span>的敌人能够让特工获得<span class=\"sd-emphasis\">“腐蚀动量”</span>增益，这种强大的力量可以提升武器伤害、射速、状态效果和换弹速度。建议特工多多利用环境中的危险物品，以及能够施加状态效果的装备、技能和手雷来击碎敌人的护甲，并保持动量增益，与此同时，也要注意危险的爆炸效果。" },
            effects = {
                {
                    name = "腐蚀动量",
                    values = {
                        { name = "武器伤害", value = "+50%" },
                        { name = "射速", value = "+25%" },
                        { name = "状态效果", value = "+25%" },
                        { name = "换弹速度", value = "+50%" },
                        { name = "持续", value = "20 秒" },
                    },
                },
                {
                    name = "腐蚀躯壳",
                    values = {
                        { name = "爆炸半径", value = "10 米" },
                        { name = "重生", value = "15 秒" },
                    },
                },
            },
            target = "event-global-corrosive-shell",
        },
        {
            definition = "rage-harvest",
            name = "愤怒收获",
            icon = "TD2-UI-GlobalEventDeathByDaylight-Icon.png",
            art = "TD2-UI-GlobalEventRageHarvest-Overview-Background.jpg",
            description = { "敌对阵营正在窃取你的生命值来积累<span class=\"sd-emphasis\">超量治疗</span>，但将其收获后可以为你的<span class=\"sd-emphasis\">愤怒</span>充能，并将敌人的生命回复和伤害加成转化为你的终极力量源泉。", "所有敌人在战斗开始时都会因为<span class=\"sd-emphasis\">超量治疗</span>天赋而获得更多的生命值和伤害加成，因此也更加危险。敌人对你造成伤害时，其攻击会首先恢复自身损失的生命值和装甲，然后再用来积累<span class=\"sd-emphasis\">超量治疗</span>并将生命值翻倍。积累的<span class=\"sd-emphasis\">超量治疗</span>越多，其造成的伤害也就越高，也越难以对付。", "你可以通过射击受到超量治疗的敌人来积累<span class=\"sd-emphasis\">愤怒</span>，并根据当前<span class=\"sd-emphasis\">愤怒</span>量逐步获得一定比例的武器伤害、每分钟射速、武器控制力、暴击机率和暴击伤害加成，来扭转这一劣势。必须保持进攻态势才能使此能力生效；如果有数秒钟没有对受超量治疗的目标造成伤害，<span class=\"sd-emphasis\">愤怒</span>便会开始缓慢衰减。", "激活的<span class=\"sd-emphasis\">守护天使</span>协议，可以为激进的战斗风格提供支援。如果你的装甲降为 0，则几秒内会自动拥有伤害免疫和移速提升，获得进行压制或寻找掩体的窗口期。在进入战斗时，这种保护性安全网络会处于冷却状态，在自动激活前需要几分钟进行充能。" },
            effects = {
                {
                    name = "愤怒充满时",
                    values = {
                        { name = "武器伤害", value = "+125%" },
                        { name = "射速", value = "+25%" },
                        { name = "武器控制力", value = "+35%" },
                        { name = "暴击机率", value = "+25%" },
                        { name = "暴击伤害", value = "+50%" },
                        { name = "开始衰减", value = "10 秒" },
                    },
                },
                {
                    name = "守护天使协议",
                    values = {
                        { name = "移速", value = "+20%" },
                        { name = "持续", value = "10 秒" },
                        { name = "冷却", value = "120 秒" },
                    },
                },
            },
        },
        {
            definition = "golden-bullet",
            name = "黄金子弹",
            icon = "TD2-UI-GlobalEventGoldenbullet-Icon.png",
            art = "TD2-UI-GlobalEventGoldenBullet-Overview-Background.jpg",
            description = { "我们的敌人开发出一套新的战斗系统，昵称为“黄金子弹”。在外的敌人可能会制作这些黄金子弹，短暂强化其攻击能力。然而，击倒任何持有该子弹的敌人就能将黄金子弹收入囊中。", "在团队作战时，如果在黄金子弹增益下连续击杀敌人，则会累积触发“黄金链接”增益，暂时提升没有黄金子弹效果的全部盟友的武器伤害和控制力", "和敌方的黄金子弹不同之处在于，特工能持续击倒敌人以延长自身黄金子弹的持续时间。" },
            effects = {
                {
                    name = "黄金子弹",
                    values = {
                        { name = "武器伤害", value = "+100%" },
                        { name = "射速", value = "+20%" },
                        { name = "武器控制力", value = "+200%" },
                        { name = "持续", value = "10 秒" },
                    },
                },
                {
                    name = "黄金链接",
                    values = {
                        { name = "武器伤害", value = "+50%" },
                        { name = "射速", value = "+10%" },
                        { name = "武器控制力", value = "+100%" },
                        { name = "持续", value = "10 秒" },
                    },
                },
            },
            target = "event-global-golden-bullet",
        },
        {
            definition = "assault",
            name = "突击",
            icon = "TD2-UI-GlobalEvent-Icon.png",
            art = "TD2-UI-GlobalEventAssault-Overview-Background.jpg",
            description = { "我们正在测试一种快速目标分析算法的改进方案，用以提升国土战略局科技装备的表现。该方案应该可以提升近距离瞄准效果。在测试分支激活期间，你在近距离作战时能够造成更高的伤害。" },
            effects = {
                {
                    name = "近距离",
                    values = {
                        { name = "伤害", value = "+100%" },
                        { name = "范围", value = "15 米" },
                    },
                },
            },
        },
        {
            definition = "ambush",
            name = "伏击",
            icon = "TD2-UI-GlobalEvent-Icon.png",
            art = "TD2-UI-GlobalEventAmbush-Overview-Background.jpg",
            description = { "我们的技术团队正在研发一种能够提供稳定射击平台的陀螺仪背带，并委托我们进行原型的实战测试。只要保持静止，你在射击时造成的伤害便会提升。只有用户界面的进度条达到 100% 时，增益倍率才会生效。" },
            effects = {
                {
                    name = "静止时",
                    values = {
                        { name = "伤害", value = "+100%" },
                        { name = "充满进度条", value = "6.25 秒" },
                        { name = "移动后清空", value = "8 秒" },
                    },
                },
            },
            target = "event-global-ambush",
        },
        {
            definition = "guardians",
            name = "守护者",
            icon = "TD2-UI-GlobalEventGuardian-Icon.png",
            art = "TD2-UI-GlobalEventGuardians-Overview-Background.jpg",
            description = { "实验性质的防卫科技已落入四散在华盛顿特区各处的敌人手中。", "现在每个敌方队伍都具有一个或以上的<span class=\"sd-emphasis\">守护者</span>。只要守护者尚存，其所处队伍的其他成员都会获得<span class=\"sd-emphasis\">极高的减伤</span>。歼灭守护者能暂时提高你的武器伤害、射速、装弹速度，恢复并提升装甲值，并消除受保护敌人的减伤状态。" },
            effects = {
                {
                    name = "消灭守护者后",
                    values = {
                        { name = "武器伤害", value = "+50%" },
                        { name = "射速", value = "+50%" },
                        { name = "装弹速度", value = "+50%" },
                        { name = "持续", value = "15 秒" },
                    },
                },
            },
            target = "event-global-guardians",
        },
        {
            definition = "polarity-switch",
            name = "极性切换",
            icon = "TD2-UI-GlobalEventPolarity-Icon.png",
            art = "TD2-UI-GlobalEventPolaritySwitch-Overview-Background.jpg",
            description = { "因为一起反常的雷暴现象导致所有特工及敌军的武器都变得具有极性——正极或负极。特工必须攻击与自己极性相同的敌人以造成更大的伤害。", "攻击与自己极性相反的敌人将造成较少的伤害。", "特工能通过重新装弹或切换武器来改变自身武器极性。击败敌人可以完全补充武器弹匣。若近战攻击一名敌人则会更改所有敌人的极性——正极变成负极，反之亦然。", "极性将会对所有特工的武器造成影响，其中包括专长武器，而技能和手雷则不会受到影响。" },
            effects = {
                {
                    name = "击杀相同极性的敌人",
                    values = {
                        { name = "武器伤害，每层", value = "+25%" },
                        { name = "上限", value = "4 层" },
                        { name = "持续", value = "30 秒" },
                    },
                },
                {
                    name = "攻击相反极性的敌人",
                    values = {
                        { name = "武器伤害", value = "−90%" },
                    },
                },
            },
        },
        {
            definition = "reanimated",
            name = "复活",
            icon = "TD2-UI-GlobalEventReanimated-Icon.png",
            art = "TD2-UI-GlobalEventReanimated-Overview-Background.jpg",
            description = { "敌方的新科技让他们能起死回生。自动体外心脏除颤器背心会电击被击倒的敌人，使之复活，帮助他们起身重返战斗，再次大肆破坏！", "阻止这种重生的唯一方法就是通过爆头击杀中断大脑反应。产生的云雾会治疗并强化附近特工，同时对任何装备自动体外心脏除颤器的人造成腐蚀伤害。", "自动体外心脏除颤器背心仅能复活敌人一次，因此特工们可以进行两次击杀来确保目标已消灭。此外，此力量有其限制，重生敌人的生命值将大幅减少。", "特工们请小心，敌人将再次奋起战斗！" },
            effects = {
                {
                    name = "云雾",
                    values = {
                        { name = "伤害", value = "+50%" },
                        { name = "半径", value = "15 米" },
                        { name = "持续", value = "8 秒" },
                    },
                },
                {
                    name = "敌人复活",
                    values = {
                        { name = "倒下后", value = "5.5 秒" },
                    },
                },
            },
        },
        {
            definition = "hollywood",
            name = "好莱坞",
            icon = "TD2-UI-GlobalEventHollywood-Icon.png",
            art = "TD2-UI-GlobalEventHollywood-Overview-Background.jpg",
            description = { "叛变方已经替所有敌对势力装备可防御众多典型伤害的能量护盾。不过这些护盾若是受到适当刺激，就会变得非常危险。", "使用炸药、电磁脉冲伤害或任何类型的专长武器攻击带有护盾的敌军，便可使其护盾烧毁、爆炸并掉落特殊弹药。", "建议特工尽量多携带炸药来强化武装，在铲除美国的敌人时竭尽所能维持致命火力。", "特别注意：老练和精英敌人装备较先进的护盾，或许能承受多次突击。" },
            effects = {
                {
                    name = "护盾",
                    values = {
                        { name = "受到的一般伤害", value = "−50%" },
                        { name = "烧毁后恢复", value = "30 秒" },
                        { name = "精英敌人恢复", value = "15 秒" },
                        { name = "具名敌人恢复", value = "10 秒" },
                    },
                },
                {
                    name = "护盾爆炸",
                    values = {
                        { name = "伤害，占敌人生命值", value = "30%" },
                        { name = "半径", value = "15 米" },
                    },
                },
            },
        },
    },
    rules = {
        {
            name = "团队",
            text = { "队长能决定团队的全域事件启动状态。" },
        },
        {
            name = "匹配",
            text = { "在匹配时，你会自动和其他开启全域事件的特工们组队。" },
        },
        {
            name = "奖励",
            text = { "全域事件每天都会有新的挑战。完成这些挑战以推进全域事件分阶并获得奖励。", "奖励可以通过在行动基地、避风港、城堡或大桥聚落的季度商人，或在“暂停”菜单的“赛季”页中领取。如果你未在该全域事件结束前领取奖励，它们会自动移至你的信箱。" },
        },
        {
            name = "地点",
            text = { "全域事件启动后，其影响会遍及华盛顿特区、曼哈顿下城与偏远的任务区域。", "注意：暗区、冲突战、远征、掠夺战、倒计时行动、逃出生天以及入侵不受全域事件的影响。" },
        },
    },
}
