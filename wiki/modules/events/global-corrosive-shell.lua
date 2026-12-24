return {
    event = {
        id = "entry-e03ce5ea6ae871f30003f3e5dfefc87b",
        definition = "corrosive-shell",
        rule = "corrosive-shell-416fa6d111981ecb",
        seasons = { "y8s4" },
        category = "global",
        priority = 3,
        start = 1796112000,
        finish = 1796716800,
        name = "腐蚀躯壳",
        kind = "全域事件",
        target = "event-global-corrosive-shell",
        image = "TD2-UI-CorrosiveShell-Background.jpg",
        icon = "TD2-UI-CorrosionGlobalEvent-Icon.png",
    },
    definition = "corrosive-shell",
    name = "腐蚀躯壳",
    icon = "TD2-UI-CorrosionGlobalEvent-Icon.png",
    art = "TD2-UI-GlobalEventCorrosiveShell-Overview-Background.jpg",
    summary = "敌方势力装备了防弹化学护盾。利用状态效果将其击破，便可触发毒性反应，并获得腐蚀动量增益！",
    track = {
        {
            threshold = 1,
            item = { uid = "83ED36DA5E17269E00034F54FFF55361", name = "具名物品贮藏箱", kind = "贮藏箱" },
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
            threshold = 30,
            item = { uid = "83ED36DA5E17269E00034F54FFF55361", name = "具名物品贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 40,
            item = { uid = "E03CE5EA6AEC544D0003867ECDB73769", name = "赛季贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 50,
            item = { uid = "B3CF2E925F7EC77E0003788FA5F8EBAD", name = "优化贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 60,
            item = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
        {
            threshold = 70,
            item = { uid = "E03CE5EA69F0C8FF000933581B07580F", name = "腐蚀面具", kind = "服装" },
            alternate = { uid = "83ED36DA5E172BF1000353E05A97DA11", name = "奇特贮藏箱", kind = "贮藏箱" },
        },
    },
    days = {
        {
            day = 1,
            tasks = {
                { uid = "4F7DD4CF69CD03B70003764A88137161", task = "消灭被腐蚀的敌人", amount = 120, stars = 2 },
                { uid = "4F7DD4CF69CD03B70003764B3AB537E8", task = "使用流血状态效果击破腐蚀躯壳", amount = 25, stars = 3 },
                { uid = "4F7DD4CF69CD03B70003764CCD7FEE9E", task = "在腐蚀动量生效状态下消灭敌人", amount = 100, stars = 3 },
                { uid = "4F7DD4CF69CD03B70003764DDEAA5CF9", task = "消灭被腐蚀的鬣狗或真实之子", amount = 100, stars = 2 },
                { uid = "4F7DD4CF69CD03B70003764ECD21A634", task = "自身受腐蚀减益影响时消灭敌人", amount = 20, stars = 4 },
                { uid = "4F7DD4CF69CD03B70003764F5EB8C20F", task = "以困难或更高的难易度完成主线任务", amount = 1, stars = 2 },
            },
        },
        {
            day = 2,
            tasks = {
                { uid = "4F7DD4CF69CD03B7000376522090029F", task = "消灭被腐蚀的老练敌人", amount = 60, stars = 2 },
                { uid = "4F7DD4CF69CD03B700037653B8A01438", task = "使用燃烧状态效果击破腐蚀躯壳", amount = 25, stars = 3 },
                { uid = "4F7DD4CF69CD03B700037654DAA17C68", task = "在腐蚀动量生效状态下使用随身武器消灭敌人", amount = 20, stars = 3 },
                { uid = "4F7DD4CF69CD03B7000376553A4442B9", task = "消灭被腐蚀的净化者", amount = 60, stars = 2 },
                { uid = "4F7DD4CF69CD03B7000376569A603B94", task = "自身受腐蚀影响时消灭老练敌人", amount = 10, stars = 4 },
                { uid = "4F7DD4CF69CD03B70003765722D9FD34", task = "以困难或更高的难易度完成任意入侵任务", amount = 1, stars = 2 },
            },
        },
        {
            day = 3,
            tasks = {
                { uid = "4F7DD4CF69CD03B70003765A7024780E", task = "消灭被腐蚀的精英敌人", amount = 40, stars = 4 },
                { uid = "4F7DD4CF69CD03B70003765B9DF91B63", task = "使用致盲状态效果击破腐蚀躯壳", amount = 25, stars = 3 },
                { uid = "4F7DD4CF69CD03B70003765C3A2D24B8", task = "在腐蚀动量生效状态下使用专长武器消灭敌人", amount = 20, stars = 3 },
                { uid = "4F7DD4CF69CD03B70003765DCBCC79D6", task = "消灭被腐蚀的赖克斯帮", amount = 60, stars = 2 },
                { uid = "4F7DD4CF69CD03B70003765E987B8CA9", task = "自身受腐蚀影响时消灭精英敌人", amount = 5, stars = 4 },
                { uid = "4F7DD4CF69CD03B70003765FCD0CBEC6", task = "以挑战或更高的难易度完成主线任务", amount = 1, stars = 3 },
            },
        },
        {
            day = 4,
            tasks = {
                { uid = "4F7DD4CF69CD03B70003766272A74F5C", task = "消灭被腐蚀的具名敌人", amount = 5, stars = 4 },
                { uid = "4F7DD4CF69CD03B700037663DAF53540", task = "使用诱捕状态效果击破腐蚀躯壳", amount = 25, stars = 3 },
                { uid = "4F7DD4CF69CD03B700037664FEDFB3B6", task = "在腐蚀动量生效状态下用技能消灭敌人", amount = 20, stars = 3 },
                { uid = "4F7DD4CF69CD03B70003766524672D60", task = "消灭被腐蚀的黯牙", amount = 60, stars = 2 },
                { uid = "4F7DD4CF69CD03B7000376666CF25B1F", task = "自身受腐蚀影响时消灭具名敌人", amount = 1, stars = 4 },
                { uid = "4F7DD4CF69CD03B7000376671FDE3CF4", task = "以挑战或更高的难易度完成一个据点任务", amount = 1, stars = 3 },
            },
        },
    },
}
