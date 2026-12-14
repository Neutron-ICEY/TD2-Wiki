"""Read local node IDs, scalar fields and ordered connections from Hunter graph exports."""
from collections import defaultdict
import re


def frames(owner, raw, *, implicit_ids=False):
    groups=defaultdict(lambda:dict(nodes={},edges=[]))
    stack={}
    for i,line in enumerate((raw/(owner+".decompiled")).read_text("utf8").splitlines(),1):
        level=len(line)-len(line.lstrip("\t"))
        for d in tuple(stack):
            if d>=level:
                del stack[d]
        line=line.strip()
        parents=tuple(stack.values())
        if line.endswith("= {") or line=="{":
            stack[level]=line.removesuffix("= {").strip() if line!="{" else "{"
            if parents and parents[-1]=="nodesById":
                # Dense compound arrays encode the local ID by position instead of [id].
                if implicit_ids and line=="{":
                    stack[level]=f"[{len(groups[parents[:-1]]['nodes'])}]"
                m=re.fullmatch(r"\[(\d+)\]",stack[level])
                if m:
                    groups[parents[:-1]]["nodes"][int(m[1])]=dict(line=i)
        elif parents and parents[-1]=="connectionsById":
            if m:=re.fullmatch(r"(-?\d+) (-?\d+) (-?\d+) (-?\d+),",line):
                groups[parents[:-1]]["edges"].append([*map(int,m.groups()),i])
        elif len(parents)>=2 and parents[-2]=="nodesById":
            m=re.fullmatch(r"\[(\d+)\]",parents[-1])
            prop=re.fullmatch(r"(\w+) = (.+),",line)
            if m and prop:
                groups[parents[:-2]]["nodes"][int(m[1])][prop[1]]=prop[2].strip('"')
    return groups

