return {
    {
        id = "collectibles",
        name = "收藏品",
        off = true,
        cluster = true,
        layers = {
            { id = "comms", name = "通信", icon = "TD2-UI-ProgressComms-Icon.png", collectibles = true },
            { id = "blacksites", name = "战场数据", icon = "TD2-UI-ProgressBlackSite-Icon.png", collectibles = true },
            { id = "foundfootage", name = "寻获的视频", icon = "TD2-UI-ProgressFoundFootage-Icon.png", collectibles = true },
            { id = "artifacts", name = "工艺品", icon = "TD2-UI-ProgressArtifacts-Icon.png", collectibles = true },
            { id = "echos", name = "ECHO", icon = "TD2-UI-ProgressEcho-Icon.png", collectibles = true },
        },
    },
    {
        id = "missions",
        name = "副本",
        layers = {
            { id = "main", name = "主线任务", icon = "TD2-UI-ProgressMissionMainTeal-Icon.png" },
            { id = "side", name = "支线任务", icon = "TD2-UI-ProgressMissionSideTeal-Icon.png" },
            { id = "classified", name = "机密任务", icon = "TD2-UI-ProgressBlackSiteViolet-Icon.png" },
            { id = "stronghold", name = "据点", icon = "TD2-UI-ProgressStrongholdTeal-Icon.png" },
            { id = "expedition", name = "远征", icon = "TD2-UI-ProgressOddOffsite-Icon.png" },
            { id = "incursion", name = "入侵", icon = "TD2-UI-ProgressMissionIncursionTeal-Icon.png" },
            { id = "descent", name = "逃出生天", icon = "TD2-UI-ProgressDescentLargeGreen-Icon.png" },
        },
    },
    {
        id = "landmarks",
        name = "地标",
        small = true,
        layers = {
            { id = "safehouse", name = "安全藏身处", icon = "TD2-UI-ProgressForwardoperatingbaseDivision-Icon.png" },
            { id = "settlement", name = "聚落与行动基地", icon = "TD2-UI-ProgressSettlementLime-Icon.png", detailed = true },
            { id = "control", name = "控制点", icon = "TD2-UI-ProgressControlPointHostile-Icon.png" },
            { id = "darkzone", name = "暗区入口", icon = "TD2-UI-ProgressDzGateMainOpenDarkZone-Icon.png" },
            { id = "centralpark", name = "中央公园入口", icon = "TD2-UI-ProgressDzGateMainOpenDivision-Icon.png" },
        },
    },
    {
        id = "events",
        name = "限时活动",
        layers = {
            { id = "polar-light", name = "极光", icon = "TD2-UI-ProgressWinterEventSeasons-Icon.png", page = "event-y8s4-polar-light" },
        },
    },
    {
        id = "bounties",
        name = "悬赏",
        layers = {
            { id = "polar-light-bounties", name = "极光", icon = "TD2-UI-ProgressContractHvtMapDivision-Icon.png", page = "event-y8s4-polar-light" },
        },
    },
}
