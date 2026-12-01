"""Evaluate the native attribute graph for a level-40, unmodified player."""
import ast
import math
import operator
import re
from functools import lru_cache

from tools.equipment import native_tree as tree

# A mode sample is a regular player outside special activities. Organized PvP
# supplies the native tier cap. Unknown engine inputs must never default to zero.
CONTEXT = {
    'agent.level': 40, 'agent.coopbuff': 0, 'game.currentmodescalinglevel': 0,
    'agent.isimmersion': False, 'game.isspecop': False,
    'agent.isnpc': False, 'agent.isplayer': True, 'gear.numbercoredefensiveattributes': 0,
}
OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
       ast.Div: operator.truediv, ast.Pow: operator.pow, ast.Gt: operator.gt,
       ast.GtE: operator.ge, ast.Lt: operator.lt, ast.LtE: operator.le,
       ast.Eq: operator.eq, ast.NotEq: operator.ne}
FUNCTIONS = {'min': min, 'max': max, 'floor': math.floor, 'ceiling': math.ceil,
             'abs': abs, 'clamp': lambda v, lo, hi: min(max(v, lo), hi)}


def scenario(mode):
    if mode not in ('pve','pvp'):
        raise ValueError('Unknown skill display mode '+mode)
    pvp = mode=='pvp'
    return {**CONTEXT, 'game.ispvpoverrideactive':pvp, 'game.isorganizedpvpmode':pvp,
            'game.isnormalized':pvp, 'agent.isinpvpzone':False}


@lru_cache(maxsize=8192)
def expression(raw):
    text = raw.strip('"').strip().lower().replace('^', '**').replace('<>', '!=')
    text = re.sub(r'(?<![<>=!])=(?!=)', '==', text)
    return ast.parse(text, mode='eval').body


class Unknown(ValueError):
    """An unbound runtime input or syntax outside the supported native subset."""


def calculate(node, lookup):
    if isinstance(node, ast.Constant) and isinstance(node.value, (float, int)):
        return node.value
    if isinstance(node, ast.Name):
        return lookup(node.id)
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
        return lookup(node.value.id + '.' + node.attr)
    if isinstance(node, ast.BinOp) and type(node.op) in OPS:
        return OPS[type(node.op)](calculate(node.left, lookup), calculate(node.right, lookup))
    if isinstance(node, ast.Compare) and len(node.ops) == 1 and type(node.ops[0]) in OPS:
        return OPS[type(node.ops[0])](calculate(node.left, lookup), calculate(node.comparators[0], lookup))
    if isinstance(node, ast.UnaryOp):
        value = calculate(node.operand, lookup)
        if isinstance(node.op, ast.USub):
            return -value
        if isinstance(node.op, ast.Not):
            return not value
    if isinstance(node, ast.BoolOp):
        terms = (calculate(n, lookup) for n in node.values)
        return all(terms) if isinstance(node.op, ast.And) else any(terms)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in FUNCTIONS and not node.keywords:
        return FUNCTIONS[node.func.id](*(calculate(n, lookup) for n in node.args))
    raise Unknown('unsupported expression ' + ast.unparse(node))


class Dictionary:
    def __init__(self, source):
        self.by_uid = {}
        self.names = {}
        self.ambiguous = set()
        for path in sorted(source.raw.glob('*/game system data/juice/attribute/dictionary/*.mdict')):
            relative = path.relative_to(source.raw).as_posix()
            for node in tree.walk(source.read(relative)):
                match = re.fullmatch(r'AttributeDefinition (\S+) <\s*uid=([0-9A-F]{32})\s*>', node['header'])
                if not match:
                    continue
                name, uid = match.groups()
                if uid in self.by_uid:
                    self.ambiguous.add(uid)
                    continue
                field = lambda key, default=None: tree.prop(node, key, default)
                special = tree.child(node, 'mySpecializations')
                self.by_uid[uid] = dict(key=name, source=relative,
                    label=source.localized(node, 'myUIName', optional=True),
                    formula=field('myOriginalFormula'), unit=field('myUnit', 'Value'),
                    bonus=field('myBonusType', 'None'), decimals=int(field('myUINumDecimals','0')),
                    rounding=field('myRoundMode','None'), sign=field('myHasAddSignUI') == 'TRUE',
                    branches=[[tree.prop(s,'myCondition'), tree.prop(s,'myFormula')]
                              for s in (special or {}).get('children', [])])
                self.names.setdefault(name.lower(), []).append(uid)

    def evaluator(self, mode, effects, dependencies=None, tier_inputs=None):
        memo = {}
        active = set()
        context = scenario(mode)
        def read(expr):
            try:
                return calculate(expression(expr), lookup)
            except (SyntaxError, ZeroDivisionError, OverflowError) as error:
                raise Unknown(str(error)) from error

        def lookup(name):
            if name in context:
                return context[name]
            ids = self.names.get(name, [])
            if len(ids) != 1:
                raise Unknown('unbound input ' + name)
            return value(ids[0])

        def value(uid):
            if uid in self.ambiguous:
                raise Unknown('ambiguous attribute ' + uid)
            if dependencies is not None:
                dependencies.add(uid)
            if uid in memo:
                return memo[uid]
            if uid in active:
                raise Unknown('cyclic attribute ' + uid)
            if tier_inputs and uid in tier_inputs:
                return tier_inputs[uid]
            spec = self.by_uid[uid]
            active.add(uid)
            try:
                formula = spec['formula']
                for condition, override in spec['branches']:
                    if read(condition):
                        formula = override
                        break
                # An attribute with no formula is the additive bonus accumulator.
                base = read(formula) if formula and formula != '""' else 0
                bonuses = effects.get(uid, [])
                if len(bonuses) > 1:
                    raise Unknown('repeated tier bonus ' + uid)
                result = base + (bonuses[0] if bonuses else 0)
                if not math.isfinite(result):
                    raise Unknown('non-finite attribute ' + uid)
                memo[uid] = result
                return result
            finally:
                active.remove(uid)
        return value
