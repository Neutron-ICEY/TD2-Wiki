"""Recover progression/attribute expressions and trace directly selected behavior, visual and skill graphs."""
from collections import Counter, deque
from functools import lru_cache
import gzip
import json
from pathlib import Path
import re

from tools.skills.formulas import calculate, expression, Unknown
from .catalog import ID, LAB, PREFIX, RAW, SAMPLES, field, field_map, includes, jsonline, read, relative, save, tree


def definitions(pattern, kind):
    result = {}
    for path in sorted(RAW.glob(pattern)):
        owner=path.relative_to(RAW).as_posix()
        for n in tree.walk(read(owner)):
            if n["header"].startswith(kind+" ") and (m:=ID.search(n["header"])):
                result.setdefault(m[1],[]).append((owner,n))
    return result


def progression(row, by_uid):
    ref=row["fields"]["myAttributeProgression"]
    owner,node=by_uid[ref["uid"]][0]
    chain=[]
    values={}
    while owner not in [s for s,n in chain]:
        chain.append((owner,node))
        parent=node["header"].partition(" : ")[2].lower()
        if not parent:
            break
        choices=[p for p in includes(read(owner),owner) if Path(p).stem==parent]
        owner,=choices
        node,=[c for c in read(owner)["children"] if c["header"].startswith("AttributeProgression ")]
    for source,node in reversed(chain):
        attrs=tree.child(node,"myAttributes")
        for n in (attrs or {}).get("children",[]):
            uid=field(n,"myAttributeUID")
            values[uid]=dict(source=source, line=n["line"],label=n["header"],**{k:v for k,(v,_) in field_map(n).items()})
    return dict(files=[p for p,n in chain], declarations={p:n for p,n in chain},base_by_uid=values)


def dictionaries():
    rows=definitions("*/game system data/juice/attribute/dictionary/*.mdict","AttributeDefinition")
    result={}
    for uid, matches in rows.items():
        for owner,n in matches:
            key=n["header"].split(" <")[0].partition(" ")[2].lower()
            result.setdefault(key,[]).append(dict(uid=uid,source=owner,line=n["line"],base=field(n,"myOriginalFormula"),
                rounding=field(n,"myRoundMode"),branches=[dict(condition=field(b,"myCondition"),formula=field(b,"myFormula"),line=b["line"])
                    for b in (tree.child(n,"mySpecializations") or {}).get("children",[])]))
    return result


def evaluate(key, dictionary, inputs, base, visited):
    active=set()
    @lru_cache(None)
    def lookup(k):
        k=k.lower()
        if k in inputs:
            return inputs[k]
        if k in active or len(dictionary.get(k,[]))!=1:
            raise Unknown(k)
        active.add(k)
        spec=dictionary[k][0]
        visited.add(k)
        def read_expr(s):
            return calculate(expression(re.sub(r"!(?!=)"," not ",s).strip()),lookup)
        try:
            formula=spec["base"]
            for branch in spec["branches"]:
                if read_expr(branch["condition"]):
                    formula=branch["formula"]
                    break
            value=read_expr(formula) if formula else 0
            if spec["uid"] in base:
                entry=base[spec["uid"]]
                if float(entry.get("myGainPerLevel","0"))!=0:
                    raise Unknown("nonzero growth "+k)
                value+=float(entry.get("myBaseValue","0"))
            return value
        finally:
            active.remove(k)
    try:
        return dict(value=lookup(key))
    except (Unknown, SyntaxError, TypeError, ArithmeticError) as err:
        return dict(unresolved=str(err))


