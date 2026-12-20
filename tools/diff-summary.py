#!/usr/bin/env python3
"""Change guard: turns the diff for one change into a plain summary, names the
function or screen each changed line belongs to, and flags shared code with the
screens that depend on it.

usage: python3 tools/diff-summary.py [--base REF] [--file PATH]

Exit code 1 if the change touches shared code (so it is noticed before a build),
0 otherwise.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_FILE = 'app/src/main/assets/index.html'

# code used by more than one screen: touching it needs an explicit decision
SHARED = {
    'pad': {
        'functions': ['openPad', 'padSave', 'padKey', 'padView', 'entry', 'padCats', 'calc'],
        'used_by': ['العملاء', 'العميل', 'الخطوط', 'الخط', 'الأرباح', 'العمليات'],
        'why': 'the numeric pad and its save path are opened from every entry point',
    },
    'store': {
        'functions': ['loadState', 'save', 'flushSave', 'saveState', 'applyTheme'],
        'used_by': ['every screen'],
        'why': 'one wrong write loses his books',
    },
    'router': {
        'functions': ['render', 'nav', 'custView', 'pView', 'txView', 'dayInner', 'dayView'],
        'used_by': ['every screen'],
        'why': 'renders and routes every screen',
    },
    'ledger': {
        'functions': ['cb', 'rb', 'balIndex', 'monthInc', 'limOf', 'rcls', 'f', 'catOf', 'catList'],
        'used_by': ['العملاء', 'العميل', 'الخطوط', 'الأرباح', 'التقارير', 'كشف الحساب'],
        'why': 'the accounting maths',
    },
    'styles': {
        'functions': ['<style>'],
        'used_by': ['every screen'],
        'why': 'shared look',
    },
}

FUNC_RE = re.compile(r'function\s+([A-Za-z_$][\w$]*)\s*\(')
ASSIGN_FUNC_RE = re.compile(r'([A-Za-z_$][\w$]*)\s*=\s*function\s*\(')


def _match_brace(text, open_ix):
    depth = 0
    i = open_ix
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in '\'"`':
            q = ch
            i += 1
            while i < n:
                if text[i] == '\\':
                    i += 2
                    continue
                if text[i] == q:
                    break
                i += 1
            i += 1
            continue
        if ch == '/' and i + 1 < n and text[i + 1] == '/':
            while i < n and text[i] != '\n':
                i += 1
            continue
        if ch == '/' and i + 1 < n and text[i + 1] == '*':
            j = text.find('*/', i + 2)
            i = (j + 2) if j > 0 else n
            continue
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return n


_RANGES = None

def _function_ranges(text):
    global _RANGES
    if _RANGES is not None and _RANGES[0] is text:
        return _RANGES[1]
    out = []
    for m in list(FUNC_RE.finditer(text)) + list(ASSIGN_FUNC_RE.finditer(text)):
        name = m.group(1)
        brace = text.find('{', m.end())
        if brace < 0:
            continue
        end = _match_brace(text, brace)
        out.append((name, m.start(), end))
    _RANGES = (text, out)
    return out


def enclosing(text, pos):
    best = None
    best_len = None
    for name, start, end in _function_ranges(text):
        if start <= pos <= end:
            span = end - start
            if best_len is None or span < best_len:
                best, best_len = name, span
    style = text.rfind('<style') > text.rfind('</style>')
    return best, style


def main():
    base = 'snapshot-pre-v55'
    path = DEFAULT_FILE
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == '--base':
            base = args[i + 1]; i += 2
        elif args[i] == '--file':
            path = args[i + 1]; i += 2
        else:
            i += 1

    diff = subprocess.run(['git', '-C', ROOT, 'diff', '-U0', base, '--', path],
                          capture_output=True, text=True).stdout
    if not diff.strip():
        print('diff-summary: no changes against %s' % base)
        return 0

    new_text = open(os.path.join(ROOT, path), encoding='utf-8').read()
    lines = new_text.split('\n')

    hunk_re = re.compile(r'^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@')
    changes = []
    cur = None
    for line in diff.split('\n'):
        m = hunk_re.match(line)
        if m:
            cur = {'new_start': int(m.group(3)), 'new_count': int(m.group(4) or 1), 'removed': 0, 'added': 0}
            changes.append(cur)
            continue
        if cur is None:
            continue
        if line.startswith('-') and not line.startswith('---'):
            cur['removed'] += 1
        elif line.startswith('+') and not line.startswith('+++'):
            cur['added'] += 1

    by_func = {}
    for c in changes:
        if c['added'] == 0 and c['removed'] == 0:
            continue
        pos = sum(len(l) + 1 for l in lines[:max(0, c['new_start'] - 1)])
        fn, style = enclosing(new_text, pos)
        label = '<style>' if style else (fn or '(top level)')
        rec = by_func.setdefault(label, {'added': 0, 'removed': 0, 'lines': []})
        rec['added'] += c['added']
        rec['removed'] += c['removed']
        rec['lines'].append(c['new_start'])

    touched_files = [f for f in subprocess.run(['git', '-C', ROOT, 'diff', '--name-only', base],
                                   capture_output=True, text=True).stdout.split()
                     if f.startswith('app/src') or f.startswith('tools') or f.endswith('.kts')]
    print('files touched:')
    for f in touched_files:
        print('   ' + f)

    print('\nchanged code, by function or screen:')
    shared_hits = []
    for label, rec in sorted(by_func.items(), key=lambda kv: -kv[1]['added']):
        mark = ''
        for name, info in SHARED.items():
            if label in info['functions']:
                mark = '   <<< كود مشترك (%s) — %s; used by: %s' % (name, info['why'], ', '.join(info['used_by']))
                shared_hits.append((label, name, info))
        print('   %-22s +%d/-%d lines  %s%s' % (label, rec['added'], rec['removed'], label and '', mark))

    if shared_hits:
        print('\nSHARED CODE TOUCHED — tell the requester before building:')
        for label, name, info in shared_hits:
            print('   %s (%s) — %s' % (label, name, ', '.join(info['used_by'])))
        return 1
    print('\nno shared code touched')
    return 0


if __name__ == '__main__':
    sys.exit(main())
