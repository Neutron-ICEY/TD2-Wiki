"""Inventory the installed export and resolve NPC definitions, scoped parents and declared fields."""
import argparse
from collections import Counter, defaultdict, deque
import gzip
import hashlib
import json
from pathlib import Path, PurePosixPath
import os
import posixpath
import re

from tools.equipment import native_tree as tree
from tools.equipment.native import Native
from tools.identity import ROOT, raw_json

GAME = ROOT / "resources/game"
RAW = GAME / "current/raw_files"
CATALOGS = ROOT / "evidence/enemies/catalogs"
DOC = ROOT / "docs/research/enemies"
LAB = ROOT / "dist/enemies-lab"
BUILD = os.getenv("TD2_ENEMIES_BUILD", "27507516")
if not re.fullmatch(r"[0-9]+", BUILD):
    raise ValueError("TD2_ENEMIES_BUILD must be a numeric Steam build ID")
AI = "hunter/game system data/juice/ai/"
PREFIX = AI.split("ai/")[0]
SAMPLES = ("cle_assault", "cle_tank", "end_bigdog")
ID = re.compile(r'<\s*uid=([0-9a-f]{32})\s*>', re.I)
UIDREF = re.compile(r'=\s*(?:"([^"]+)"|(\S+))\s+([0-9a-f]{32})$', re.I)
PATH = re.compile(r'"((?:hunter|rogue|snowdrop)/[^"]+\.[a-z0-9_]+)"|(?<![\w/])((?:hunter|rogue|snowdrop)/[^\s"<>]+\.[a-z0-9_]+)', re.I)
RELATIVE_PATH = re.compile(r'"((?:\.{1,2}/)[^"]+\.[a-z0-9_]+)"|(?<![\w/])((?:\.{1,2}/)[^\s"<>]+\.[a-z0-9_]+)',re.I)
GUID = re.compile(r'guid = #([0-9a-f]{32})', re.I)
LOC = Native(RAW)


def batch_path(plan):
    build, name = plan["build"], plan["catalog_batch"]
    if not re.fullmatch(r"[0-9]+", build) or not re.fullmatch(f"enemies-catalog-{build}-[0-9]{{8}}-[0-9]{{3}}", name):
        raise ValueError("Expected a separate catalog batch for this build")
    return CATALOGS / name


def batch_origin(batch):
    """Check the frozen bytes. The original export name is provenance, never a read path."""
    names = ("coverage.json", "inventory.jsonl.gz", "npcs.jsonl.gz")
    for name in ("origin.json", *names):
        path = batch / name
        if path.resolve() != path or not path.is_file():
            raise ValueError(f"Missing or linked catalog input: {path}")
    origin = raw_json(batch / "origin.json")
    if origin["sha256"] != {name: hashlib.sha256((batch / name).read_bytes()).hexdigest() for name in names}:
        raise ValueError(f"Catalog input digest mismatch: {batch.name}")
    if origin["source"] != "dist/" + batch.name:
        raise ValueError(f"Unexpected catalog origin: {batch.name}")
    return origin["source"]


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf8")


def jsonline(stream, obj):
    stream.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")


def read(source):
    return tree.parse((RAW / source).read_text("utf-8-sig"))


def field(node, key):
    return tree.prop(node, key, "").strip('"')


def ref(value):
    match = UIDREF.search(value)
    return dict(name=match[1] or match[2], uid=match[3].upper()) if match else None


def localized(value):
    match = GUID.search(value)
    if match and "enabled = false" not in value:
        key = match[1].upper()
        return dict(guid=key, **{lang: LOC.localization(lang).get(key) for lang in ("zh", "en")})
    return None


def relative(owner, target):
    target = target.strip('"').casefold()
    if target.startswith(("hunter/", "rogue/", "snowdrop/")):
        return target
    return posixpath.normpath(posixpath.join(posixpath.dirname(owner), target))


def includes(doc, owner):
    return [relative(owner, v[8:]) for v, _ in doc["properties"] if v.startswith("include ")]


