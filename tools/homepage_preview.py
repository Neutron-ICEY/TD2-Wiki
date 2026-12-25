"""Render the homepage and its local review destinations from registered Wiki sources."""
import argparse
from datetime import datetime, timezone
from html import escape
import json
from pathlib import Path
import re
import shutil

from tools.equipment.preview import relative_images, render, write_reader_css
from tools.equipment.wikitext import WikiSubset
from tools.frontend_review import (TOPICS, reward_samples, article_markup, copy_reader_resources, enhancements, offline_skin, preview_instant,
                                   preview_runtime, reward_redirects, topic_styles)
from tools.identity import ROOT, registry
from tools.publish.asset_dependencies import AssetDependencies
from tools.talents import preview as growth


PAGES = {"td2-home": "index.html", "equipment-index": "equipment.html", "weapon-index": "weapons.html",
         **{key: slug + ".html" for key, slug in growth.SLUGS.items()},
         "skill-index": "skills.html", "mechanic-threat": "threat.html",
         "mechanic-paradox-detail": "paradox.html", "mechanic-suppression": "suppression.html",
         "resource-index": "resources.html",
         "crafting-acquisition-guide": "crafting-acquisition.html", "hub-reference": "hub-reference.html",
         **{key: name + ".html" for key, name in TOPICS.items()}}
HUD_NUMERALS = ROOT / "resources/game/current/raw_files/rogue/baked/fonts/preset fonts/borda/borda-medium.otf"
MEDIA = {
    "skin.css": "tools/equipment/preview-skin.css",
    "common.css": "wiki/pages/site/Common.css",
    "reader.js": "ui/brand-sets/brand-sets.js",
}

def huiji_snapshot(raw, snapshot):
    """Substitute captured Huiji output for services unavailable in the offline preview."""
    if snapshot is None:
        snapshot = {
            "magicWords": dict.fromkeys(("NUMBEROFARTICLES:R", "NUMBEROFEDITS:R", "NUMBEROFFOLLOWERS"), "—"),
            "latestComments": {"html": ""}, "activityRows": [],
        }
    for word, count in snapshot["magicWords"].items():
        raw = raw.replace("{{" + word + "}}", str(count))
    raw = raw.replace("<commentsoftheday />", snapshot["latestComments"]["html"])

    def activity(match):
        rows = snapshot["activityRows"][:int(match[1])]
        return '<div class="activityembed-wrapper">' + "".join(rows) + '</div>'

    return re.sub(r'<siteactivity style="log" limit="(\d+)"\s*/>', activity, raw)


def portable_recordings(output):
    """Provide file: previews with the same lazy recording pages without a local server."""
    copies = {}
    for group in ('comms', 'blacksites'):
        page = output / ('progress-collectibles-' + group + '.html')
        source = page.read_text('utf8')
        links = re.findall(r'href="(progress-collectibles-' + group + r'-[\w-]+\.html)#recording-[A-F0-9]{32}"', source)
        for file in sorted(set(links)):
            html = (output / file).read_text('utf8')
            copies[output / 'recordings' / (file + '.js')] = 'document.currentScript.receive(' + json.dumps(html, ensure_ascii=False) + ');\n'
        if links:
            copies[page] = source.replace('<script src="reader.js">', '<script src="portable.js"></script><script src="reader.js">')
    (output / 'recordings').mkdir()
    shutil.copyfile(ROOT / 'tools/progress/portable.js', output / 'portable.js')
    for path, text in copies.items():
        path.write_bytes(text.encode())


