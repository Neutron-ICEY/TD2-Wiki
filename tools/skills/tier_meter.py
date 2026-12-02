"""Read the inventory Skill Tier meter from the retained UI, including its layout pins."""
import re

SIDE = 'hunter/ui/retained graphs/mainmenu_inventorysidepanel.mretuigraph.decompiled'
DETAIL = 'hunter/nodes/compounds/itemdetail_skilltier_bar.mcompoundnode.decompiled'


def meter_settings(native):
    graph = native.file(SIDE).read_text('utf8')
    nodes, wire, stack = {}, {}, []
    for line in graph.splitlines():
        text = line.lstrip('\t')
        depth = len(line)-len(text)
        while stack and stack[-1][0]>=depth:
            stack.pop()
        node = re.fullmatch(r'\[(\d+)\] = \{',text)
        if node:
            key = int(node[1])
            nodes[key] = {}
            stack.append((depth,key))
            continue
        edge = re.fullmatch(r'(\d+) (-?\d+) (\d+) (-?\d+),',text)
        if edge:
            source,_,target,pin = map(int,edge.groups())
            wire[target,pin] = source
            continue
        if stack:
            level,key = stack[-1]
            field = re.fullmatch(r'(type|label|value|mySpriteId|mySpritesheet) = (.*),',text)
            if field and (depth==level+1 or field[1].startswith('mySprite')):
                nodes[key][field[1]] = field[2].strip('"')

    def input_node(node,pin):
        return wire[node,pin]
    def number(node,pin):
        src = nodes[input_node(node,pin)]
        if src['type']!='native:Constant':
            raise ValueError('Unrecognized skill meter layout input')
        return int(src['value'])
    def kind(node,pin):
        return nodes[wire[node,pin]]['type'] if (node,pin) in wire else None

    # Follow the only space in this menu populated by a loop drawing skill-unlock rectangles.
    candidates = []
    for node, fields in nodes.items():
        if fields.get('type')!='UI:Space' or kind(node,21)!='native:ForLoopExecutionNode':
            continue
        loop = input_node(node,21)
        if kind(loop,2)=='UI:GraphicsRect' and kind(input_node(loop,1),1)=='RClient_GetSkillTierUnlockCountNode':
            candidates.append((node,loop))
    if len(candidates)!=1:
        raise ValueError('Inventory skill meter could not be uniquely identified')
    space,loop = candidates[0]
    box, = [n for n,fields in nodes.items() if fields.get('type')=='UI:Stack' and wire.get((n,203))==space
            and kind(n,202)=='UI:Image']
    icon = input_node(box,202)
    sprite = nodes[input_node(icon,205)]
    rect = input_node(loop,2)
    size = input_node(rect,5)
    width = input_node(size,1)
    if (nodes[width].get('label')!='Arithmetic/Divide' or number(input_node(width,1),1)!=1 or
            kind(input_node(width,2),1)!='native:ForLoopRange' or number(input_node(size,2),1)!=1):
        raise ValueError('Native tier rectangles no longer fill equal fractions of the bar')
    palette = input_node(input_node(rect,1),1)
    def colour(pin):
        values = nodes[input_node(input_node(palette,pin),1)]['value'].split()
        rgba = list(map(float,values))
        if len(rgba)!=4 or not all(0<=n<=1 for n in rgba):
            raise ValueError('Unrecognized skill meter colour')
        return rgba
    return dict(source=SIDE,detail_source=DETAIL,width=number(space,201),height=number(space,202),
                excluded_unlocks=number(input_node(loop,1),2), equipped=colour(101),empty=colour(105),
                icon=dict(id=int(sprite['mySpriteId']),sheet=sprite['mySpritesheet'],
                          width=number(icon,201),height=number(icon,202),gap=number(box,2200)))
