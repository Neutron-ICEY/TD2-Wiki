return {
    event = {
        id = "entry-e03ce5ea6afad5a40003869db0799164",
        definition = "ambush",
        rule = "ambush-491d032663022fcc",
        seasons = { "y8s4" },
        category = "global",
        priority = 3,
        start = 1798531200,
        finish = 1799136000,
        name = "伏击",
        kind = "全域事件",
        target = "event-global-ambush",
        image = "TD2-UI-Ambush-Background.jpg",
        icon = "TD2-UI-GlobalEvent-Icon.png",
    },
    definition = "ambush",
    name = "伏击",
    icon = "TD2-UI-GlobalEvent-Icon.png",
    art = "TD2-UI-GlobalEventAmbush-Overview-Background.jpg",
    summary = "全新稳定背带原型，能使特工在静止状态下造成更多伤害",
    track = {
        {
            threshold = 1,
            item = { uid = "B3CF2E925F7EC77E0003788FA5F8EBAD", name = "优化贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 5,
            item = { uid = "83ED36DA5E1D84C500084C2050DBCCD3", name = "装备制作物贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 10,
            item = { uid = "83ED36DA5E1D7DD00003526F51BBF5AB", name = "武器制作物贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 15,
            item = { uid = "E03CE5EA6AEC544D0003867ECDB73769", name = "赛季贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 20,
            item = { uid = "E03CE5EA696667D40003E248DA76D408", name = "壕沟面具", kind = "服装" },
            alternate = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 25,
            item = { uid = "83ED36DA5E17269E00034F54FFF55361", name = "具名贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 30,
            item = { uid = "E03CE5EA6AEC544D0003867ECDB73769", name = "赛季贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 35,
            item = { uid = "B3CF2E925F7EC77E0003788FA5F8EBAD", name = "优化贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 40,
            item = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 50,
            item = { uid = "843210E16AE302E3000386302C6737EA", name = "威望奇特零件贮藏箱", kind = "贮藏箱" },
        },
    },
    days = {
        {
            day = 1,
            tasks = {
                { uid = "843210E1696A2FF3000373552BB436D2", task = "在静止状态下使用技能消灭敌人", amount = 150, stars = 4 },
                { uid = "843210E1697796CF000552E6FB75C270", task = "在静止状态下使用手雷消灭敌人", amount = 50, stars = 3 },
                { uid = "843210E1697796CF000552E8B67409D1", task = "在静止状态下使用突击步枪消灭敌人", amount = 200, stars = 3 },
                { uid = "843210E1697796CF000552EAE272581F", task = "在静止状态下消灭敌人", amount = 200, stars = 3 },
                { uid = "843210E1697796CF000552ECE9829120", task = "在静止状态下使敌人燃烧", amount = 40, stars = 4 },
                { uid = "843210E16A3A3B30000378C0A7990261", task = "以困难或更高的难易度完成主线任务", amount = 1, stars = 2 },
            },
        },
        {
            day = 2,
            tasks = {
                { uid = "843210E16A3A3B30000378C2E74A4B18", task = "在静止状态下消灭精英敌人", amount = 40, stars = 2 },
                { uid = "843210E16A3A3B30000378C4039564EF", task = "在静止状态下使用霰弹枪消灭敌人", amount = 200, stars = 4 },
                { uid = "843210E16A3A3B30000378C6CA3041B1", task = "在静止状态下消灭流亡者", amount = 80, stars = 3 },
                { uid = "843210E16A3A3B30000378C889F9738B", task = "完成悬赏", amount = 10, stars = 2 },
                { uid = "843210E16A3A3B30000378CA0064E149", task = "在静止状态下近战击杀敌人", amount = 20, stars = 3 },
                { uid = "843210E16A3A3B30000378CC7D5578B6", task = "以困难或更高的难易度完成任意入侵任务", amount = 1, stars = 2 },
            },
        },
        {
            day = 3,
            tasks = {
                { uid = "843210E16A3A3B30000378CE9A2CD3E7", task = "在静止状态下使用精确射手步枪消灭敌人", amount = 200, stars = 4 },
                { uid = "843210E16A3A3B30000378D0E239925A", task = "在静止状态下爆头消灭敌人", amount = 200, stars = 4 },
                { uid = "843210E16A3A3B30000378D28B9BFB1B", task = "在静止状态下使用步枪消灭敌人", amount = 150, stars = 3 },
                { uid = "843210E16A3A3B30000378D46FCE8566", task = "在静止状态下消灭战争猎犬", amount = 30, stars = 2 },
                { uid = "843210E16A3A3B30000378D6E9B0813B", task = "在静止状态下消灭无人机", amount = 50, stars = 3 },
                { uid = "843210E16A3A3B30000378D8E83D672D", task = "以挑战或更高的难易度完成主线任务", amount = 1, stars = 3 },
            },
        },
        {
            day = 4,
            tasks = {
                { uid = "843210E16A3A3B30000378DA0779CBE4", task = "在静止状态下使用轻机枪消灭敌人", amount = 200, stars = 3 },
                { uid = "843210E16A3A3B30000378DCEE1B4B15", task = "在静止状态下消灭真实之子", amount = 80, stars = 3 },
                { uid = "843210E16A3A3B30000378DE246CA304", task = "在静止状态下使用专长武器消灭敌人", amount = 50, stars = 3 },
                { uid = "843210E16A3A3B30000378E01FE40F64", task = "在静止状态下消灭具名敌人", amount = 5, stars = 2 },
                { uid = "843210E16A3A3B30000378E2A839532E", task = "在静止状态下通过攻击弱点击杀敌人", amount = 100, stars = 4 },
                { uid = "843210E16A3A3B30000378E421EB9BE1", task = "以挑战或更高的难易度完成一个据点任务", amount = 1, stars = 3 },
            },
        },
    },
}
