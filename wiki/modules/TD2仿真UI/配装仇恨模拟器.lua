-- 默认沙盘下各敌人的锁定区间，时间为每段结束的秒数。
return {
	timeline = {
		preset = 'threat-timeline',
		width = 440,
		caption = '默认战场的仇恨归属 · 0–60 秒',
		item = {
			tracks = {
				{{'P1', 11.97}, {'P2', 60}},
				{{'P2', 60}},
				{{'P1', 8}, {'D1', 24}, {'P1', 60}},
				{{'P2', 60}},
			},
		},
		callouts = {
			{at = 'enemy1', title = 'E1 突击兵', text = '约第 12 秒从 P1 转向 P2，没有转向诱饵。'},
			{at = 'enemy3', title = 'E3 狙击手', text = '第 8–24 秒锁定 D1，诱饵消失后转回 P1。'},
		},
	},
}
