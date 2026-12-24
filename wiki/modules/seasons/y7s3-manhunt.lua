return {
    target = "安德森将军",
    level = 40,
    weeks = {
        {
            week = 1,
            uid = "FD24090568F102AE0003D262872415E9",
            start = 1764662400,
            hvt = false,
            title = "侦察 1",
            ordered = true,
            intel = "黯牙已经切断了提供给真实之子的补给。平民正在遭受无休止的袭击，资源也在急剧减少。",
            tasks = {
                {
                    uid = "FD24090568F0E4820003D24ADDBEB483",
                    task = "解放东区广场的控制点。",
                    amount = 2,
                    clue = "“圆环”安全藏身处请求协助清理该区域的真实之子。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F0E56B0003D252245BACBD",
                    task = "在东区广场完成一次空投物资任务。",
                    amount = 1,
                    clue = "我们正在运输空投物资来协助进行资源的补充，需要你前往支援。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F7A9CD0003D2A24A5B0FB0",
                    task = "向城堡商人出售装备或武器。",
                    amount = 10,
                    clue = "城堡聚落请求我们提供额外资源，以辅助抵御未来的袭击。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 1, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
            },
            recording = {
                uid = "FD24090568FA546E00061B4DEE17A496",
                title = "整顿",
                description = "安德森召见副官，质询资源分配问题。",
                duration = "39.118",
                turns = {
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "0.0", stop = "1.705", text = "您找我吗，长官？" },
                        },
                        en = {
                            { at = "0.0", stop = "1.705", text = "You wanted to speak with me, sir?" },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "1.705", stop = "9.041", text = "啊是的，中尉。我在核对数据。训练中心三箱，铸造厂八箱，似乎有点过量。" },
                        },
                        en = {
                            { at = "1.705", stop = "9.041", text = "Ah yes, Lieutenant. I've been looking at the numbers.<br>Three crates to the training center, eight to the Foundry. It seems excessive." },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "9.041", stop = "13.921", text = "将军，恕我直言。充足的武器和口粮供应能保证士气稳定。" },
                        },
                        en = {
                            { at = "9.041", stop = "13.921", text = "With respect, General. A healthy supply of weapons and rations<br>keeps morale steady." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "13.921", stop = "17.661", text = "没错，但我们有没有足够的储备来维持这种消耗速度？" },
                        },
                        en = {
                            { at = "13.921", stop = "17.661", text = "Yes, but do we have the reserves to keep up with this pace?" },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "17.665001", stop = "18.965", text = "……长官，发生什么问题了吗？" },
                        },
                        en = {
                            { at = "17.665001", stop = "18.965", text = "... Is everything alright, sir?" },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "18.965", stop = "26.145", text = "处理完这次的混乱之前会有一些延误。在此期间，未经我的允许，不要转移任何东西。" },
                        },
                        en = {
                            { at = "18.965", stop = "26.145", text = "There'll be some delays until this disruption has been dealt with.<br>In the meantime, nothing moves without my authorization." },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "26.15", stop = "27.06", text = "遵命，将军。" },
                        },
                        en = {
                            { at = "26.15", stop = "27.06", text = "Yes, General." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "27.06", stop = "33.669003", text = "还有一件事情，中尉。我要求你管理好手下部队。现在是紧要关头，明白了吗？" },
                        },
                        en = {
                            { at = "27.06", stop = "33.669003", text = "And one more thing, Lieutenant. I expect you to keep the troops<br>in line. Too much is at stake now, you hear?" },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "33.669003", stop = "38.369003", text = "我理解现在的情况，长官。我会全力……呃，支持。" },
                        },
                        en = {
                            { at = "33.669003", stop = "38.369003", text = "I understand the situation, sir. You have my, err...<br>full support." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "38.374004", stop = "39.114004", text = "就这样吧。" },
                        },
                        en = {
                            { at = "38.374004", stop = "39.114004", text = "That'll be all." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout01-enUS.ogg",
                voice = "1bcbcbb84855bb486577885004bbaacbb44bb38baaab7bcb8abb79abbbab86001bc889cb455b9767bbb966b8a92000bb6056007bb61bababbb500938caa575b957601000797cabcc5b80ba2625b8996308bbc7b9a6baaaa6ac98b9aabbb889759977bba973b8700008bbb98ab8785a92aabbaaa9499a99aa8597a88c78a0a865a9675400008c9baabaaa858a40000cc99b979bbbb74babb9876866877649868a868778559689617524100000abcbcb6aba97009bb4abbcca74baa8aabaa5aa86a88720000bc66399442000bbcacbbbbb60abbaaa36b9a9530000000ba870c75ba95b1a489b579bbbbba96400000000038ccb298b7458b46ba984aba001cbbb69baa97a9ab997869a7300000021100000abba8aa9500000ba95003caa78aa50009cb99ab9960",
            },
        },
        {
            week = 2,
            uid = "FD24090568F102AE0003D263D22DCC36",
            start = 1765267200,
            hvt = false,
            title = "侦察 2",
            ordered = true,
            intel = "一群前联合作战部队成员请求我们协助其从真实之子处逃离。",
            tasks = {
                {
                    uid = "FD24090568F7B9870003D2ACCD9445A2",
                    task = "消灭 25 名真实之子。",
                    amount = 25,
                    clue = "叛逃者需要我们清理掉真实之子。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F7B9910003D2B4B931A5C8",
                    task = "完成真实之子活动。",
                    amount = 3,
                    clue = "我们得牵制住真实之子，让叛逃者得以脱身。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F7B99A0003D2BCE5271BEF",
                    task = "完成一次救援行动。",
                    amount = 1,
                    clue = "一群平民因为协助叛逃者而被俘获了，我们必须救出他们。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 1, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
            },
            recording = {
                uid = "FD24090568FA55D000061B96460B6390",
                title = "卑躬屈膝",
                description = "真实之子士兵在讨论安德森在黯牙盟约失败后不愿开诚布公的话题。",
                duration = "28.85",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "2.63", text = "安德森还在死守真相。" },
                        },
                        en = {
                            { at = "0.0", stop = "2.63", text = "Anderson's keeping the truth close to his chest." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "2.6350002", stop = "6.9000006", text = "我只知道大家本来能在战利品里面游泳，现在只能刮着吃口粮包咯。" },
                        },
                        en = {
                            { at = "2.6350002", stop = "6.9000006", text = "All I know is we've gone from drowning in spoils to scraping out<br>ration packs." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "6.9000006", stop = "13.16", text = "他八成想和索寇罗娃修一下烂摊子，指望没人看出他搞出的一团乱。" },
                        },
                        en = {
                            { at = "6.9000006", stop = "13.16", text = "He's probably trying to patch up that shit with Sokolova.<br>Hoping nobody notices the mess he made." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "13.16", stop = "15.317001", text = "他早就忘了在战壕里流血的感觉了。" },
                        },
                        en = {
                            { at = "13.16", stop = "15.317001", text = "He's forgotten what it's like to bleed in the trenches." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "15.317001", stop = "17.747001", text = "说不定他连自己都忘了。" },
                        },
                        en = {
                            { at = "15.317001", stop = "17.747001", text = "Maybe he even forgot himself." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "17.747002", stop = "19.717001", text = "那我们他妈的在为什么而战！？为索寇罗娃吗？" },
                        },
                        en = {
                            { at = "17.747002", stop = "19.717001", text = "Then what the hell are WE fighting for!? Her?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "19.717001", stop = "26.777", text = "要我猜？那估计整个盟约都是场阴谋，一边让我们内部分散瓦解，一边又严加控制。" },
                        },
                        en = {
                            { at = "19.717001", stop = "26.777", text = "My best guess? This whole alliance was just a scheme to break us<br>down and chain us tight." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "26.777", stop = "28.847", text = "无论如何，安德森算是完了。" },
                        },
                        en = {
                            { at = "26.777", stop = "28.847", text = "Either way, Anderson's done." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout02-enUS.ogg",
                voice = "5baa8b96ab8bb85ac838ca7178761aaa76420008cbbaaa9968899a78989aa9999780aaaa985008985ba3aba07bb98770baa586109ca70000000ab9b76cb9a5a98960008c96aa0aa88b696aa19aba46600000bbaacbbbbaabba87a299ba366678510000a7a9ca7aa94aa5a59aa9a99ba98867409dbb9a950008cb9a6799bb9a968cb74020000aa9baaa98ab92ba96177500abba008caaca44aba75300000000c9779ccbbb9ababaaa9867919b39a757cbbbbb82501a70bb87ca50abaaba8442a68aaabba60ab9602000aabacba700000002abba78735ba8730",
            },
        },
        {
            week = 3,
            uid = "FD24090568F102AE0003D2645567E7DF",
            start = 1765872000,
            hvt = false,
            title = "侦察 3",
            ordered = true,
            intel = "一名真实之子中尉联络了战略局，声称掌握着重要情报，但交换条件是补给和安全保障。",
            tasks = {
                {
                    uid = "FD24090568FA1667000387C4599223D9",
                    task = "完成真实之子活动。",
                    amount = 3,
                    clue = "只要发现真实之子有所行动，就进行破坏。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F7BB670003D2D2CB8CD5D7",
                    task = "完成真实之子资源护送。",
                    amount = 1,
                    clue = "中尉提供了真实之子补给线的情报，我们必须将其斩断。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD240905690359800003BB893DE54652",
                    task = "向西波托马克公园的控制点捐赠资源。",
                    amount = 150,
                    clue = "中尉要求将补给运往西波托马克公园的控制点。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 2, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA563E00061BA50A951B30",
                title = "监视",
                description = "几名真实之子的安保人员轮流查看监控录像。",
                duration = "38.198",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "1.02", text = "快看那个。" },
                        },
                        en = {
                            { at = "0.0", stop = "1.02", text = "Would you look at that." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "1.0250001", stop = "2.2750001", text = "哪个？" },
                        },
                        en = {
                            { at = "1.0250001", stop = "2.2750001", text = "What?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "2.2800002", stop = "5.21", text = "四号监控。有人在墙上涂鸦。" },
                        },
                        en = {
                            { at = "2.2800002", stop = "5.21", text = "Cam four. Guy's spraying graffiti on the wall." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "5.21", stop = "6.21", text = "大惊小怪。" },
                        },
                        en = {
                            { at = "5.21", stop = "6.21", text = "Big whoop." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "6.21", stop = "14.19", text = "我肯定在哪儿看到过这个标志……说起来，大概在我十三四岁的时候，我经常和哥们溜到学校屋顶飞叶子。" },
                            { at = "14.19", stop = "20.1", text = "有天晚上飞了太多上头了，直接在天窗上搞了个丁丁涂鸦。第二天早上全班都看到了这出惊喜。" },
                        },
                        en = {
                            { at = "6.21", stop = "12.13", text = "Swear I've seen that sign before... Reminds me. When I was 13?<br>14? My buddy and I used to sneak onto the school roof to get" },
                            { at = "12.13", stop = "20.1", text = "baked. One night, we had way too much Buddha Cheese and sprayed a<br>dick on the skylight. Class got a nice surprise the next morning." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "20.103", stop = "22.563", text = "哈……厉害了。" },
                        },
                        en = {
                            { at = "20.103", stop = "22.563", text = "Hah... Cool." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "22.563", stop = "25.068", text = "什么叫“厉害了”？明明是牛炸了，老兄。" },
                        },
                        en = {
                            { at = "22.563", stop = "25.068", text = "Whatta you mean \"cool\"? It was awesome, dude." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "25.068", stop = "26.588", text = "行……牛炸了。" },
                        },
                        en = {
                            { at = "25.068", stop = "26.588", text = "Yeah, right... Awesome." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "26.593", stop = "30.523", text = "那可不……你看那边是怎么回事？八号监控。他们是在乱搞吗？" },
                        },
                        en = {
                            { at = "26.593", stop = "30.523", text = "Damn straight... Hey, what's going on there? Cam eight.<br>Are they making out?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "30.528", stop = "35.078", text = "妈的，我恨死监控任务了。我的脑子都快烂掉了。" },
                        },
                        en = {
                            { at = "30.528", stop = "35.078", text = "Fuck, I hate surveillance duty. My brain's rotting in here." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "35.078", stop = "36.748", text = "哈……厉害了。" },
                        },
                        en = {
                            { at = "35.078", stop = "36.748", text = "Hah... Cool." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "36.753", stop = "38.198", text = "去你妈的。" },
                        },
                        en = {
                            { at = "36.753", stop = "38.198", text = "Fuck you." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout03-enUS.ogg",
                voice = "0a7cb8a9baa6000008bba830110000000002bb920cbb850000009bb710caaab42baba9aaaa90000cc67aba3000000016bccb725ccb800abb974aaa800000000000bbcba7bab920ab4bbba5b79bbbb600221100aacababaa395ab6baa55ababb659b80bab41200000abbaaa977cbbbababbb92ab85aab66ab7b54ba80bb5bab75aaaaaaa6000000000aba0aabba4a4aaa6bb72baaa94000069b9700355533000abb95007cbb97100000039bcbbba55bcb83000000cc9bba0aa9a960000bcb9ba98207aba635300000b9825bab700030000000000bcb51bbabaab918aaaaa989bab7bba7000008abaa89830000a99868baab858a5aaaaaa53aa99a955baa9300aba9999999993000047b46a00acbbb606b89920000b89b504aaa909a8410000",
            },
        },
        {
            week = 4,
            uid = "FD24090568F102AE0003D265BBE5563B",
            start = 1766476800,
            hvt = true,
            title = "高价值目标 1",
            ordered = true,
            intel = "安德森将军最忠实的追随者之一，邦格勒少校，正逼近叛逃者。",
            tasks = {
                {
                    uid = "FD24090568F88C660003D6AC3E5BE435",
                    task = "完成一次救援行动。",
                    amount = 1,
                    clue = "一群前联合作战部队人员被抓住了。情报显示邦格勒少校有可能参与其中。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090569035A7F0003BB8CA012FCDF",
                    task = "以任意难度完成“杰佛逊广场”。",
                    amount = 1,
                    clue = "邦格勒少校已下令向杰佛逊广场增派部队，用以严厉打击叛逃行为。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F7C37D0003D6A00769492D",
                    task = "悬赏任务：邦格勒少校",
                    amount = 1,
                    clue = "报告显示，邦格勒少校现位于西南区。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "实战侦查数据", amount = 1, uid = "B3CF2E925F72FA310003783B0C07983E", image = "TD2-Material-FieldReconData-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 3, pool = true },
                { name = "装备与配件池", amount = 2, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                { name = "奇特零件", amount = 3, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA57B200061BC35F7C85C3",
                title = "起义",
                description = "一名真实之子中尉正在审讯一名涉嫌叛逃的成员，问到了呼吁起义的神秘涂鸦。",
                duration = "59.046",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "0.619", text = "&#91;痛苦地闷哼&#93;" },
                        },
                        en = {
                            { at = "0.0", stop = "0.619", text = "&#91;grunts&#93;" },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "0.619", stop = "4.164", text = "安德森只给我下了一个命令：绝不留情。" },
                        },
                        en = {
                            { at = "0.619", stop = "4.164", text = "Anderson's given me one order. Show no mercy." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "4.164", stop = "9.874", text = "这样你眼中的死寂也就说得通了。杀伐太多，一个人就会从内到外腐化。" },
                        },
                        en = {
                            { at = "4.164", stop = "9.874", text = "Explains the dead look in your eyes. Too much killing rots a man<br>from the inside out." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "9.876", stop = "10.953", text = "&#91;痛苦地闷哼&#93;" },
                        },
                        en = {
                            { at = "9.876", stop = "10.953", text = "&#91;grunts&#93;" },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "10.953", stop = "19.743", text = "你说话小心点。今天碰巧我心情好。告诉我想知道的，或许你就能用劳动抵刑，而不是烂在沟里。" },
                        },
                        en = {
                            { at = "10.953", stop = "19.743", text = "You should be more careful. You caught me on a good day.<br>Tell me what I want and maybe you can work off your sentence instead of rotting in a ditch." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "19.743", stop = "24.381", text = "抱歉，中尉。在我看来这也和死了差不多。" },
                        },
                        en = {
                            { at = "19.743", stop = "24.381", text = "Sorry, Lieutenant. That doesn't sound like much of a life to me." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "24.381", stop = "25.29", text = "&#91;痛苦地闷哼&#93;" },
                        },
                        en = {
                            { at = "24.381", stop = "25.29", text = "&#91;grunts&#93;" },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "25.29", stop = "30.9", text = "我只要名字……还是我让兄弟们在坟地给你留个位置？" },
                        },
                        en = {
                            { at = "25.29", stop = "30.9", text = "All I want is names... Or should I tell the boys to reserve a<br>spot for you in the yard?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "30.900002", stop = "42.400002", text = "你以为得到名字就算完了？把墙上的涂鸦刮掉事情就能结束吗？大家已经听到了号召。他们就要来了。" },
                            { at = "42.400002", stop = "46.216003", text = "你和你的安德森哥们注定会失败。" },
                        },
                        en = {
                            { at = "30.900002", stop = "39.570002", text = "You think this ends with names? You can't just scrub graffiti off<br>the walls and hope this goes away. The people have already heard" },
                            { at = "39.570002", stop = "46.216003", text = "the call. They're coming. And you and your boy Anderson are gonna<br>lose." },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "46.216003", stop = "51.886002", text = "真敢说啊，下士。我还真有些希望你能活下来，看看这场闹剧究竟会如何收场。" },
                        },
                        en = {
                            { at = "46.216003", stop = "51.886002", text = "Bold words Corporal. Part of me wishes you'd be around to see how<br>this really ends." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "51.886002", stop = "52.184002", text = "&#91;吐口水&#93;" },
                        },
                        en = {
                            { at = "51.886002", stop = "52.184002", text = "&#91;spits&#93;" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "52.184002", stop = "54.341003", text = "你能得到的只有这个，杂种。" },
                        },
                        en = {
                            { at = "52.184002", stop = "54.341003", text = "That's all you're getting, you son of a bitch." },
                        },
                    },
                    {
                        who = "真实之子中尉",
                        zh = {
                            { at = "54.341003", stop = "59.041003", text = "很好。我会好好享受后面的事情……而你可不会。" },
                        },
                        en = {
                            { at = "54.341003", stop = "59.041003", text = "Good. I'm gonna enjoy this next part... You won't." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout04-enUS.ogg",
                voice = "9cbba87300bbb6aa4b8aba77acbaa98456402430699caabba9a9a97346410004327ca636ab79c389bbaa9544400000111221006a98b4738aaa86bba6395a994696889544ba99baa81530acbba982000000000bc9a8b9998199962770549c8ba8a9987a805a863366666520abbbbcaa99aa99860455aacbba8b985309b6babb2ab86a77b69a76229b78b999ba89999828a8597000025abb85763a9a70983000000000006b09b5a44bb9b78a488a7ba834a9aaa7302333003bbba510000000bbbba99ba9870100aa73bbaa9857100acb8998895ab8a6aa9687998b86862ba936aaaa98aaab9a974000a8986302455420885782966997884999976540000000000109779a4897646a857863898a6aa70889a98765538899908865997769a8500004400808975a899209aa979a897798280aa99740320793799876100000006629568a9701057948aa998896576300000000000000a69a987979a86500ba878bbaa74889a3089855736cbaaaa8a9776795aa89baa8749aa82a71048baa98877657804432100000899728c46bba886ba0979858aa756aa6873207cbb97000000143008ba9ba6aa99bbba88969a860ba98700000012009cc87ba82960000",
            },
        },
        {
            week = 5,
            uid = "FD24090568F102AE0003D2661CC997F3",
            start = 1767081600,
            hvt = false,
            title = "侦察 5",
            ordered = true,
            intel = "真实之子正加紧招募行动，引发了平民聚落的不满。",
            tasks = {
                {
                    uid = "FD24090568F88C140003D6AA5CC9C5D8",
                    task = "完成一次射击练习活动。",
                    amount = 1,
                    clue = "聚落请求进行射击演练，以提升训练效果。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F8AC220003D99EB1A61891",
                    task = "向西南区的控制点捐赠资源。",
                    amount = 75,
                    clue = "在部分居民加入真实之子后，“自由呼唤”安全藏身处亟需物资补给援助。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F897B30003D6B64560D5DF",
                    task = "完成一次真实之子宣传广播任务。",
                    amount = 1,
                    clue = "我们必须阻止真实之子进一步扩散他们的宣传内容。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 1, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
            },
            recording = {
                uid = "FD24090568FA56E200061BB416807931",
                title = "觉醒",
                description = "曾居住于城堡的几位居民讨论加入真实之子的缘由。",
                duration = "38.778",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "2.22", text = "说实话，我都弄不清自己的感觉了。" },
                        },
                        en = {
                            { at = "0.0", stop = "2.22", text = "Honestly, I don't know how I feel anymore." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "2.22", stop = "6.495", text = "你自己的感觉无关紧要，最重要的是坚守自己的原则。" },
                        },
                        en = {
                            { at = "2.22", stop = "6.495", text = "It doesn't matter how you feel. What matters is holding onto your<br>principles." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "6.495", stop = "13.190001", text = "是吗？呃，那问题可能就出在这儿……这比从前好在哪里？城堡虽然有自己的问题，但至少感觉没错。" },
                        },
                        en = {
                            { at = "6.495", stop = "13.190001", text = "Yeah? Well, maybe that's the problem... How is this better than<br>before? The Castle had problems, but at least it felt right." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "13.190001", stop = "21.18", text = "你把事情看得太简单了。这整个一出糟糕的局面不会自行解决，今天不会，明天也不会。这是场耐力游戏。" },
                        },
                        en = {
                            { at = "13.190001", stop = "21.18", text = "You're losing sight of things. This whole fubar situation ain't<br>gonna fix itself today... or tomorrow. It's a long game." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "21.18", stop = "23.06", text = "说不定我已经不想参加他们的“游戏”了。" },
                        },
                        en = {
                            { at = "21.18", stop = "23.06", text = "Maybe I don't wanna play their \"game\" anymore." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "23.06", stop = "25.8", text = "闭嘴吧！你再这么说我们都得死。" },
                        },
                        en = {
                            { at = "23.06", stop = "25.8", text = "Keep quiet! You're gonna get us both killed with that talk." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "25.800001", stop = "29.280001", text = "那样也好。或许我就不用待在这个鬼地方了。" },
                        },
                        en = {
                            { at = "25.800001", stop = "29.280001", text = "Good. Then maybe I wouldn't have to stick around in this<br>hellhole." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "29.280001", stop = "35.000001", text = "听着……要是我说还有其他选择呢？比如一条出路。" },
                        },
                        en = {
                            { at = "29.280001", stop = "35.000001", text = "Look... what if I told you there's another option? A way out." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "35.005001", stop = "35.823", text = "你说。" },
                        },
                        en = {
                            { at = "35.005001", stop = "35.823", text = "I'm listening." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "35.823", stop = "38.773", text = "你听说过“崛起回声”吗？" },
                        },
                        en = {
                            { at = "35.823", stop = "38.773", text = "What do you know about Rising Echo?" },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout05-enUS.ogg",
                voice = "0bcb27c9a5bbaba8ba936cbbab963000007babbbaaaa930baa96000000000bacaab4a679baaabab6796148906585300000bccc94ba0005bcacab00b09bba94100000005bc8b526cbb9baa44bb70000000000b8bb0ba839cbaa70bb9c7a90ba4bba00007caa98b80cbaa01b9994000000a97ab809aaca7595ba79a7a6a983a0700ba70077aa9999898ba15cbabaaaa50100938ba99bbaaa860001baa99840009cbbbbab90a9b81ab999888500004ada025acb98053664870083036846570356200005ccc54000000009ccbbcb6bacab0900a8baba9aa15bb5aa600000ccb3240000000008bb89a3bb97aa70009a8aa97a9308708a7872000000008ca9bba9820005bba700330000acc81bbb7000bb52abbcaaaa85000009aa778baa88a8099079860000",
            },
        },
        {
            week = 6,
            uid = "FD24090568F102AE0003D267A039A420",
            start = 1767686400,
            hvt = false,
            title = "侦察 6",
            ordered = true,
            intel = "一群真实之子叛逃者在逃亡过程中被捕了。",
            tasks = {
                {
                    uid = "FD24090568F8BD180003D9AA61532774",
                    task = "阻止公开处刑。",
                    amount = 1,
                    clue = "我们必须阻止抓捕者处决叛逃人员。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F8BE640003D9B2C54F3D90",
                    task = "占领“太阳能发电站”控制点。",
                    amount = 1,
                    clue = "叛逃者请求我们协助占领太阳能发电站的一处控制点。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090569035C930003BB9B3CD6FCDF",
                    task = "完成真实之子悬赏。",
                    amount = 2,
                    clue = "一些真实之子军官正计划对叛逃者展开报复行动。去把他们干掉。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 2, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA581900061BD2CB078B9F",
                title = "满堂彩",
                description = "一支真实之子小队突袭了一栋建筑，怀疑其中有叛逃者在举行不良集会。",
                duration = "41.119",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "0.8", text = "准备好了吗？" },
                        },
                        en = {
                            { at = "0.0", stop = "0.8", text = "Ready?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.8", stop = "4.0", text = "好——破门！快、快、快！" },
                        },
                        en = {
                            { at = "0.8", stop = "4.0", text = "Alright -- breach! Go, go, go!" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "4.0", stop = "5.608", text = "手他妈的都举起来！" },
                        },
                        en = {
                            { at = "4.0", stop = "5.608", text = "Get your fucking hands in the air!" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "5.608", stop = "7.474", text = "惊不惊喜，混蛋！" },
                        },
                        en = {
                            { at = "5.608", stop = "7.474", text = "Surprise motherfuckers!" },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "7.474", stop = "9.134", text = "呜啊！到底他妈怎么回事？" },
                        },
                        en = {
                            { at = "7.474", stop = "9.134", text = "Whoa! What the hell is this?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "9.134", stop = "12.392", text = "派对结束了！你们这些叛徒赶紧给我滚出来！" },
                        },
                        en = {
                            { at = "9.134", stop = "12.392", text = "Party's over! Get your traitor-asses out front!" },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "12.392", stop = "16.582", text = "叛徒？我们只是在打牌而已，蠢货。还是说你们连赌博都禁了？" },
                        },
                        en = {
                            { at = "12.392", stop = "16.582", text = "Traitors? We're playing cards dumbass. Or did you ban gambling?" },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "16.582", stop = "18.08", text = "喂，搞什么鬼！？" },
                        },
                        en = {
                            { at = "16.582", stop = "18.08", text = "Hey, what the hell!?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "18.08", stop = "20.45", text = "呃，看起来没什么问题，中士。" },
                        },
                        en = {
                            { at = "18.08", stop = "20.45", text = "Uhm, looks clean, Sergeant." },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "20.45", stop = "24.305", text = "说过了！这里唯一危险的就是科马克那张扑克脸。" },
                        },
                        en = {
                            { at = "20.45", stop = "24.305", text = "Told you! The only danger here is Cormack's poker face." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "24.305", stop = "32.273003", text = "抱歉弄得这么乱。我们接到线报说有集会，以为你们是逃兵来着。我们会……呃，把门给修好。" },
                        },
                        en = {
                            { at = "24.305", stop = "32.273003", text = "Sorry about the mess. We received a tipoff about a gathering.<br>Thought you were defectors. We'll, uh... fix the door." },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "32.273003", stop = "38.413", text = "去他妈的门吧！科马克，给他们发牌。你们想补偿我们，就坐下来入局。" },
                        },
                        en = {
                            { at = "32.273003", stop = "38.413", text = "Fuck the door! Cormack, deal 'em in. You boys wanna make it up to<br>us, sit your asses down and buy in." },
                        },
                    },
                    {
                        who = "平民",
                        zh = {
                            { at = "38.413", stop = "41.119003", text = "英雄们，怎么说？想把配给输光吗？" },
                        },
                        en = {
                            { at = "38.413", stop = "41.119003", text = "Whaddya say, heroes? Wanna lose your rations?" },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout06-enUS.ogg",
                voice = "0bc9b720000029abaa9521000000000bdb95450004cbb68bbb5abbba60002ab6b9bbcbb68bbbbbaa83000791ccbaaba38b9b30ca7ca40000089cc978aabc78822b82033005cbabb7cb97bb70000a90ba669cbabbba4a8bb509ca83300004bbbbba950000000889b826bcb265ab7bbbb300539791aab98aabaa97740006ccb959b07b9abbbb8300004acbbbba620000007b70acba58b9580000029bcb5abb90001bbb93ab9a6b9aaba0007baaba0005ba5a20ba83000000acbab2bcbb3000008ab88c783bb7cb66aa87cb9bbba97aa38bbb7a6b7286300000000000000bcbbcbbbb9830000000000000000a8287bba856500004cdccc60492cbbbba80008acaba2000abcbbba8400097ba49aab6ab409b8000000098aca014baa869a989aa93000bba34bbabaaba62100005b9ab78b9bb954782200",
            },
        },
        {
            week = 7,
            uid = "FD24090568F102AE0003D268CA0AF6E7",
            start = 1768291200,
            hvt = true,
            title = "高价值目标 2",
            ordered = true,
            intel = "我们收到的情报显示，哈里斯下士已经切断了抵抗组织的补给线，并逼近了一伙叛逃者。",
            tasks = {
                {
                    uid = "FD24090568F8C1EF0003D9C456F949CC",
                    task = "完成真实之子资源护送。",
                    amount = 1,
                    clue = "切断真实之子的补给线。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568F8C6680003D9CCB26B200D",
                    task = "解放“绝望酒店”控制点。",
                    amount = 1,
                    clue = "绝望酒店发出了求救信号。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FA310C000387CECAD045AF",
                    task = "悬赏任务：哈里斯下士",
                    amount = 1,
                    clue = "我方锁定了哈里斯下士的位置。干掉目标。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "实战侦查数据", amount = 1, uid = "B3CF2E925F72FA310003783B0C07983E", image = "TD2-Material-FieldReconData-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 3, pool = true },
                { name = "装备与配件池", amount = 2, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                { name = "奇特零件", amount = 3, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA589800061BE11D6395BC",
                title = "暗杀图谋",
                description = "一群叛逃者正在制定暗杀安德森的计划。",
                duration = "31.561",
                turns = {
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "0.0", stop = "3.89", text = "威尔森和洛佩兹回应了。他们在铸造厂站岗。" },
                        },
                        en = {
                            { at = "0.0", stop = "3.89", text = "Wilson and Lopez answered the call. They're on watch at the<br>Foundry." },
                        },
                    },
                    {
                        who = "真实之子叛逃者",
                        zh = {
                            { at = "3.89", stop = "9.31", text = "看来我们这些不起眼的亡命徒，渐渐有反抗军的样子了。巴恩斯下士那边有消息吗？" },
                        },
                        en = {
                            { at = "3.89", stop = "9.31", text = "It seems our modest band of outlaws is starting to look like a<br>real resistance. Anyone heard from Corporal Barnes?" },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "9.31", stop = "10.397", text = "……他牺牲了。" },
                        },
                        en = {
                            { at = "9.31", stop = "10.397", text = "... We lost him." },
                        },
                    },
                    {
                        who = "真实之子叛逃者",
                        zh = {
                            { at = "10.397", stop = "13.727", text = "妈的……没了他我们还能进行崛起回声行动吗？" },
                        },
                        en = {
                            { at = "10.397", stop = "13.727", text = "Shit... Can we move to Operation Rising Echo without him?" },
                        },
                    },
                    {
                        who = "真实之子叛逃者",
                        zh = {
                            { at = "13.727", stop = "18.503", text = "有合适的时机就行。安德森是个狡猾的混蛋，而且比以往更加疑神疑鬼。" },
                        },
                        en = {
                            { at = "13.727", stop = "18.503", text = "If the timing's right. Anderson's a slippery bastard,<br>more paranoid than ever." },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "18.503", stop = "24.818", text = "即便如此，我们也占据人数优势。但如果情报有误……反抗就当场告吹了。" },
                        },
                        en = {
                            { at = "18.503", stop = "24.818", text = "Even so, we've got the numbers. But if our intel's wrong...<br>the resistance dies right here." },
                        },
                    },
                    {
                        who = "真实之子叛逃者",
                        zh = {
                            { at = "24.818", stop = "27.098", text = "说实话，没有战略局的话我们根本就做不到。" },
                        },
                        en = {
                            { at = "24.818", stop = "27.098", text = "Truth is, we can't pull this off without the Division." },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "27.101", stop = "29.411", text = "你觉得他们会听沃利的？" },
                        },
                        en = {
                            { at = "27.101", stop = "29.411", text = "You think they'll listen to Wally?" },
                        },
                    },
                    {
                        who = "真实之子叛逃者",
                        zh = {
                            { at = "29.411", stop = "31.561", text = "他们会听的。他们必须得听……" },
                        },
                        en = {
                            { at = "29.411", stop = "31.561", text = "They'll listen. They have to..." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout07-enUS.ogg",
                voice = "0ab97a999b93997a955209aa9400000000bba9aba58570a985740000000b0abbbabba800b9aa8baaa8a65baaab5a5aabba7b92a80000000000001bbb9b93b6b8a8bba931000008a9ca6598300000045ba4000000000008cbbc6ab9ab95aaa89b89ba7aa982000093a77bbaa959ba852000000006bba6997759b1994ba8696a936ba9a9499a6850000000009ba86ab948a39b17aba7756000000000000005766a59b779a7679ba97520000000006566847742a8733673354300003ab1bb68a5b93a995bb727a47374a874000398775432100977b6bba6a98aa970000000bbab419700000000000bbca09b600000",
            },
        },
        {
            week = 8,
            uid = "FD24090568F102AE0003D2695BCF3513",
            start = 1768896000,
            hvt = false,
            title = "侦察 8",
            ordered = true,
            intel = "一群与战略局合作的真实之子叛逃者需要我们的协助，来建立前沿作战基地。",
            tasks = {
                {
                    uid = "FD24090568FA333F0006197D53CA93AA",
                    task = "完成两次救援行动。",
                    amount = 2,
                    clue = "叛逃者向我们提供了一些平民人质的情报，去救下他们。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD240905693004870003C6711440A7FD",
                    task = "在司法广场完成鬣狗行动。",
                    amount = 2,
                    clue = "叛逃者正尝试从鬣狗手中夺取司法广场，去协助他们。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090569035D080003BBA1F9BD6A11",
                    task = "以任意难度完成“区域联盟体育馆”。",
                    amount = 1,
                    clue = "敌方正往司法广场据点集结，消灭他们，以便我方建立前线作战基地。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 1, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
            },
            recording = {
                uid = "FD24090568FA591700061BF0B9AF825D",
                title = "邂逅",
                description = "凯尔索描述了与一名真实之子叛逃者意义深刻的邂逅。",
                duration = "41.916",
                turns = {
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "0.0", stop = "8.45", text = "今天和真实之子有一场遭遇战，他们把我逼到走投无路了。那一瞬间我以为自己就交代在这儿了。" },
                        },
                        en = {
                            { at = "0.0", stop = "8.45", text = "I got caught in a skirmish with the True Sons today.<br>They had me cornered. For a moment there I was thinking that's it." },
                        },
                    },
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "8.450001", stop = "14.850001", text = "他们就站在那里，冲着我尖叫。还有一个人举着步枪瞄着我，近到我都能看见枪管最里面了。" },
                        },
                        en = {
                            { at = "8.450001", stop = "14.850001", text = "So they were standing there, screaming at me. One of them held a<br>rifle so close I could practically see down the barrel." },
                        },
                    },
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "14.854001", stop = "22.204001", text = "但之后传来一阵“咚咚”的敲击声。尖叫声停止了，他们都瘫倒在了地上。" },
                        },
                        en = {
                            { at = "14.854001", stop = "22.204001", text = "But then there was this \"knocking\" sound. The screaming stopped,<br>and everyone was just laying on the ground." },
                        },
                    },
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "22.204002", stop = "26.984002", text = "只剩下一个人还站着。她走向我问，“你还好吗？”" },
                        },
                        en = {
                            { at = "22.204002", stop = "26.984002", text = "There was just one of them left standing. She stepped toward me<br>and said, \"are you okay?\"" },
                        },
                    },
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "26.989002", stop = "33.446", text = "然后她握住我的手把我拉了起来。她说“注意后方”……然后就像什么事也没发生一样离开了。" },
                        },
                        en = {
                            { at = "26.989002", stop = "33.446", text = "Then she grabbed my hand and pulled me up. \"Watch your six\" she<br>said... before just taking off like nothing happened." },
                        },
                    },
                    {
                        who = "特工凯尔索",
                        zh = {
                            { at = "33.446", stop = "41.916", text = "曼尼，我不知道你会不会听到这段话，但有些事情发生了变化。我听到了各种传闻。人们终于开始奋起反抗了。" },
                        },
                        en = {
                            { at = "33.446", stop = "41.916", text = "I don't know if you'll ever hear this Manny, but something's<br>changing. I've been hearing stories. People are finally starting to rise up." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout08-enUS.ogg",
                voice = "0abb49bb9a438bbb849797b71ba9277a92000000000000006caba78075bb98400000000000000bcabbb96bbbbbba6209aaaa300000000036ba6cb900000000008ccc717caab8865112657cccbba968a940000006ccaab7ba97ba3a75ac48bb5997903aa4254a824c8ba994a8880000000029bcbbbb56b414531000bca28bb60b999850000000000009957cccb53a990301100000acab9cbbbb94a50009bbcccbbb86ba99400000bca8c3cccaaab914bb95000000000005c82c9059c9ba785995000000009bccb77b900000c8a4bb94bb9baa907c8bbb902000000000cc34a80ba420029729810000000000007988459a9cb9197ab9997a787510006caabba8bcbb8bb9a49aaa9500000000809b8b75aba996000000000000000000000bbbbbcbb64a997600000000000002abbba709aaaa635aaa979bb78805000",
            },
        },
        {
            week = 9,
            uid = "FD24090568F102AE0003D26A0BE94796",
            start = 1769500800,
            hvt = false,
            title = "侦察 9",
            ordered = true,
            intel = "各派系在真实之子掠夺城堡聚落期间，趁机控制了周边区域。",
            tasks = {
                {
                    uid = "FD24090569173E8E0003CAB9982AF7F3",
                    task = "在东区广场或西南区完成一次“宣传广播”。",
                    amount = 1,
                    clue = "各派系正在城堡聚落周围散播他们的宣传内容。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FA3AD8000619A74D40814E",
                    task = "完成西南区的全部控制点。",
                    amount = 2,
                    clue = "各派系已经完全控制了西南区，并切断了城堡的补给线。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FA3F3A000619AF6E161227",
                    task = "完成“国会大厦”据点任务。",
                    amount = 1,
                    clue = "国会大厦现已成为了一处前沿作战基地，借此对各聚落发动袭击。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "实战侦查数据", amount = 1, uid = "B3CF2E925F72FA310003783B0C07983E", image = "TD2-Material-FieldReconData-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 1, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
            },
            recording = {
                uid = "FD24090568FA599200061BFFD352613A",
                title = "最后的机会",
                description = "一名黯牙中尉代娜塔命令安德森撤出东区广场。",
                duration = "19.602",
                turns = {
                    {
                        who = "黯牙",
                        zh = {
                            { at = "0.0", stop = "1.84", text = "安德森，有话快说。" },
                        },
                        en = {
                            { at = "0.0", stop = "1.84", text = "Make it quick, Anderson." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "2.262", stop = "3.632", text = "我要和娜塔谈谈。" },
                        },
                        en = {
                            { at = "2.262", stop = "3.632", text = "I need to speak with Nat." },
                        },
                    },
                    {
                        who = "黯牙",
                        zh = {
                            { at = "4.422", stop = "5.332", text = "她很忙。" },
                        },
                        en = {
                            { at = "4.422", stop = "5.332", text = "She's busy." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "5.779", stop = "7.629", text = "我之后再打过去。" },
                        },
                        en = {
                            { at = "5.779", stop = "7.629", text = "I can call back later." },
                        },
                    },
                    {
                        who = "黯牙",
                        zh = {
                            { at = "7.9020004", stop = "9.3220004", text = "她之后也很忙。" },
                        },
                        en = {
                            { at = "7.9020004", stop = "9.3220004", text = "She'll be busy later." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "10.322001", stop = "11.462001", text = "有意思。" },
                        },
                        en = {
                            { at = "10.322001", stop = "11.462001", text = "Funny guy." },
                        },
                    },
                    {
                        who = "黯牙",
                        zh = {
                            { at = "11.700001", stop = "16.020001", text = "不过趁你还在，正好告诉你：娜塔要你离开东区广场，你碍事了。" },
                        },
                        en = {
                            { at = "11.700001", stop = "16.020001", text = "But while I've got you, Nat wants you out of East Mall.<br>You're in the way." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "17.0", stop = "19.55", text = "忘恩负义的混蛋寄生虫。" },
                        },
                        en = {
                            { at = "17.0", stop = "19.55", text = "Ungrateful fucking parasite." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout09-enUS.ogg",
                voice = "5bc9a569c96baaba69aa400000000000008abb4a70b77a7ba846600000000000001abb7986ccab100000000aba1001ab4b78bc8ba4cca842000000007ad9daadaabab978400000000000000000045baa8abbbb87300000006bccbb7cca7a850000000003acbcca58ccba9ca439663000000589aa87ba93000000000000000000887146880017201002bb1acb2bcbba888708100",
            },
        },
        {
            week = 10,
            uid = "FD24090568F102AE0003D26B669CFA6F",
            start = 1770105600,
            hvt = false,
            title = "侦察 10",
            ordered = true,
            intel = "真实之子叛逃者正计划对铸造厂发动大规模袭击，代号名为“崛起回声”。",
            tasks = {
                {
                    uid = "FD24090568FA3FC9000619BB5522EA03",
                    task = "占领“地铁废墟”控制点。",
                    amount = 1,
                    clue = "我们必须夺取地铁废墟，为获救的叛逃者提供庇护所。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090569035D8A0003BBA99D225733",
                    task = "在联邦三角完成一次救援行动。",
                    amount = 1,
                    clue = "我们收到线报称，联邦三角有被扣押的人质。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090569035DF10003BBAA2B7DF59D",
                    task = "歼灭在东区广场的精英真实之子。",
                    amount = 20,
                    clue = "清理掉在城堡聚落周围的精英真实之子。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 2, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA5A0A00061C0EEC597687",
                title = "伸出援手",
                description = "一名叛逃者在交火后试图与真实之子展开谈判。",
                duration = "27.194396",
                turns = {
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "0.0", stop = "2.27", text = "我们这是在给你一个弥补过错的机会。" },
                        },
                        en = {
                            { at = "0.0", stop = "2.27", text = "We're giving you a chance to make this right." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "2.7333336", stop = "4.429333", text = "你发过誓的！" },
                        },
                        en = {
                            { at = "2.7333336", stop = "4.429333", text = "You swore an oath!" },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "4.653", stop = "11.453", text = "没错，确实如此。那我们为什么不再保护人民，反而开始统治他们了？因为我他妈的绝对没有应承过这种事情。" },
                        },
                        en = {
                            { at = "4.653", stop = "11.453", text = "Damn right I did. So why did we stop protecting people and start<br>ruling them? Because I sure as hell didn't sign up for that." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "12.500001", stop = "13.940001", text = "你个该死的叛徒！" },
                        },
                        en = {
                            { at = "12.500001", stop = "13.940001", text = "You're a fucking traitor!" },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "14.533334", stop = "17.693334", text = "背叛注定失败的事业，总好过成为其奴隶。" },
                        },
                        en = {
                            { at = "14.533334", stop = "17.693334", text = "Better a traitor to a broken cause than a slave to it." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "18.410358", stop = "20.020358", text = "你没资格代表我们！" },
                        },
                        en = {
                            { at = "18.410358", stop = "20.020358", text = "You don't speak for us!" },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "20.434359", stop = "24.054359", text = "我代表的是那些仍记得联合作战部队存在意义的人。" },
                        },
                        en = {
                            { at = "20.434359", stop = "24.054359", text = "I speak for the ones who still remember what the JTF stood for." },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "24.392693", stop = "26.892693", text = "可别把命丢在已经消亡的事业上。" },
                        },
                        en = {
                            { at = "24.392693", stop = "26.892693", text = "Don't die for something that's already dead." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout10-enUS.ogg",
                voice = "073bbc9cc76bdc51a8cc50cb35adcb600000000001adea10addddcaa9bbddc810000003ccbcdcca3cc300000000000abdcaab48db9a5db8b6bb4cba35dd5bdddabc50000003bcadda89ddb4cdabb84cdcc1cadccb00000000000000000007da009e68d789dddbc8000000000000cbcc857ddbcc37d26de9891addc60b89214dd9008ab700000000000004dddb104ed30dddccb3133000000000bcb544d88cdadb56840cdcccc7cbd0b5adb48acb221cc30bedc500000000db60cdc90b43db0c9ba08bedcca70ccca00000000",
            },
        },
        {
            week = 11,
            uid = "FD24090568FB76040003BB28BB6F8250",
            start = 1770710400,
            hvt = false,
            title = "侦察 11",
            ordered = true,
            intel = "真实之子叛逃者请求追加物资和支援，以完成“崛起回声”行动。",
            tasks = {
                {
                    uid = "FD24090568FB74E7000371F5A2E68D90",
                    task = "在东区广场完成一次空投物资任务。",
                    amount = 1,
                    clue = "东区广场的空投物资会为起义提供额外的装备支持。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FB7549000371FDC0A0D3DD",
                    task = "完成一次精英资源护送任务。",
                    amount = 1,
                    clue = "打断敌方补给线。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FB75BC0003B0D27D25D112",
                    task = "向东区广场的所有控制点捐赠资源。",
                    amount = 150,
                    clue = "东区广场的控制点需要一些装备，才能确保起义的成功。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 2, pool = true },
                { name = "装备与配件池", amount = 1, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
            },
            recording = {
                uid = "FD24090568FA5A8200061C1D0CF2D9A9",
                title = "线人",
                description = "在科奈尔少校揭露了暗杀阴谋之后，安德森给予了他升迁的奖励。",
                duration = "51.337",
                turns = {
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "0.0", stop = "1.63", text = "长官，您找我吗？" },
                        },
                        en = {
                            { at = "0.0", stop = "1.63", text = "You wanted to see me, sir?" },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "2.493", stop = "6.913", text = "科奈尔少校，你一直负责清除我们之中的叛逃者，对吗？" },
                        },
                        en = {
                            { at = "2.493", stop = "6.913", text = "Major Kernel. You've been leading our efforts to root out the<br>defectors, correct?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "8.625", stop = "10.615", text = "我只是在依命行事，长官。" },
                        },
                        en = {
                            { at = "8.625", stop = "10.615", text = "I've done what's been asked of me, sir." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "11.833", stop = "18.973", text = "不必谦虚，真实之子现在处于动荡时期。我需要值得信赖的人。" },
                        },
                        en = {
                            { at = "11.833", stop = "18.973", text = "No need to be modest. The True Sons are going through turbulent<br>times. I need people I can trust." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "19.746", stop = "21.426", text = "我对您绝对忠诚，将军。" },
                        },
                        en = {
                            { at = "19.746", stop = "21.426", text = "You have my loyalty, General." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "22.412001", stop = "27.172001", text = "很好，那你配得上这个。恭喜你……中校。" },
                        },
                        en = {
                            { at = "22.412001", stop = "27.172001", text = "Good. Then you've earned this. Congratulations... Lieutenant<br>Colonel." },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "28.626", stop = "36.016", text = "长官？这是我的荣幸。请原谅……我只是……呃……不知道自己是否做好了准备。" },
                        },
                        en = {
                            { at = "28.626", stop = "36.016", text = "Sir? It's an honor. Forgive me... I'm just... uh...<br>not sure I'm ready for that." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "36.877", stop = "39.827", text = "科奈尔中校，还蛮好听的，不是吗？" },
                        },
                        en = {
                            { at = "36.877", stop = "39.827", text = "Colonel Kernel. Has a nice ring to it, doesn't it?" },
                        },
                    },
                    {
                        who = "真实之子士兵",
                        zh = {
                            { at = "41.013004", stop = "45.233004", text = "恕我直言，长官……我怕是承担不起这些。" },
                        },
                        en = {
                            { at = "41.013004", stop = "45.233004", text = "With respect, sir... I'll never hear the end of it." },
                        },
                    },
                    {
                        who = "安德森将军",
                        zh = {
                            { at = "45.278004", stop = "51.288004", text = "那你最好是打起十二分的精神去承担。头衔是自己争取来的，没了尊重，就一文不值。" },
                        },
                        en = {
                            { at = "45.278004", stop = "51.288004", text = "Then you'd better set the tone. A title's nothing without respect.<br>Earn it." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout11-enUS.ogg",
                voice = "06bbabbb2767baa68a920000000000000000005b6c979dcb96400000ab4ccccccccbda8a566b9dccb599930aa014262568603100000000000000000000000000000a80cbbc90ccba276678a80000000000000000000000000069abc96aabacca898274000006546a9b9bcaba9c8bccba86aa7588ca9bba067bb96167600000099abba46996899475989b8883500000000000000002aab89cbaccc5674b854000000000000000000027cc978500000006abc79ccb97676400000009b8dc8bbcbaa8857459609c97079978a700000000000000000000000006aca503000000000000000001b59cbb9940002a50000000ab9aca557205a784bcb6000000000000000bb96aabcba976cba7aba860000000000000000006acbcca4a9ccc7552004c5ccc86acba6860596bc73000000000000000000000014101669327cb6a653d800036accab800000009ba7cbbcc9babbba9365000079300023cbaa5ac639dbc776ca0c06bdb615000014b59cab78ccb0b88a7cb0598760cb2504000000ccbb70600000",
            },
        },
        {
            week = 12,
            uid = "FD24090568F102AE0003D26CFBBC8595",
            start = 1771315200,
            hvt = true,
            title = "高价值目标 3",
            ordered = true,
            intel = "一名线人警告安德森，他们发现了叛逃者策划暗杀行动的证据。",
            tasks = {
                {
                    uid = "FD24090568FA411E000619DF5D3A05FF",
                    task = "消灭 25 名真实之子。",
                    amount = 25,
                    clue = "在真实之子破坏起义之前干掉他们。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FA4144000619E17BD354AF",
                    task = "阻止公开处刑。",
                    amount = 1,
                    clue = "营救被俘的真实之子叛逃者。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
                {
                    uid = "FD24090568FA4183000619E959F6962F",
                    task = "悬赏任务：科奈尔中校",
                    amount = 1,
                    clue = "线人已经确定是中校……科奈尔。",
                    rewards = {
                        { name = "奇特零件", amount = 1, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
                        { name = "国土战略局校准数据", amount = 1, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                        { name = "实战侦查数据", amount = 1, uid = "B3CF2E925F72FA310003783B0C07983E", image = "TD2-Material-FieldReconData-Icon.png" },
                        { name = "经验值", amount = 146700, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                    },
                },
            },
            rewards = {
                { name = "经验值", amount = 366750, xp = "XP", image = "TD2-UI-XPPoints-Icon.png" },
                { name = "赛季经验", amount = 2000, xp = "SeasonXP", image = "TD2-UI-SeasonXPIcon-Icon.png" },
                { name = "装备池", amount = 3, pool = true },
                { name = "装备与配件池", amount = 2, pool = true },
                { name = "制作材料池", amount = 1, pool = true },
                { name = "国土战略局校准数据", amount = 5, uid = "B3CF2E925F72FA310003783C7B241D22", image = "TD2-Material-SHDCalibration-Icon.png" },
                { name = "奇特零件", amount = 3, uid = "4CDCE5B25C45CE7F0003FD348154686B", image = "TD2-Material-ExoticComponents-Icon.png" },
            },
            recording = {
                uid = "FD240905690CA6590003736262B49308",
                title = "资源管理",
                description = "真实之子叛逃者请求为“崛起回声”行动追加物资。",
                duration = "33.168396",
                turns = {
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "0.0", stop = "8.083333", text = "听着，如果你们不来支援，起义就会失败。安德森会加强戒备，许多好人都会因此丧命。" },
                        },
                        en = {
                            { at = "0.0", stop = "8.083333", text = "Listen, without your support the uprising will fail.<br>Anderson will tighten his grip. And a lot of good people will die." },
                        },
                    },
                    {
                        who = "“沃利”",
                        zh = {
                            { at = "8.333334", stop = "13.403334", text = "我们这边已经是捉襟见肘了，这不是我能决定的。真实之子并非我们唯一的敌人。" },
                        },
                        en = {
                            { at = "8.333334", stop = "13.403334", text = "It's not my call. We're already stretched thin. The True Sons<br>aren't our only enemy." },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "14.291669", stop = "21.761669", text = "“崛起回声”行动已经开始，不能再拖了。哪怕只有几箱物资——步枪、炸药、任何东西——都可能改变战局。" },
                        },
                        en = {
                            { at = "14.291669", stop = "21.761669", text = "Rising Echo is already in motion. We can't wait. Even a few<br>crates - rifles, explosives, anything - could change the outcome." },
                        },
                    },
                    {
                        who = "“沃利”",
                        zh = {
                            { at = "22.666672", stop = "28.526672", text = "我去找曼尼处理，战略局或许能拨出些物资，但除此之外我也保证不了什么了。" },
                        },
                        en = {
                            { at = "22.666672", stop = "28.526672", text = "I'll take it to Manny. Maybe the Division can spare something.<br>But I can't promise more than that." },
                        },
                    },
                    {
                        who = "阿金斯中尉",
                        zh = {
                            { at = "29.126707", stop = "32.586707", text = "希望他能为了我们所有人……把事情办成。" },
                        },
                        en = {
                            { at = "29.126707", stop = "32.586707", text = "I hope he comes through... for all our sakes." },
                        },
                    },
                },
                file = "TD2-Comms-Y7S3-Scout12-enUS.ogg",
                voice = "0abbb9630000000000008b87850000000008abb1b8893ab4bb86ba777705c97300000000aaa79a747b88b82ab4200000878aba67b1990a7839998700000000b84bccab79bbb800000000000cacccbb59b669cb960000000b78b82cbbaba9bbba99b964000000000000000009cb9bca9c9869cccbcbccca8100008a58cca0bc8000000005a9c83a5acc7576028c91cca57064ac96b7bcc9052086aacb92a5ca09951000000000000000000cb3bbb8accba981000000000005bcacc6cbb9baba3aca3a9677740000000009ab89c94bba72873443416200000000000058abbabc1999ab956ccc9300000000005bbccb9678846760000000000000",
            },
        },
    },
    extra = {
        {
            uid = "516B38CF697760830003730BA03F1A33",
            title = "逃离",
            description = "阿金斯联络了一位老情人，警告她起义即将爆发。",
            duration = "54.426792",
            turns = {
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "0.0", stop = "2.3", text = "阿金斯……是你吗？" },
                    },
                    en = {
                        { at = "0.0", stop = "2.3", text = "Adkins... is that you?" },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "3.4166667", stop = "4.6866667", text = "别挂，拜托了。" },
                    },
                    en = {
                        { at = "3.4166667", stop = "4.6866667", text = "Don't hang up. Please." },
                    },
                },
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "5.5000005", stop = "8.5700005", text = "你一声不响地走掉，现在还要我浪费时间吗？" },
                    },
                    en = {
                        { at = "5.5000005", stop = "8.5700005", text = "You left without a word and now you want my time?" },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "9.000001", stop = "11.970001", text = "我是来警告你的，很近了。" },
                    },
                    en = {
                        { at = "9.000001", stop = "11.970001", text = "I'm calling to warn you. It's close." },
                    },
                },
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "13.011756", stop = "13.811756", text = "有多近？" },
                    },
                    en = {
                        { at = "13.011756", stop = "13.811756", text = "How close?" },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "14.105089", stop = "15.305089", text = "你知道的，我不能说。" },
                    },
                    en = {
                        { at = "14.105089", stop = "15.305089", text = "You know I can't say." },
                    },
                },
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "16.156755", stop = "17.726755", text = "所以你还是不信任我。" },
                    },
                    en = {
                        { at = "16.156755", stop = "17.726755", text = "So you still don't trust me." },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "18.583422", stop = "24.283422", text = "我最信任的就是你，所以我才冒着风险联系你。但是我不能说。" },
                    },
                    en = {
                        { at = "18.583422", stop = "24.283422", text = "I trust you more than anyone. That's why I'm risking this call.<br>But I can't say." },
                    },
                },
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "25.541756", stop = "30.871756", text = "你觉得我会跑去找安德森？他早就知道要发生什么。无论你打的是什么主意，都是在自寻死路。" },
                    },
                    en = {
                        { at = "25.541756", stop = "30.871756", text = "You think I'll go running to Anderson? He knows what's coming.<br>Whatever you're planning, it's suicide." },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "31.666756", stop = "37.326756", text = "明里暗里，我们的人数都远超你的想象。大家都忍不了了。" },
                    },
                    en = {
                        { at = "31.666756", stop = "37.326756", text = "There are more of us than you realize. On the inside and out.<br>People who've had enough." },
                    },
                },
                {
                    who = "真实之子叛逃者",
                    zh = {
                        { at = "37.666756", stop = "41.096756", text = "所以你想要我做什么？帮忙吗？" },
                    },
                    en = {
                        { at = "37.666756", stop = "41.096756", text = "So what do you want from me? Help?" },
                    },
                },
                {
                    who = "阿金斯中尉",
                    zh = {
                        { at = "42.01009", stop = "47.56009", text = "不，我要你逃。离开铸造厂，直奔城堡。" },
                        { at = "47.56009", stop = "53.40009", text = "我们都很清楚自己被谎言欺骗，不要再假装真实之子是解决之道了。" },
                    },
                    en = {
                        { at = "42.01009", stop = "53.40009", text = "No. I want you to run. Get out of the Foundry, head to the Castle.<br>We both know we were sold a lie. It's time to stop pretending the True Sons were ever the answer." },
                    },
                },
            },
            file = "TD2-Comms-Year7Season3ManhuntClimaxD5380Adkins-enUS.ogg",
            voice = "0abb08ca0000000000000576cc69bcc700000000000000000000bb9bbba6001ab876000000000000000a95000106accac96bacaa8ccbaaa998bb6a6089b9760000000000b99abbbaa5768aa8874000000000000564998676000000000000000000019ca5ac9110000000079baa6a848766000000000000000000bbb400ccab9359a005300000000000000006cb689b985997089988812978655000000000000b66ccabbc88aa87aaba630000000006ba8aa478a7500000000000000000000006c0c8c9bb6bbcb7abb70cb10000000bccbbc789006986300000000009b9cb07ba949000a840b96000000000000000abbbcccccbac85ccc9adccaa8670000000000688aa78bbb70abb4aa700000001ba9baa8bb78aaa00000000000046cba72000000000000bbbbc78bccb90000000000007bba000000000000000000bc950000000000000000007a87a9898bca85000000000000aaaa732bbb8999000000b99879ba979a30000005c90cc91bb95738886546265a9860010666a5776ba89b59ca7a9bb979ba77b900ab9b899976651000000000000000000000",
        },
        {
            uid = "516B38CF6977609F0003731357047AA9",
            title = "沉默",
            description = "安德森决定采取极端手段，强迫一群被俘的叛逃者开口。",
            duration = "32.988333",
            turns = {
                {
                    who = "安德森将军",
                    zh = {
                        { at = "0.0", stop = "1.22", text = "下士，有什么消息？" },
                    },
                    en = {
                        { at = "0.0", stop = "1.22", text = "What have you got, Corporal?" },
                    },
                },
                {
                    who = "真实之子",
                    zh = {
                        { at = "2.0416667", stop = "4.4916667", text = "他们的决心非常坚定，长官。还没有人动摇。" },
                    },
                    en = {
                        { at = "2.0416667", stop = "4.4916667", text = "Their resolve is strong, sir. None have broken yet." },
                    },
                },
                {
                    who = "安德森将军",
                    zh = {
                        { at = "5.416667", stop = "6.066667", text = "总共有多少人？" },
                    },
                    en = {
                        { at = "5.416667", stop = "6.066667", text = "How many?" },
                    },
                },
                {
                    who = "真实之子",
                    zh = {
                        { at = "6.5933337", stop = "10.7733337", text = "有五名囚犯。但我们的情报显示，部队里有很多同情他们的人，长官。" },
                    },
                    en = {
                        { at = "6.5933337", stop = "10.7733337", text = "Five prisoners. But our intel suggests sympathizers embedded<br>throughout the unit, sir." },
                    },
                },
                {
                    who = "安德森将军",
                    zh = {
                        { at = "11.635", stop = "14.155", text = "士兵，他妈的话说清楚点。" },
                    },
                    en = {
                        { at = "11.635", stop = "14.155", text = "Goddammit soldier, speak plainly." },
                    },
                },
                {
                    who = "真实之子",
                    zh = {
                        { at = "14.76", stop = "18.44", text = "有几十人，长官。可能会涉及高层军官。" },
                    },
                    en = {
                        { at = "14.76", stop = "18.44", text = "Dozens, sir. Potentially reaching into the officer ranks." },
                    },
                },
                {
                    who = "安德森将军",
                    zh = {
                        { at = "18.968334", stop = "21.488334", text = "那就别浪费时间了，去把他们的精神打垮。" },
                    },
                    en = {
                        { at = "18.968334", stop = "21.488334", text = "Then stop wasting time and break them." },
                    },
                },
                {
                    who = "真实之子",
                    zh = {
                        { at = "22.52", stop = "26.28", text = "恕我直言，将军。您希望我们做到什么程度？" },
                    },
                    en = {
                        { at = "22.52", stop = "26.28", text = "With respect, General. How far do you want us to go?" },
                    },
                },
                {
                    who = "安德森将军",
                    zh = {
                        { at = "27.145", stop = "32.625", text = "来个杀鸡儆猴。让其他人明白沉默的代价有多高。" },
                    },
                    en = {
                        { at = "27.145", stop = "32.625", text = "Make an example of them. Make the others understand exactly what<br>silence costs." },
                    },
                },
            },
            file = "TD2-Comms-Year7Season3ManhuntClimaxD5381Anderson-enUS.ogg",
            voice = "3cb9c7cca29b83770000000000000007987bcb7962bccb96ababba48db088a72000000000000000000bcccba7000000000008cb12db8cc740abcca2bb385ba33c588cb886b9bab509cb1679cb9165500000000000000004972007ba4006ab7377a8bb96c5438cbbcc8200000000000cc677353115b9620000086ca8bbd9005d99abcbcca78899a8264000000000009a776ac84aca5ab967abaabab97bdb54a62000000000000000000795750cb005cbccb600000000000000007bc94dcacccb638bc90000000000000000002999998377a9067702110000000bb0bcd8c6caba78cbb57556ca7578557687aa9966487a9853076400000000",
        },
    },
}