def build(output, skin_snapshot=None, as_of=None, *, without_assets=False, portable=False,
          catalog_links=False, frontend=None):
    snapshot = None if without_assets else json.loads(Path(__file__).with_name("homepage-preview-snapshot.json").read_text("utf-8"))
    preview_date = preview_instant(as_of) if as_of is not None else datetime.now(timezone.utc)
    entries = registry(ROOT)
    by_id = {row["id"]: row for row in entries}
    rewards = {key: name for key, name in reward_samples(by_id, without_assets=without_assets).items() if key not in PAGES}
    if portable and without_assets:
        raise ValueError('Portable preview requires local media')
    pages = PAGES | {key: name + ".html" for key, name in rewards.items()}
    catalog = growth.project(ROOT, entries)
    links = growth.destinations(catalog) if catalog_links else []
    destinations = growth.targets(by_id, links)
    for key in destinations:
        pages.setdefault(key, key + '.html')
    page_urls = {by_id[key]["title"]: name for key, name in pages.items()}
    reward_redirects(by_id, page_urls)

    def source(row):
        return (ROOT / row["source"]).read_text(encoding="utf-8")

    deps = AssetDependencies(entries, source)
    icons = {"damage-simulator-background"}
    for key in ("td2-home", "td2-home-season-data", "td2-home-event-data", "td2-home-statistics",
                "td2-home-navigation", "equipment-navbox", "weapon-navigation", "mechanics-navigation", "callout-template",
                "mechanic-threat", "mechanic-paradox-detail", "mechanic-suppression", "resource-index",
                *(row["id"] for row in entries if row.get("generator") in ("tools.season_topic", "tools.progress", "tools.progress.map"))):
        icons.update(deps.resolve(by_id[key]))
    if not without_assets:
        # Weapon inspectors include a shared navbox and the selected models' artwork.
        files = {row["title"].split(":", 1)[1]: row["id"] for row in entries if row["kind"] == "assets"}
        for key in dict.fromkeys([*rewards, *destinations]):
            row = by_id[key]
            expanded = WikiSubset(ROOT, page_title=row["title"], today=preview_date).expand(source(row), {})
            icons.update(files[name] for name in re.findall(r"\[\[(?:File|文件):([^|\]]+)", expanded) if name in files)

    styles = source(by_id["td2-home-style"]).strip()
    if not (styles.startswith("<style>") and styles.endswith("</style>")):
        raise ValueError("Expected the homepage Html stylesheet")
    output.mkdir(parents=True, exist_ok=False)
    images = output / "images"
    images.mkdir()
    site_css = copy_reader_resources(output)
    if not without_assets:
        shutil.copy(Path(__file__).with_name("homepage-preview-avatar.png"), images)
        for key in icons:
            row = by_id[key]
            shutil.copyfile(ROOT / row["source"], images / row["title"].split(":", 1)[1])
    local_numerals = ""
    if not without_assets and HUD_NUMERALS.is_file():
        shutil.copyfile(HUD_NUMERALS, images / HUD_NUMERALS.name)
        local_numerals = ('<style>@font-face{font-family:"Borda Medium";src:local("Borda Medium"),'
                          'url("images/borda-medium.otf") format("opentype");unicode-range:U+0030-0039}</style>')
    write_reader_css(ROOT, output, without_assets=without_assets)
    for name, relative in MEDIA.items():
        # The assembled Reader includes the actual atlas binding. Do not replace it with the source stub.
        origin = frontend / 'resources/TD2Reader.js' if frontend and name == 'reader.js' else ROOT / relative
        shutil.copyfile(origin, output / name)
    if skin_snapshot is not None and not without_assets:
        sheets = {"media/wiki-background.png": "reader.css", "media/Sansation_Regular.ttf": "common.css"}
        manifest = json.loads((skin_snapshot / "manifest.json").read_text(encoding="utf-8"))
        for asset in manifest["files"]:
            if asset["file"] in sheets:
                original = skin_snapshot / asset["file"]
                css = output / sheets[asset["file"]]
                local = shutil.copyfile(original, images / original.name)
                css.write_text(css.read_text(encoding="utf-8").replace(asset["url"], local.relative_to(output).as_posix()),
                               encoding="utf-8")
    offline_skin(output, without_assets)
    growth.install(ROOT, entries, output, page_urls, without_assets=without_assets, catalog=catalog, frontend=frontend)
    (output / "home.css").write_text(styles.removeprefix("<style>").removesuffix("</style>").strip() + "\n", encoding="utf-8")

    for key, name in [*pages.items(), ("td2-home", "empty.html")]:
        row = by_id[key]
        raw = re.sub(r"__(?:NOTITLE|NOTOC|NOEDITSECTION|NOCOMMENT|NOREC)__", "", source(row))
        style_link = ""
        heading = ""
        script = preview_runtime(row["title"], preview_date if as_of else None) + '<script src="reader.js"></script>'
        if key == "td2-home":
            call = "{{#html:" + by_id["td2-home-style"]["title"].split(":", 1)[1] + "|{} }}"
            if raw.count(call) != 1:
                raise ValueError("Homepage must include its own Html stylesheet once")
            raw = huiji_snapshot(raw.replace(call, ""), snapshot)
            if name == "empty.html":
                raw = raw.replace("{{TD2首页消息栏}}", "{{TD2首页消息栏|赛季=|活动=}}", 1)
            style_link = '<link rel="stylesheet" href="home.css">' + local_numerals
        else:
            if key == "mechanic-paradox-detail":
                raw = raw.replace("{{#html:TD2原型样式|{} }}", "")
                style_link = source(by_id["prototype-style"])
            if key == "resource-index":
                raw = re.sub(r"\{\{#html:TD2资源样式\|\{\}\s*\}\}", "", raw)
                style_link = source(by_id["resource-style"])
            heading = '<header id="firstHeading" class="page-header"><h1>' + escape(row["title"]) + "</h1></header>"
        body = relative_images(render(raw, output, page_urls, today=preview_date, page_title=row["title"],
                                      namespace=row["namespace"]))
        if key in TOPICS:
            body, style_link = topic_styles(body, by_id)
        if key in growth.SLUGS:
            body = growth.mount(body, source(by_id["talents-style"]))
            script += '<script src="growth-preview.js"></script>'
        script += enhancements(body)

        if key.startswith("mechanic-") or key in TOPICS:
            body = article_markup(body)

        def bullet_list(match):
            return "<ul>" + "".join("<li>" + line[2:] + "</li>" for line in match[0].splitlines()) + "</ul>\n"

        body = re.sub(r"^(?:\* [^\n]*(?:\n|$))+", bullet_list, body, flags=re.M)
        tab_title = "全境封锁2" if key == "td2-home" else escape(row["title"]) + " · 全境封锁2"
        shell = f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script>document.documentElement.classList.add('client-js')</script>