def scope(path):
    if path.endswith(".mnpc"):
        return "npc"
    if "/game system data/" in path:
        for group in ("ai", "faction", "combat", "agentcollision", "stagger", "spawn", "attribute",
                      "bounty", "livingworldencounter", "livingworldsimulation", "sensorprofiles",
                      "shootsequence", "collisionmaterials", "infinitedifficulty"):
            if "/" + group + "/" in path:
                return "system/" + group
        if "/bodypart" in path:
            return "system/bodypart"
    if "/nodes/compounds/behavior/" in path:
        return "behavior-compounds"
    if "/enemy_factions/" in path or "/art/weapons/npc/" in path:
        return "character-art/" + path.partition("/")[0]
    if "/graph objects/" in path and any(k in path.rsplit("/", 1)[-1] for k in ("fac_", "w_npc", "skeleton_")):
        return "visual-graph"
    if "/skillscript/" in path and any(k in path for k in ("/npc", "/weakpoint", "/ai_")):
        return "npc-skills"
    if "/ui/" in path and any(k in path for k in ("archetype", "faction", "enemytype", "enemy_type", "classicon")):
        return "ui-art"
    return None


def factions():
    f = {}
    for node in read(PREFIX + "faction/factions.juice")["children"]:
        m = ID.search(node["header"])
        if node["header"].startswith("Faction ") and m:
            f[m[1]] = dict(name=field(node, "myName"), symbol=name_id(node)[0], ui=localized(field(node, "myUIName")), line=node["line"])
    for group in tree.walk(read(PREFIX + "faction/factionrelationtable.juice")):
        if not group["header"].startswith("FactionRelations "):
            continue
        owner = ref(field(group, "myFaction"))
        relations = tree.child(group, "myFactionRelations")
        if not (owner and relations):
            continue
        for row in relations["children"]:
            target = ref(field(row, "myFaction"))
            if target and target["name"] == "Player" and owner["uid"] in f:
                f[owner["uid"]]["towards_player"] = dict(value=field(row, "myRelation") or None, line=row["line"])
    return f


def field_map(node):
    return {k: (v, n) for text, n in node["properties"] for k, _, v in [text.partition(" ")]}


def name_id(node):
    head = node["header"]
    return head.split(" <")[0].partition(" ")[2].strip('"'), ID.search(head)[1]


def included_symbol(owner, name, kind):
    """Resolve a bare symbol value (no target UID) through the owner's direct includes."""
    matches = [dict(name=found, uid=uid.upper(), source=target, resolution="included_symbol")
               for target in includes(read(owner), owner) if (RAW / target).is_file()
               for n in read(target)["children"] if n["header"].startswith(kind + " ") and ID.search(n["header"])
               for found, uid in [name_id(n)] if found.casefold() == name.casefold()]
    return matches[0] if len(matches) == 1 else None


