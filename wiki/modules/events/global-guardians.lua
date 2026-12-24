return {
    event = {
        id = "entry-e03ce5ea6afad658000386a50d09cc73",
        definition = "guardians",
        rule = "guardians-dcbdd39e28a9b20b",
        seasons = { "y8s4" },
        category = "global",
        priority = 3,
        start = 1799740800,
        finish = 1800345600,
        name = "守护者",
        kind = "全域事件",
        target = "event-global-guardians",
        image = "TD2-UI-Guardians-Background.jpg",
        icon = "TD2-UI-GlobalEventGuardian-Icon.png",
    },
    definition = "guardians",
    name = "守护者",
    icon = "TD2-UI-GlobalEventGuardian-Icon.png",
    art = "TD2-UI-GlobalEventGuardians-Overview-Background.jpg",
    summary = "还在实验中的新型防护技术已大举投入街头，所有势力都用它武装了自己。<br>投入战场并完成挑战以获得奖励！",
    track = {
        {
            threshold = 1,
            item = { uid = "B3CF2E925E186D250003556EF88C0A9C", name = "守护破坏者", kind = "臂章" },
            alternate = { uid = "83ED36DA5E17269E00034F54FFF55361", name = "具名物品贮藏箱", kind = "贮藏箱" },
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
            item = { uid = "B3CF2E925F7EC77E0003788FA5F8EBAD", name = "优化贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 25,
            item = { uid = "83ED36DA5E17269E00034F54FFF55361", name = "具名物品贮藏箱", kind = "贮藏箱" },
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
            item = { uid = "B3CF2E925E186D3300035572215E1E96", name = "完美防御", kind = "背包挂饰" },
            alternate = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
    },
    days = {
        {
            day = 1,
            tasks = {
                { uid = "D252C83C5CFA404A00038A9E7AD33082", task = "歼灭守护者", amount = 200, stars = 4 },
                { uid = "D24F843F5CC962C400033EEE661CD412", task = "利用守护者的增益效果消灭敌人", amount = 100, stars = 3 },
                { uid = "D252C83C5CF9408100038A22A7BB5A9B", task = "借由攻击守护者的弱点以破坏敌方防护", amount = 50, stars = 2 },
                { uid = "D252C83C5CF9408100038A24335A49FD", task = "利用一名守护者的爆炸使敌方受到伤害", amount = 50, stars = 2 },
                { uid = "D252C83C5CFA806C00038B41C705035E", task = "以偏移防弹护盾歼灭守护者", amount = 20, stars = 2 },
                { uid = "D24F843F5CC962C400033EEA4C453632", task = "以一般或更高的难易度完成任意主线任务", amount = 1, stars = 1 },
            },
        },
        {
            day = 2,
            tasks = {
                { uid = "D24F843F5CC9636400033EF4A3F0A1AB", task = "以爆头歼灭守护者", amount = 100, stars = 4 },
                { uid = "D252C83C5CFA3FB400038A9160A33BAF", task = "干扰守护者", amount = 30, stars = 3 },
                { uid = "D252C83C5CFA3FB400038A93F5F5C885", task = "近战攻击受到保护的敌人", amount = 30, stars = 2 },
                { uid = "D252C83C5CFA3FB400038A95C64F3205", task = "歼灭老练守护者", amount = 50, stars = 2 },
                { uid = "D24F843F5CC9636400033EF2741232A6", task = "以困难或更高的难易度完成主线任务", amount = 1, stars = 2 },
                { uid = "D252C83C5CFA806C00038B4BE188CAC8", task = "击杀精英鬣狗", amount = 25, stars = 1 },
            },
        },
        {
            day = 3,
            tasks = {
                { uid = "D252C83C5CFA81E100038B4FBF9F2CC8", task = "利用守护者的爆炸对另一名守护者造成伤害", amount = 3, stars = 4 },
                { uid = "D24F843F5CC9642F00033F02F1B6DB80", task = "摧毁一名守护者的弱点", amount = 50, stars = 3 },
                { uid = "D252C83C5CFA75EA00038B31CA60D3C3", task = "在敌方防护被破坏时造成伤害", amount = 100, stars = 2 },
                { uid = "D24F843F5CC963EC00033EF8A04B4DE6", task = "以挑战或更高的难易度完成主线任务", amount = 1, stars = 2 },
                { uid = "D252C83C5CFA75EA00038B337E7631D0", task = "使用专长武器歼灭守护者", amount = 25, stars = 1 },
                { uid = "D252C83C5CFA75EA00038B2F06D81FEB", task = "让守护者着火", amount = 30, stars = 1 },
            },
        },
        {
            day = 4,
            tasks = {
                { uid = "D252C83C5CFA81E100038B553896CA14", task = "利用守护者的增益效果击杀老练敌人", amount = 50, stars = 4 },
                { uid = "D252C83C5CFA795500038B3733D6C477", task = "以技能击杀消灭老练守护者", amount = 25, stars = 2 },
                { uid = "D252C83C5CFA806C00038B3F172B40FC", task = "以手雷击杀守护者", amount = 10, stars = 2 },
                { uid = "D252C83C5CFA795500038B35FE471F1A", task = "歼灭流亡者守护者", amount = 20, stars = 2 },
                { uid = "D24F843F5CC9648F00033F081BD4655E", task = "以困难或更高的难易度通关任意据点", amount = 1, stars = 2 },
                { uid = "D252C83C5CFA795500038B396E237C43", task = "击杀黯牙守护者", amount = 25, stars = 1 },
            },
        },
    },
}