<title>{tab_title}</title>
<link rel="stylesheet" href="skin.css"><link rel="stylesheet" href="common.css"><link rel="stylesheet" href="reader.css">
<style>
body {{ margin: 0; min-height: 100vh; color: #f5f5f5; line-height: 1.5; background: #191919; }}
main {{ max-width: 74rem; margin: 0 auto; padding: clamp(.8rem, 3vw, 2.5rem); }}
</style>{site_css}{style_link}</head>
<body class="ns-0 ns-subject action-view sitedir-ltr"><main id="wiki-body"><div id="content">{heading}
<div id="mw-content-text" class="mw-content-ltr"><div class="mw-parser-output">{body}</div></div>
</div></main>{script}</body></html>
"""
        (output / name).write_text(shell, encoding="utf-8")
        if name == "index.html":
            (output / "release.html").write_text(shell.replace(local_numerals, "", 1), encoding="utf-8")
    if portable:
        portable_recordings(output)
    if links:
        growth.check_targets(links, output, page_urls)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Fresh static preview directory")
    parser.add_argument("--skin-snapshot", type=Path, help="Huiji backup with manifest.json and original skin media")
    parser.add_argument("--as-of", type=datetime.fromisoformat, help="Replay at an ISO date/time; absent timezone means Beijing time")
    parser.add_argument("--without-assets", action="store_true", help="Preview without local images or a captured site activity sample")
    parser.add_argument("--portable", action="store_true", help="Support lazy recording playback from file URLs")
    parser.add_argument("--catalog-links", action="store_true", help="Render and verify all equipment and tree links")
    parser.add_argument("--frontend", type=Path, help="Check growth scripts against a formal frontend candidate")
    args = parser.parse_args()
    build(args.output, args.skin_snapshot, args.as_of, without_assets=args.without_assets, portable=args.portable,
          catalog_links=args.catalog_links, frontend=args.frontend)