def compute(out):
    samples=json.loads((out/"samples.json").read_text("utf8"))
    prog=definitions("*/game system data/juice/attribute/progression/*.mattrib","AttributeProgression")
    dictionary=dictionaries()
    gauge={field(n,"myName"):n for n in tree.walk(read(PREFIX+"stagger/stagger.juice")) if n["header"].startswith("StaggerGauge ")}
    result,visited={},set()
    # Every external game input below is an explicit hypothesis for this controlled ordinary PvE calculation.
    zero=("agent.coopbuff game.currentmodescalinglevel agent.israidnpc agent.isplayingreaper agent.isspecopnpc "
          "agent.iscompanion agent.isimmersion agent.isownedbyplayer agent.iscompound agent.istargetpoint "
          "game.isspecop agent.isplayer agent.isindarkzone agent.isplayinginvasion agent.isplayingpearl "
          "agent.isplayingraid agent.inraid agent.isinoccupiedzone agent.isinconflict game.ispvp "
          "agent.isinbattleground agent.isinorganizedpvp agent.innormalizedzone game.isdarkzoneblackouthardcore "
          "game.dungeonlevel game.challengeleveldarkzone game.isblackoutdarkzone agent.isinpvpzone").split()
    base_inputs=dict.fromkeys(zero,0)
    base_inputs.update({"agent.isnpc":1,"infinitedifficulty.currenthpscale":1,"infinitedifficulty.currentarmorscale":1,
                        "infinitedifficulty.currentdamagescale":1})
    study_inputs={"soloplayerstorymissiondeathcountfinal":0,"playerspawnedagentbool":0}
    for key in (*SAMPLES,"cle_assault_vir",*(k+"_named" for k in SAMPLES)):
        row=samples[key]
        stats=progression(row,prog)
        role=row["fields"]["myMinRole"]
        gauges=[dict(body=p["body"],gauge=gauge.get(p["gauge"]),script=p["script"]) for p in row["weakpoints"]]
        runs=[]
        for level in (1,25,26,30,31,40):
            for difficulty in range(7):
                for size in (1,2,3,4):
                    inputs={**base_inputs,**study_inputs,"agent.level":level,"agent.missiondifficulty":difficulty,
                            "playercountfinal":size,**{"agent.isrole"+r.lower():int(r==role) for r in ("Veteran","Elite","Named")}}
                    for item in ("npc_isarchetypesniper","npc_isarchetyperusher","npc_isarchetypeboss"):
                        inputs[item]=0
                    for item in ("npc_isfactioncleaner","npc_isfactionthug"):
                        inputs[item]=int(item=="npc_isfactioncleaner" and key.startswith("cle_"))
                    stats_out={k:evaluate(k,dictionary,inputs,stats["base_by_uid"],visited) for k in (
                        "basecurve","npcbasecurve","healthdifficultychallengelevelcalc",
                        "scalingdifficultyhealthmod","scalingdifficultyvehiclehealthmod","npcrolehealthscalingcalc",
                        "npcweapondamagemodfinal","npchealthfinal","healthfinal","npcarmorfinal")}
                    runs.append(dict(level=level, difficulty=difficulty, party=size, role=role,results=stats_out))
        result[key]=dict(progression=stats,gauges=gauges,scenarios=runs)
    # Preserve all branches and their dependencies, including branches excluded from the example scenario.
    queue=deque(visited)
    while queue:
        spec=dictionary[queue.popleft()]
        for row in spec:
            expressions=[row["base"]]+[v for b in row["branches"] for v in (b["condition"],b["formula"])]
            for term in re.findall(r'[a-z_][a-z0-9_.]*'," ".join(expressions).lower()):
                if term in dictionary and term not in visited:
                    visited.add(term)
                    queue.append(term)
    save(out/"mechanics.json",dict(context=base_inputs,explicit_scenario_inputs=study_inputs, samples=result,
                                   dictionary={k:dictionary[k] for k in sorted(visited)}))


GRAPH_PATH = re.compile(r'"((?:hunter|rogue|snowdrop)/[^"\r\n]+\.[a-z0-9_]+)"',re.I)
FOLLOW={".mgraphobject",".mcompoundnode",".mskillscriptgraph",".mbehavior"}


def graph_index(out):
    paths=json.loads((out/"reference-paths.json").read_text("utf8"))
    queue=deque(p for p in paths if Path(p).suffix in FOLLOW or p.endswith(".mskillscriptjuice"))
    roots=set(queue)
    seen,missing=set(),[]
    kinds, counts=Counter(),Counter()
    leaf=set()
    with gzip.open(out/"graph-refs.jsonl.gz","wt",encoding="utf8") as stream:
        while queue:
            p=queue.popleft()
            if p in seen:
                continue
            seen.add(p)
            if p.endswith(".mskillscriptjuice"):
                if not (RAW/p).is_file():
                    missing.append(p)
                    continue
                links=sorted({relative(p,field(n,"myGraphFilename")) for n in tree.walk(read(p)) if field(n,"myGraphFilename")})
                queue.extend(links)
                jsonline(stream,dict(source=p,targets=links,types={},connection_rows=0,kind="skill_descriptor"))
                counts.update({"skill_descriptors":1,"unique_file_edges":len(links)})
                continue
            path=RAW/(p+".decompiled")
            if not path.is_file():
                missing.append(p)
                continue
            src=path.read_text("utf8")
            links=sorted({m.casefold() for m in GRAPH_PATH.findall(src)})
            types=Counter(re.findall(r'^\s*type = "([^"]+)",',src,re.M))
            edge_count=len(re.findall(r'^\s*-?\d+ -?\d+ -?\d+ -?\d+,',src,re.M))
            jsonline(stream,dict(source=p,targets=links,types=types,connection_rows=edge_count))
            kinds.update(types)
            counts.update({"graphs":1,"unique_file_edges":len(links),"connection_rows":edge_count})
            for target in links:
                if Path(target).suffix in FOLLOW or target.endswith(".mskillscriptjuice"):
                    queue.append(target)
                else:
                    leaf.add(target)
    save(out/"graph-coverage.json",dict(roots=sorted(roots),counts=counts,missing=sorted(missing),
                                      leaves=sorted(leaf),node_types=kinds))


if __name__=="__main__":
    target=LAB/"catalog"
    compute(target)
    graph_index(target)
