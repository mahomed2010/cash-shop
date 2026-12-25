#!/usr/bin/env python3
"""Static gate: fails the build if the bundled JavaScript references anything that
is not declared anywhere in the bundle. This is the check that would have caught
`padRet` in one second instead of four builds.

Exit code 0 = clean, 1 = problems found (build must not ship).
"""
import re
import sys

try:
    import esprima
except ImportError:
    print('gate-static: esprima is required (pip install esprima)')
    sys.exit(2)

INDEX = sys.argv[1] if len(sys.argv) > 1 else 'app/src/main/assets/index.html'

# names provided by the browser, by the native shell, or by the bundled libraries
GLOBALS = set('''undefined NaN Infinity arguments this window document console localStorage
sessionStorage navigator location history setTimeout clearTimeout setInterval clearInterval
requestAnimationFrame cancelAnimationFrame performance alert confirm prompt fetch XMLHttpRequest
Promise Date Math JSON Object Array String Number Boolean RegExp Error TypeError Map Set WeakMap Symbol
Intl parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent escape unescape Blob File
FileReader FormData URL URLSearchParams Image Event CustomEvent MutationObserver PerformanceObserver
IntersectionObserver getComputedStyle matchMedia screen devicePixelRatio Audio Option Text Node Element
HTMLElement SVGElement CSS btoa atob crypto indexedDB caches serviceWorker claude __androidBack
__mirrorNow html2canvas jspdf jsPDF MediaRecorder Uint8Array Float32Array AudioContext webkitAudioContext'''.split())


def inline_scripts(html):
    out = []
    for m in re.finditer(r'<script\b([^>]*)>(.*?)</script>', html, re.S):
        if 'src=' in m.group(1):
            continue
        out.append((m.start(), m.group(2)))
    return out


def names_in_pattern(node, out):
    if node is None:
        return
    t = getattr(node, 'type', None)
    if t == 'Identifier':
        out.add(node.name)
    elif t == 'ObjectPattern':
        for p in node.properties:
            names_in_pattern(getattr(p, 'value', None) or getattr(p, 'argument', None), out)
    elif t == 'ArrayPattern':
        for e in node.elements:
            names_in_pattern(e, out)
    elif t == 'AssignmentPattern':
        names_in_pattern(node.left, out)
    elif t == 'RestElement':
        names_in_pattern(node.argument, out)


def main():
    html = open(INDEX, encoding='utf-8').read()
    scripts = inline_scripts(html)
    if not scripts:
        print('gate-static: no inline script found in', INDEX)
        return 1

    declared = set()
    referenced = {}

    def collect(node, offset):
        if node is None:
            return
        t = getattr(node, 'type', None)
        if t in ('FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'):
            if getattr(node, 'id', None):
                declared.add(node.id.name)
            for p in getattr(node, 'params', []) or []:
                names_in_pattern(p, declared)
        if t == 'VariableDeclarator':
            names_in_pattern(node.id, declared)
        if t == 'CatchClause':
            names_in_pattern(node.param, declared)
        if t == 'ClassDeclaration' and getattr(node, 'id', None):
            declared.add(node.id.name)

        if t == 'Identifier':
            ln = node.loc.start.line if getattr(node, 'loc', None) else 0
            referenced.setdefault(node.name, []).append(ln + offset)
            return
        if t == 'MemberExpression':
            collect(node.object, offset)
            if getattr(node, 'computed', False):
                collect(node.property, offset)
            return
        if t == 'Property':
            if getattr(node, 'computed', False):
                collect(node.key, offset)
            collect(node.value, offset)
            return
        if t == 'LabeledStatement':
            collect(node.body, offset)
            return
        if t in ('BreakStatement', 'ContinueStatement'):
            return
        for key, val in node.__dict__.items():
            if key in ('type', 'loc', 'range'):
                continue
            if isinstance(val, list):
                for x in val:
                    if hasattr(x, 'type'):
                        collect(x, offset)
            elif hasattr(val, 'type'):
                collect(val, offset)

    offset = 0
    for start, body in scripts:
        try:
            tree = esprima.parseScript(body, {'loc': True})
        except Exception as e:
            print('gate-static: SYNTAX ERROR in bundled script:', e)
            return 1
        for st in tree.body:
            collect(st, offset)
        offset += body.count('\n')

    bad = {k: v for k, v in referenced.items() if k not in declared and k not in GLOBALS}
    if bad:
        print('gate-static: FAIL — referenced but never declared:')
        for k, v in sorted(bad.items()):
            print('   %s (%d refs, first at script line %d)' % (k, len(v), v[0]))
        return 1

    print('gate-static: PASS — %d identifiers, none referenced without a declaration' % len(declared))
    return 0


if __name__ == '__main__':
    sys.exit(main())
