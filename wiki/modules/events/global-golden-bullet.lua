return {
    event = {
        id = "entry-e03ce5ea6afadf5c000386e27d32d09c",
        definition = "golden-bullet",
        rule = "golden-bullet-21276795aec95bbd",
        seasons = { "y8s4" },
        category = "global",
        priority = 3,
        start = 1800950400,
        finish = 1801555200,
        name = "黄金子弹",
        kind = "全域事件",
        target = "event-global-golden-bullet",
        image = "TD2-UI-GoldenBullet-Background.jpg",
        icon = "TD2-UI-GlobalEventGoldenbullet-Icon.png",
    },
    definition = "golden-bullet",
    name = "黄金子弹",
    icon = "TD2-UI-GlobalEventGoldenbullet-Icon.png",
    art = "TD2-UI-GlobalEventGoldenBullet-Overview-Background.jpg",
    summary = "部分敌人所持有的“黄金子弹”能够对战略局特工造成极大伤害。将这些敌人击倒即可将黄金子弹收入囊中，并有机会强化友方特工！<br><br>参与并完成挑战来获得奖励吧！",
    track = {
        {
            threshold = 1,
            item = { uid = "B3CF2E925F33926800036AE90061C77A", name = "最后一发", kind = "臂章" },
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
            item = { uid = "B3CF2E925F33A43E0003AE0B083532C0", name = "黄金枪", kind = "背包挂饰" },
            alternate = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 50,
            item = { uid = "E03CE5EA6ACCD74B000384385D70A5A4", name = "线索捕手面具", kind = "服装" },
            alternate = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
    },
    days = {
        {
            day = 1,
            tasks = {
                { uid = "B3CF2E925EB3F31200037944DE52401E", task = "使用黄金子弹爆头击杀敌人", amount = 50, stars = 4 },
                { uid = "4F7DD4CF6A9FE1660003806E996A7543", task = "使用黄金子弹在近距离消灭敌人", amount = 50, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A300038076E6C132A4", task = "在敌人拥有黄金子弹时击杀对方", amount = 30, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A30003807EFD6E1C76", task = "使用黄金链接歼灭敌人", amount = 100, stars = 3 },
                { uid = "B3CF2E925EB3F3120003794C05D1A526", task = "歼灭精英黯牙", amount = 25, stars = 2 },
                { uid = "B3CF2E925EB3F3120003794E623A9C1C", task = "以困难或更高的难易度来完成任意主线任务", amount = 1, stars = 1 },
            },
        },
        {
            day = 2,
            tasks = {
                { uid = "B3CF2E925EB3F312000379505D7BFFB0", task = "使用黄金子弹，用随身武器击杀敌人", amount = 50, stars = 4 },
                { uid = "4F7DD4CF6A9FE16600038070166518B8", task = "使用黄金子弹在静止状态下消灭敌人", amount = 50, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A3000380782B1674DF", task = "在老练敌人拥有黄金子弹时击杀对方", amount = 15, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A300038080242D2305", task = "使用黄金链接歼灭老练敌人", amount = 20, stars = 3 },
                { uid = "B3CF2E925EB3F312000379588E9FE1C9", task = "击杀精英真实之子", amount = 25, stars = 2 },
                { uid = "B3CF2E925EB3F3120003795A8F200851", task = "以困难或更高的难易度来完成任意入侵任务", amount = 1, stars = 1 },
            },
        },
        {
            day = 3,
            tasks = {
                { uid = "B3CF2E925EB3F3120003795CA73AF4C8", task = "使用黄金子弹通过专长武器击杀敌人", amount = 50, stars = 4 },
                { uid = "4F7DD4CF6A9FE1660003807255266554", task = "使用黄金子弹在非静止状态下消灭敌人", amount = 50, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A30003807A1B803047", task = "在精英敌人拥有黄金子弹时击杀对方", amount = 10, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A300038082FE5A9A54", task = "使用黄金链接歼灭精英敌人", amount = 10, stars = 3 },
                { uid = "B3CF2E925EB3F312000379640A56D139", task = "击杀精英鬣狗", amount = 25, stars = 2 },
                { uid = "B3CF2E925EB3F312000379665C612ADF", task = "以挑战或更高的难易度来完成任意主线任务", amount = 1, stars = 1 },
            },
        },
        {
            day = 4,
            tasks = {
                { uid = "B3CF2E925EB3F312000379686E5DB4E5", task = "使用黄金子弹击杀精英敌人", amount = 50, stars = 4 },
                { uid = "4F7DD4CF6A9FE1660003807479A237A8", task = "使用黄金子弹在 50 米外消灭敌人", amount = 50, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A30003807CC821B37D", task = "在具名敌人拥有黄金子弹时击杀对方", amount = 3, stars = 2 },
                { uid = "4F7DD4CF6A9FE1A300038084C4F79E3F", task = "使用黄金链接歼灭具名敌人", amount = 2, stars = 3 },
                { uid = "B3CF2E925EB3F31200037970AF0CFC5E", task = "击杀具名敌人", amount = 10, stars = 2 },
                { uid = "B3CF2E925EB3F31200037972337B4D5B", task = "以困难或更高的难易度通关任意据点", amount = 1, stars = 1 },
            },
        },
    },
}
