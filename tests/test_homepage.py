import re
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from reader_test_html import nodes
from tools.equipment.wikitext import WikiSubset
from tools.homepage_preview import build
from tools.identity import ROOT, registry


class HomepageIndexTests(unittest.TestCase):
    def test_mechanic_header_and_translation_marker_track_the_article(self):
        reader = WikiSubset(ROOT, page_title="游戏机制/威胁度与索敌机制")
        header = reader.template("机制页头", {"赛季": "Y8S4 锋矛覆灭", "范围": "PvE"})
        self.assertIn('class="td2-callout td2-callout-info" role="note"', header)
        self.assertIn("最后校对：Y8S4 锋矛覆灭", header)
        self.assertIn("适用范围：PvE", header)
        self.assertIn("[[File:TD2-UI-Check-Icon.png|30px|link=|alt=]]", header)
        self.assertNotIn("[[分类:", header)
        self.assertIn("[[分类:暂用英文名的页面]]", reader.template("未汉化", {}))
        for tracking in ("暂用英文名的页面", "使用了计算器的页面"):
            page = (ROOT / "wiki/categories" / (tracking + ".wiki")).read_text(encoding="utf-8")
            self.assertTrue(page.startswith("__HIDDENCAT__\n"), tracking)
        docs = WikiSubset(ROOT, page_title="说明", namespace=10)
        self.assertNotIn("[[分类:", docs.template("未汉化", {}))
        self.assertNotIn("[[分类:", docs.template("机制导航", {}))
        nav = reader.template("机制导航", {})
        # Readers move between topics through the homepage and navboxes, not native categories.
        self.assertNotIn("[[分类:", nav)
        self.assertIn('<div class="td2-navbox td2-mech-navbox"', nav)
        self.assertIn('<h2 class="td2-navbox-heading">[[首页#游戏机制|机制导航]]</h2>', nav)
        topics = ("威胁度与索敌机制", "悖论机制与特例", "火力压制机制")
        self.assertEqual(re.findall(r'data-target="([^"]+)"', nav), ["游戏机制/" + t for t in topics])
        for topic in topics:
            self.assertIn("[[游戏机制/" + topic + "|" + topic + "]]", nav)
        self.assertIn("[[File:TD2-UI-LMGAmmo-Icon.png|40x40px|link=|alt=]]", nav)
        for retired in ("制作", "战利品"):
            self.assertNotIn("[[游戏机制/" + retired, nav)
        for article in topics:
            source = (ROOT / "wiki/pages/mechanics" / (article + ".wiki")).read_text(encoding="utf-8")
            self.assertNotIn("[[分类:", source)
        self.assertFalse((ROOT / "wiki/categories/游戏机制.wiki").exists())
        # Every row begins with a block tag, so MediaWiki adds no paragraphs inside the navbox.
        self.assertTrue(all(line.startswith("<") for line in nav.strip().splitlines()))

    def test_callout_types_use_their_colour_and_registered_native_icon(self):
        reader = WikiSubset(ROOT, page_title="游戏机制/悖论机制与特例")
        expected = {"校对": ("info", "Check"), "信息": ("info", "Information"), "指南": ("info", "Tutorial"),
                    "变动": ("warn", "AlertLevel"), "待补充": ("warn", "ExclamationMark"), "失效": ("invalid", "InboxDeclined")}
        for kind, (colour, icon) in expected.items():
            callout = reader.template("TD2提示框", {"类型": kind, "标题": "标题", "说明": "说明"})
            self.assertIn(f'class="td2-callout td2-callout-{colour}"', callout)
            self.assertIn(f"[[File:TD2-UI-{icon}-Icon.png|30px|link=|alt=]]", callout)
            self.assertIn('<div class="td2-callout-title">标题</div><div class="td2-callout-text">说明</div>', callout)
            self.assertNotIn("\n", callout.strip())
        bare = reader.template("TD2提示框", {"类型": "信息", "标题": "只有标题"})
        self.assertNotIn("td2-callout-text", bare)
        both = reader.template("TD2提示框", {"赛季": "Y8S4 锋矛覆灭", "范围": "PvE", "说明": "补充"})
        self.assertIn("适用范围：PvE · 补充", both)

    def test_source_preview_renders_without_local_images_or_activity_snapshot(self):
        with TemporaryDirectory() as tmp:
            site = Path(tmp) / "site"
            build(site, as_of=date(2026, 11, 21), without_assets=True)
            page = (site / "index.html").read_text("utf8")
            self.assertEqual(list((site / "images").iterdir()), [])
            self.assertIn("td2-icon-placeholder", page)
            self.assertIn('href="weapons.html"', page)
            self.assertIn('href="equipment.html"', page)
            equipment = (site / "equipment.html").read_text("utf8")
            rotations = (site / "event-rotation.html").read_text("utf8")
            for fragment in ("td2-index-gear_sets", "td2-index-brands"):
                self.assertIn(f'href="equipment.html#{fragment}"', rotations)
                self.assertIn(f'id="{fragment}"', equipment)
            self.assertIn("—", nodes(page, "td2-home-reading")[0].text)
            self.assertNotIn("homepage-preview-avatar", page)
            self.assertIn('<h2 id="游戏资料">游戏资料</h2>', page)
            guides, = nodes(page, "td2-home-dual-grid")
            columns = [child for child in guides.children if not isinstance(child, str)]
            self.assertEqual([column.tag for column in columns], ["div", "div"])
            for column, title in zip(columns, ("游戏机制", "实用工具"), strict=True):
                divider, heading, cards = [child for child in column.children if not isinstance(child, str)]
                self.assertIn("a-hr", divider.attrs["class"].split())
                self.assertEqual((heading.tag, heading.text), ("h2", title))
                self.assertIn("td2-home-guide-list", cards.attrs["class"].split())
            self.assertIn('href="suppression.html"', page)
            suppression = (site / "suppression.html").read_text("utf8")
            self.assertIn("<h1>游戏机制/火力压制机制</h1>", suppression)
            weapons, enemies, talents = nodes(suppression, "td2-article-data")
            self.assertIn("霰弹枪5—", weapons.text)
            self.assertIn("叛变特工免疫", enemies.text)
            self.assertIn("部分首领、敌方机枪塔和无人机无法被常规火力压制。", suppression)
            self.assertIn("压制本身不算状态效果。</li>", suppression)
            self.assertEqual(talents.text.count("排山倒海"), 2)
            for phrase in ("当下未受压制", "最多 4 次", "增伤持续 15 秒", "附近有敌人受压制",
                           "激活神射手", "对莫尔斯锁定的目标造成伤害", "若该目标正受压制"):
                self.assertIn(phrase, talents.text)

    def test_suppression_article_links(self):
        entries = {item["title"]: item for item in registry(ROOT)}
        source = (ROOT / entries["游戏机制/火力压制机制"]["source"]).read_text("utf8")
        targets = re.findall(r"\[\[([^\]|]+)", source)
        self.assertEqual(targets, ["奇特武器/变色龙", "凉爽者", "游戏机制/威胁度与索敌机制",
                                   "无声怒吼", "奇特武器/目眩", "装备组/倾斜天平"])
        for title in targets:
            self.assertIn(title, entries)
        for title, family in (("凉爽者", "常规武器/M1A CQB"), ("无声怒吼", "常规武器/斯通纳轻突击机枪")):
            self.assertIn(family, entries)
            redirect = (ROOT / entries[title]["source"]).read_text("utf8")
            self.assertIn(f"[[{family}#{title}]]", redirect)

    def test_homepage_uses_the_game_calendar_and_its_registered_images(self):
        with TemporaryDirectory() as tmp:
            site = Path(tmp) / "site"
            build(site, as_of=date(2026, 11, 21))
            example = (site / "index.html").read_text("utf8")
            for topic in ("threat", "paradox", "suppression"):
                article = (site / f"{topic}.html").read_text("utf8")
                self.assertIn("TD2-UI-Check-Icon.png", article)
                self.assertIn("TD2-UI-LMGAmmo-Icon.png", article)
                self.assertNotIn("td2-icon-placeholder", article)
            release = (site / "release.html").read_text("utf8")
            empty = (site / "empty.html").read_text("utf8")
            season_art = "TD2-UI-RedHorizon-Background.jpg"
            self.assertTrue((site / "images" / season_art).is_file())
            picture = re.search(r'class="td2-home-season-art">(?:<span[^>]*>)*<img[^>]+src="([^"]+)"', release)
            self.assertIn(season_art, picture[1])
            self.assertTrue((site / picture[1]).is_file())
            badge = re.search(r'class="td2-home-season-badge">(?:<span[^>]*>)*<img[^>]+src="([^"]+)"', release)
            self.assertIn("TD2-UI-RedHorizon-Icon.png", badge[1])
            self.assertTrue((site / badge[1]).is_file())
            for url in re.findall(r'<img[^>]+src="([^"]+)"', example):
                self.assertTrue((site / url).is_file(), url)
        self.assertEqual(len(nodes(example, "td2-home-news")), 2)
        self.assertNotIn("images/borda-medium.otf", release)
        self.assertEqual(re.sub(r'<style>@font-face\{font-family:"Borda Medium";[^<]*</style>', "", example), release)
        self.assertEqual({node.text for node in nodes(example, "td2-home-news-title")},
                         {"中央公园活动", "突击", "肯利学院远征", "优化涌动", "倒计时涌动", "精通等阶经验值活动",
                          "红线过载", "腐蚀躯壳", "极光", "圣诞计划", "伏击", "科技过载", "原型涌动", "专精涌动",
                          "守护者", "51 号政令联动活动", "x3 赛季经验值活动", "先锋过载", "黄金子弹",
                          "x3 经验值活动", "敬请关注！"})
        self.assertNotIn("版本信息", example)
        self.assertNotIn("Y8S3.3", example)
        self.assertFalse(nodes(empty, "td2-home-season-card"))
        self.assertFalse(nodes(empty, "td2-home-story"))
        self.assertEqual([n.text for n in nodes(empty, "td2-home-empty")], ["暂无赛季信息", "暂无活动日程"])
        self.assertEqual(len(nodes(release, "td2-home-statistics")), 1)
        self.assertEqual(nodes(release, "td2-home-followers")[0].text, "关注数:4")
        self.assertIn("TD2-UI-Loadout11-Icon.png", release)
        main, = nodes(release, "td2-home-main")
        edits, comments = main.find_all("td2-home-recent")
        sections = [child for child in main.children if not isinstance(child, str)]
        self.assertIs(sections[sections.index(edits) + 1], comments)
        self.assertTrue(edits.find_all("activityembed-wrapper"))
        self.assertTrue(comments.text.startswith("最新评论"))
        self.assertTrue(comments.find_all("commentsembed-wrapper"))

    def test_native_activity_switches_at_the_exact_utc_second(self):
        wiki = WikiSubset(ROOT)
        def active(when):
            epoch = int(datetime.fromisoformat(when).replace(tzinfo=timezone.utc).timestamp())
            result = wiki.expand("{{#invoke:TD2首页活动|render|时刻=" + str(epoch) + "}}", {})
            cards = nodes(result, "td2-home-story")
            return {c.find_all("td2-home-news-title")[0].text: c for c in cards
                    if "td2-home-event-off" not in c.attrs["class"].split()}
        central = "中央公园活动"
        before = {"黄金子弹", "x5 赛季经验值活动", central}
        after = {"肯利学院远征", "突击"}
        self.assertEqual(set(active("2026-11-17T07:59:59")), before)
        current = active("2026-11-17T08:00:00")
        self.assertEqual(set(current), after | {central})
        self.assertEqual(current[central].find_all("td2-home-event-time")[0].text, "7天 0小时")
        self.assertEqual(current[central].find_all("td2-home-event-type")[0].text, "公告")
        self.assertEqual(current["突击"].find_all("td2-home-event-type")[0].text, "全域事件")
        self.assertNotIn("圣诞计划", active("2026-12-24T07:59:59"))
        winter = active("2026-12-24T08:00:00")
        self.assertEqual(winter["圣诞计划"].find_all("td2-home-event-type")[0].text, "计划")
        self.assertIn("极光", winter)
        self.assertNotIn("圣诞计划", active("2027-01-07T08:00:00"))
        self.assertEqual(current["肯利学院远征"].find_all("td2-home-event-type")[0].text, "赛季活动")
        self.assertEqual(active("2026-11-24T07:59:59")[central].find_all("td2-home-event-time")[0].text, "不足1分钟")
        self.assertEqual(set(active("2026-11-24T07:59:59")), after | {central})
        self.assertEqual(set(active("2026-11-24T08:00:00")), after)
        self.assertEqual(set(active("2026-11-26T07:59:59")), after)
        self.assertEqual(set(active("2026-11-26T08:00:00")), {"精通等阶经验值活动"})

    def test_each_news_panel_keeps_its_heading_when_empty(self):
        wiki = WikiSubset(ROOT, today=date(2026, 11, 21))
        current = "{{TD2首页活动|名称=活动甲|开始=2026-11-21|结束=2026-11-21}}"
        expired = current.replace("2026-11-21", "2026-11-20")
        for event, present in [(expired, False), (current, True), ("{{TD2首页活动}}", False)]:
            with self.subTest(event=event):
                markup = wiki.expand("{{TD2首页消息栏|赛季=|活动=" + event + "}}", {})
                self.assertEqual(re.findall("<h2>(.*?)</h2>", markup),
                                 ["[[赛季/当前赛季|赛季信息]]", "[[游戏资料/活动|活动日程]]"])
                self.assertEqual([n.text for n in nodes(markup, "td2-home-empty")], ["暂无赛季信息", "暂无活动日程"])
                self.assertEqual(bool(nodes(markup, "td2-home-story")), present)

    def test_season_ring_fills_as_the_remaining_time_decreases(self):
        wiki = WikiSubset(ROOT)
        start, end = 1787817600, 1795680000
        def season(now):
            return wiki.expand("{{#invoke:TD2首页赛季|render|时刻=" + str(now) + "}}", {})
        def summer_card(now):
            return next(card for card in nodes(season(now), "td2-home-season-card")
                        if card.find_all("td2-home-season-name")[0].text == "Y8S3 · 红色地平线")
        upcoming = summer_card(start - 1)
        self.assertIn('<time datetime="2026-11-26T08:00:00Z">11月26日 16:00 结束（北京时间）</time>', season(start))
        self.assertIn("td2-home-season-off", upcoming.attrs["class"])
        self.assertEqual(upcoming.find_all("td2-home-ring")[0].attrs["style"], "--td2-home-arc:0.0000deg")
        for now, arc, reading in [(start, 0, "13周 0日 0时"), (start + (end - start) // 4, 90, "9周 5日 6时"),
                                  ((start + end) // 2, 180, "6周 3日 12时"),
                                  (end - 1, 360 - 360 / (end - start), "0周 0日 0时")]:
            card = summer_card(now)
            self.assertNotIn("td2-home-season-off", card.attrs["class"])
            self.assertEqual(card.find_all("td2-home-season-name")[0].text, "Y8S3 · 红色地平线")
            self.assertEqual(card.find_all("td2-home-season-time")[0].text, reading)
            ring, = card.find_all("td2-home-ring")
            self.assertEqual(ring.attrs["style"], f"--td2-home-arc:{arc:.4f}deg")
            self.assertEqual("td2-home-ring-filled" in ring.attrs["class"].split(), now > start)
        next_season, = nodes(season(end), "td2-home-season-card")
        self.assertEqual(next_season.find_all("td2-home-season-name")[0].text, "Y8S4 · 锋矛覆灭")
        self.assertEqual(season(1805184000), "")

    def test_scheduled_events_include_both_boundary_dates_and_overlap(self):
        def event(name, start, end):
            return ("{{TD2首页活动|名称=" + name + "|图片=cover.jpg|开始=" + start +
                    "|结束=" + end + "|来源=https://example.org/news}}")
        schedule = event("甲", "2026-11-10", "2026-11-24") + event("乙", "2026-11-17", "2026-11-26")
        for day, names in [(9, []), (10, ["甲"]), (17, ["甲", "乙"]), (24, ["甲", "乙"]),
                           (25, ["乙"]), (26, ["乙"]), (27, [])]:
            with self.subTest(day=day):
                wiki = WikiSubset(ROOT, today=date(2026, 11, day))
                markup = wiki.expand(schedule, {})
                cards = nodes(markup, "td2-home-story")
                stories = [c for c in cards if "td2-home-event-off" not in c.attrs["class"].split()]
                self.assertEqual(markup.count("[[File:cover.jpg|640px|link=|alt=]]"), len(cards))
                self.assertEqual(len(cards) - len(stories), int(day < 10) + int(day < 17))
                if day == 9:
                    self.assertEqual([(int(c.attrs["data-start"]), int(c.attrs["data-end"])) for c in cards],
                                     [(1794268800, 1795564800), (1794873600, 1795737600)])
                self.assertEqual([s.find_all("td2-home-news-title")[0].text for s in stories],
                                 ["[https://example.org/news " + n + "]" for n in names])
                ends = {"甲": 25, "乙": 27}
                self.assertEqual([s.find_all("td2-home-event-time")[0].text for s in stories],
                                 [f"{ends[n] - day}天 0小时" for n in names])
        prior = WikiSubset(ROOT, today=date(2026, 11, 9))
        self.assertFalse(nodes(prior.expand(event("倒置", "2026-11-12", "2026-11-10"), {}), "td2-home-story"))

    def test_masthead_uses_the_english_logo_with_a_chinese_accessible_name(self):
        rows = {row["id"]: row for row in registry(ROOT)}
        source = (ROOT / rows["td2-home"]["source"]).read_text(encoding="utf-8")
        title, = re.findall(r'<h1 aria-label="全境封锁2">(.*?)</h1>', source, re.S)
        file_title = rows["site-logo-division2-en"]["title"]
        options = re.fullmatch(r"\[\[" + re.escape(file_title) + r"\|([^\[\]]+)\]\]", title)
        self.assertIsNotNone(options)
        self.assertIn("link=", options[1].split("|"))
        self.assertIn("alt=", options[1].split("|"))
        self.assertNotRegex(source, r"(?i)\[\[(?:特殊:搜索|special:search)\b|<inputbox\b")

    def test_home_tiles_point_to_whole_indexes_and_preserve_navbox_groups(self):
        wiki = WikiSubset(ROOT)
        rows = {row["id"]: row for row in registry(ROOT)}
        navigation = wiki.template("TD2首页导航", {})
        labels = [n.text for n in nodes(navigation, "td2-home-label")]
        self.assertEqual(labels, ["[[游戏资料/装备|装备]]", "[[游戏资料/武器|武器]]", "[[游戏资料/天赋|天赋]]", "[[游戏资料/技能|技能]]", "[[游戏资料/制作与获取|制作与获取]]",
                                  "[[游戏资料/资源|资源]]", "[[游戏资料/专长|专长]]", "[[游戏资料/专精|专精]]", "[[游戏资料/原型|原型]]", "[[进度|进度]]", "[[地图|地图]]", "[[敌人图鉴|敌人图鉴]]",
                                  "[https://www.ubisoft.com/zh-cn/game/the-division/the-division-2/status 服务器状态]"])
        self.assertEqual(len(nodes(navigation, "td2-home-link")), 13)
        self.assertIn(rows["ui-home-specializations"]["title"].split(":", 1)[1], navigation)
        self.assertNotIn("TD2-Skill-Specialization-Firewall-Icon.png", navigation)
        self.assertIn("TD2-UI-Progress-Icon.png", navigation)
        self.assertIn("TD2-UI-Map-Icon.png", navigation)
        server, = nodes(navigation, "plainlinks")
        self.assertEqual(server.text, labels[-1])
        potato, = nodes(navigation, "td2-home-potato")
        self.assertEqual(potato.children, ["🥔"])
        self.assertEqual(potato.attrs["aria-hidden"], "true")
        home_source = (ROOT / rows["td2-home"]["source"]).read_text("utf8")
        self.assertEqual([wiki.expand(n.text, {}) for n in nodes(home_source, "td2-home-guide-title")],
                         ["[[游戏机制/威胁度与索敌机制|威胁度与索敌机制]]",
                          "[[游戏机制/悖论机制与特例|悖论机制与特例]]",
                          "[[游戏机制/火力压制机制|火力压制机制]]",
                          "[[实用工具/配装伤害模拟器|配装伤害模拟器]]", "[[实用工具/配装仇恨模拟器|配装仇恨模拟器]]"])
        calculators = (("site-damage-simulator", "TD2-UI-CoreAttributeWeapon-Icon.png"),
                       ("site-threat-calculator", "TD2-Skill-Symbol-Decoy-Icon.png"))
        hub = (ROOT / rows["hub-calculators"]["source"]).read_text("utf8")
        guides, tools = nodes(home_source, "td2-home-guide-list")
        icon = guides.find_all("td2-home-guide-icon")[-1]
        self.assertEqual(wiki.expand(icon.children[0], {}), "[[File:TD2-UI-LMGAmmo-Icon.png|22px|link=|alt=]]")
        tools = tools.find_all("td2-home-guide-item")
        for tool, (key, image) in zip(tools, calculators, strict=True):
            link = "[[{{TD2页面地址|" + key + "}}|" + rows[key]["title"].rsplit("/", 1)[-1] + "]]"
            self.assertEqual(home_source.count(link), 1)
            self.assertEqual(hub.count(link), 1)
            self.assertNotIn("td2-home-guide-muted", tool.attrs["class"].split())
            icon, = tool.find_all("td2-home-guide-icon")
            self.assertEqual(icon.children, ["[[File:" + image + "|22px|link=|alt=]]"])
        self.assertNotIn("分类:游戏机制", home_source)
        for heading in ("游戏资料", "游戏机制", "实用工具"):
            self.assertIn(f'id="{heading}"', home_source)
        self.assertNotIn("版本资料", home_source)
        self.assertNotRegex(home_source, r"\{\{TD2页面地址\|hub-")
        self.assertEqual(len(nodes(navigation, "td2-home-spare")), 3)
        self.assertFalse(nodes(navigation, "td2-navbox"))
        for tile in nodes(navigation, "td2-home-tile"):
            self.assertEqual(len(tile.find_all("td2-corner-node")), 4)
        status_tile, = [tile for tile in nodes(navigation,"td2-home-tile") if tile.attrs.get("data-td2-server-status") == "1"]
        self.assertEqual(status_tile.attrs["data-potato-label"], "土豆熟度")

        external_only = wiki.template("TD2首页入口", {"名称": "外部", "图标": "test.png", "外链": "https://example.com"})
        self.assertEqual(nodes(external_only, "plainlinks")[0].text, "[https://example.com 外部]")
        self.assertFalse(nodes(external_only, "td2-home-potato"))

        pairs = (("equipment-index", "equipment-navbox", {"brands", "gear_sets", "named", "exotics"}),
                 ("weapon-index", "weapon-navigation", {"normal", "named", "exotics", "signature"}))
        for index_id, nav_id, groups in pairs:
            with self.subTest(index=index_id):
                index = rows[index_id]
                indexed = wiki.expand((ROOT / index["source"]).read_text("utf8"), {})
                panels = nodes(indexed, "td2-navbox-panel")
                destinations = {p.attrs["id"]: p for p in panels if "id" in p.attrs}
                self.assertEqual(set(destinations), {"td2-index-" + group for group in groups})
                for panel in destinations.values():
                    self.assertTrue(panel.find_all("td2-navbox-card"))
                ordinary = wiki.template(rows[nav_id]["title"].split(":", 1)[1], {})
                self.assertNotIn('id="td2-index-', ordinary)
                self.assertEqual(re.findall(r'data-target="([^"]+)"', ordinary),
                                 re.findall(r'data-target="([^"]+)"', indexed))

    def test_statistics_use_the_next_power_of_two_and_preserve_an_unknown_count(self):
        wiki = WikiSubset(ROOT)
        def counts(pages, edits, followers=""):
            return wiki.expand("{{#invoke:TD2首页统计|render|页面数=" + pages +
                               "|编辑数=" + edits + "|关注数=" + followers + "}}", {})
        sample = counts("1，716", "3,851")
        self.assertEqual([n.attrs["style"] for n in nodes(sample, "td2-home-ring")],
                         ["--td2-home-arc:338.4668deg", "--td2-home-arc:301.6406deg"])
        dial, = nodes(sample, "td2-home-dial")
        reading, = dial.find_all("td2-home-reading")
        self.assertEqual(reading.text, "编辑数3851页面数1716")
        self.assertEqual(reading.find_all("td2-home-edits")[0].attrs["title"], "编辑数 3851 / 4096")
        self.assertNotRegex(sample, "[,，]")
        self.assertEqual(dial.text, reading.text)
        self.assertEqual(len(dial.find_all("td2-home-ring-filled")), 2)
        self.assertTrue(all(r.attrs.get("aria-hidden") == "true" for r in dial.find_all("td2-home-ring")))
        boundary = counts("0", "16", "0")
        self.assertEqual(nodes(boundary, "td2-home-followers")[0].text, "关注数:0")
        rings = nodes(boundary, "td2-home-ring")
        self.assertEqual(rings[0].attrs["style"], "--td2-home-arc:180.0000deg")
        self.assertEqual(rings[1].attrs["style"], "--td2-home-arc:0.0000deg")
        self.assertNotIn("td2-home-ring-filled", rings[1].attrs["class"])
        unknown = counts("", "未取得")
        self.assertEqual(nodes(unknown, "td2-home-followers")[0].text, "关注数:—")
        self.assertFalse(nodes(unknown, "td2-home-ring-filled"))
        self.assertTrue(all("style" not in r.attrs for r in nodes(unknown, "td2-home-ring")))
        self.assertEqual(nodes(unknown, "td2-home-reading")[0].text, "编辑数—页面数—")
        large = counts("12", "12,345,678")
        self.assertIn("--td2-digits:8", large)
        self.assertEqual(nodes(large, "td2-home-reading")[0].text, "编辑数12345678页面数12")