def run(out):
    if out.resolve().is_relative_to(CATALOGS.resolve()):
        raise ValueError("Generate a separate working catalog outside the frozen inputs")
    out.mkdir(parents=True, exist_ok=True)
    files = sorted(p for ns in ("hunter", "rogue") for p in (RAW / ns / "game system data/juice/ai/npc").glob("*.mnpc"))
    sources = {p.relative_to(RAW).as_posix().lower() for p in files}
    # NPCs in maps, other modules, or future folders must enter the same census.
    rows_total = 0
    groups, origins = Counter(), Counter()
    meta = json.loads((GAME / "source.json").read_text("utf8"))
    manifest_hash = hashlib.sha256()
    with (GAME / "manifest.jsonl").open("rb") as stream, gzip.open(out/"inventory.jsonl.gz","wt",encoding="utf8") as inventory:
        for line in stream:
            manifest_hash.update(line)
            row = json.loads(line)
            rows_total += 1
            p = row["path"].casefold()
            group = scope(p)
            if group:
                groups[group] += 1
                origins[row["source_id"]] += 1
                jsonline(inventory, dict(group=group, **row))
            if p.startswith("raw_files/") and p.endswith(".mnpc"):
                sources.add(p.removeprefix("raw_files/"))
    if manifest_hash.hexdigest() != meta["manifest_sha256"] or rows_total != meta["files"]:
        raise ValueError("Source metadata and manifest do not identify the same inventory")
    children, inc, heads, by_name = {}, {}, {}, defaultdict(list)
    issues, edges, declared_paths = [], [], set()
    for source in sorted(sources):
        try:
            doc = read(source)
            inc[source] = includes(doc, source)
            nodes = [n for n in doc["children"] if n["header"].startswith("NPC ") and ID.search(n["header"])]
            nodes.extend(dict(header=v, line=num, properties=[], children=[]) for v,num in doc["properties"]
                         if v.startswith("NPC ") and ID.search(v) and " > = " in v)
            if len(nodes) != 1:
                issues.append([source, "NPC declarations", len(nodes)])
                continue
            node, = nodes
        except (OSError, UnicodeError, ValueError) as error:
            issues.append([source, str(error)])
            continue
        name, uid = name_id(node)
        children[source] = node
        by_name[name.casefold()].append(source)
        alias = node["header"].partition(" > = ")[2]
        target = ref("= " + alias) if alias else None
        parent = node["header"].partition(" : ")[2].strip('"') or (target["name"] if target else alias.strip('"'))
        heads[source] = dict(name=name, uid=uid, source=source, kind="alias" if alias else "definition",
                             target_uid=target and target["uid"], parent_name=parent or None)
        for target in inc[source]:
            declared_paths.add(target)
            edges.append([source, "include", target, None])
        for sub in [node, *tree.walk(node)]:
            for line, number in sub["properties"]:
                link = ref(line)
                if link:
                    edges.append([source, line.split(" ")[0], link["uid"], number])
                for pattern in (PATH, RELATIVE_PATH):
                    for match in pattern.finditer(line):
                        path = relative(source,match[1] or match[2])
                        declared_paths.add(path)
                        edges.append([source, line.split(" ")[0], path, number])
    def find_parent(source):
        name = heads[source]["parent_name"]
        if not name:
            return None
        candidates = set(by_name[name.casefold()])
        if uid := heads[source]["target_uid"]:
            candidates = {p for p in candidates if heads[p]["uid"] == uid}
        queue, seen = deque([source]), {source}
        while queue:
            layer = {p for _ in range(len(queue)) for p in inc.get(queue.popleft(), []) if p.endswith(".mnpc") and p not in seen}
            matches = layer & candidates
            if len(matches) == 1:
                return next(iter(matches))
            if matches:
                break
            seen.update(layer)
            queue.extend(layer)
        issues.append([source, "parent outside unambiguous NPC include chain", name, sorted(candidates)])
        return None
    for source in heads:
        heads[source]["parent"] = find_parent(source)
    f = factions()
    faction_symbols = {v["symbol"].casefold():uid for uid,v in f.items()}
    if len(faction_symbols) != len(f):
        raise ValueError("Faction symbols must resolve uniquely")
    schema = next(n for n in read("hunter/game system data/fruit/ai/npc.fruit")["children"] if n["header"].startswith("class NPC <"))
    defaults = {}
    for line, num in schema["properties"]:
        m = re.match(r'\S+\s+(my\w+)\s+("[^"]*"|[^\s<]+)', line)
        if m:
            defaults[m[1]] = (m[2], num)
    fields = ("myArchetype myDefaultFaction myMinRole myVisualGenerationFile myGraphObjectFile myAttributeProgression "
              "myBehavior myHitbox myIsHuman myIsMech myIsDrone myIsWildlife myDisableUI myDisableVision "
              "myUIName myUIRankName myBaseThreatProfile myActionThreatProfile myPerceptionProfile myDetectionProfile "
              "myAIVisionConeTypeName myAimProfile myDifficultyScore myAnimSystemType myIsPlotNPC").split()
    matrix, archetypes, hostile, reasons, parent_depth = defaultdict(Counter), Counter(), Counter(), Counter(), Counter()
    sample_rows, ids = {}, Counter()
    with gzip.open(out/"npcs.jsonl.gz","wt",encoding="utf8") as output:
        for source, head in heads.items():
            chain, p = [], source
            while p and p not in chain:
                chain.append(p)
                p = heads[p]["parent"]
            if p:
                issues.append([source, "cycle", p])
            combined, blocks, owners = {}, {}, {}
            for p in reversed(chain):
                for key, (v, num) in field_map(children[p]).items():
                    combined[key] = v
                    owners[key] = [p, num]
                for sub in children[p]["children"]:
                    blocks[sub["header"]] = sub
                    owners[sub["header"]] = [p, sub["line"]]
            effective = {}
            for k in fields:
                v = combined.get(k, defaults.get(k, (None,))[0])
                if k in ("myUIName","myUIRankName"):
                    v = localized(v or "")
                elif isinstance(v, str):
                    v = ref(v) or v.strip('"')
                    if k == "myDefaultFaction" and isinstance(v, str) and " > = " in v:
                        name = v.partition(" > = ")[2].strip('"')
                        if uid := faction_symbols.get(name.casefold()):
                            v = dict(name=name, uid=uid, resolution="unique_faction_symbol")
                    elif k == "myAttributeProgression" and k in owners and isinstance(v, str) and " > = " in v:
                        v = included_symbol(owners[k][0], v.partition(" > = ")[2].strip('"'), "AttributeProgression") or v
                effective[k] = v
            fac = effective["myDefaultFaction"]
            fac_id = fac["uid"] if isinstance(fac, dict) else "unresolved"
            rel = f.get(fac_id, {}).get("towards_player", {}).get("value")
            arche = effective["myArchetype"] or "unresolved"
            matrix[fac_id][arche] += 1
            archetypes[arche] += 1
            if rel == "Aggressive":
                hostile[arche] += 1
            name = head["name"].casefold()
            reason = ("art_prefixed_ui_and_vision_disabled" if name.startswith("art_") and effective["myDisableUI"] == effective["myDisableVision"] == "TRUE"
                      else "explicitly_aggressive_faction" if rel == "Aggressive" else "other_or_unresolved_relation")
            reasons[reason] += 1
            parent_depth[len(chain)-1] += 1
            ids[head["uid"]] += 1
            wp = blocks.get("myWeakPoints", {}).get("children", [])
            parts = [dict(name=n["header"].partition(" ")[2].strip('"'), line=n["line"],
                          body=ref(field(n,"myBodyPart")), script=ref(field(n,"mySkillScriptTriggerAction")),
                          gauge=field(n,"myStaggerGaugeName"), flags={k:v for k,(v,_) in field_map(n).items() if v in ("TRUE","FALSE")}) for n in wp]
            row = dict(**head, lineage=chain, fields=effective, owners={k:owners[k] for k in set(fields) | set(blocks) if k in owners},
                       overrides=list(field_map(children[source]))+[n["header"] for n in children[source]["children"]],
                       weakpoints=parts, filter_evidence=reason, declared=children[source])
            jsonline(output, row)
            if name in SAMPLES or name in {s+"_named" for s in SAMPLES} or name in ("cle_assault_vir","end_bigdog_grenadier"):
                row["resolved_blocks"] = blocks
                inspect = blocks.get("myInspectInfo", {})
                row["official_inspect"] = {k:localized(v) for k,(v,_) in field_map(inspect or {"properties":[]}).items() if GUID.search(v)}
                sample_rows[name] = row
    with gzip.open(out/"references.jsonl.gz","wt",encoding="utf8") as output:
        for e in edges:
            jsonline(output,e)
        for s,h in heads.items():
            if h["parent"]:
                jsonline(output,[s,"parent",h["parent"],children[s]["line"]])
    checks = {p:(RAW/p).is_file() for p in sorted(declared_paths)}
    save(out/"reference-paths.json", checks)
    arche_names = {field(n,"myArchetype") or "Unset":localized(field(n,"myUIName")) for n in tree.walk(read(AI+"archetypes/archetypenames.juice")) if n["header"].startswith("NPCArchetypeName ")}
    enum = next(n for n in read("hunter/game system data/fruit/ai/npctypes.fruit")["children"] if n["header"].startswith("enum NPCArchetype "))
    summary = dict(manifest_sha256=manifest_hash.hexdigest(), manifest_rows=rows_total, inventory_groups=groups, inventory_source_ids=origins,
                   npc_files=len(sources), parsed=len(heads), unique_uids=len(ids), duplicate_uids={k:v for k,v in ids.items() if v>1},
                   aliases=sum(h["kind"]=="alias" for h in heads.values()),
                   parent_edges=sum(bool(h["parent"]) for h in heads.values()), depth=parent_depth, issues=issues,
                   declared_edges=len(edges), declared_path_count=len(checks), missing_native_paths=[p for p,v in checks.items() if not v],
                   schema_defaults=defaults, faction_definitions=f, faction_archetype_matrix=matrix, archetype_names=arche_names,
                   archetype_enum=[v.split("//")[0].strip() for v,_ in enum["properties"] if v.split("//")[0].strip()],
                   archetypes_used=archetypes, aggressive_faction_definitions=hostile, filter_counts=reasons)
    save(out/"samples.json", sample_rows)
    save(out/"coverage.json", summary)
    print(json.dumps({k:summary[k] for k in ("npc_files","parsed","unique_uids","parent_edges","depth","filter_counts")}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=LAB/"catalog")
    run(parser.parse_args().output)
