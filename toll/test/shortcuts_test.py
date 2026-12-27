"""Runs the built shortcut files in a small stand-in for the Shortcuts app. It checks our logic, not Apple's behaviour."""
import datetime, json, pathlib, plistlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / 'tools')); import shortcuts as S
def run(path, files, now, given=''):
    out, done, skip = {}, [], None
    def val(p):
        if isinstance(p, str): return p
        v = p['Value'] if 'WFSerializationType' in p else p
        if 'string' in v: r = [str(val(x) if val(x) is not None else '') for x in v['attachmentsByRange'].values()]; return v['string'].replace(S.MARK, r[0])
        return {'ExtensionInput': lambda: given, 'CurrentDate': lambda: now, 'ActionOutput': lambda: out[v['OutputUUID']]}[v['Type']]()  # KeyError = used before it exists
    for a in plistlib.loads(path.read_bytes())['WFWorkflowActions']:
        k, p, r = a['WFWorkflowActionIdentifier'].removeprefix('is.workflow.actions.'), a['WFWorkflowActionParameters'], None
        if skip: skip = None if k == 'conditional' and p['GroupingIdentifier'] == skip and p['WFControlFlowMode'] == 2 else skip; continue
        num = lambda x: None if x in (None, '') or not re.search(r'\d', str(x)) else int(re.search(r'\d+', str(x))[0])
        if k == 'gettext': r = val(p['WFTextActionText'])
        elif k == 'documentpicker.save': files[p['WFFileDestinationPath']] = val(p['WFInput'])
        elif k == 'documentpicker.open': r = files.get(p['WFGetFilePath'])
        elif k == 'detect.text': r = val(p['WFInput'])
        elif k == 'detect.dictionary': x = val(p['WFInput']); r = json.loads(x) if x else None
        elif k == 'getvalueforkey': r = (val(p['WFInput']) or {}).get(p['WFDictionaryKey'])
        elif k == 'detect.number': r = num(val(p['WFInput']))
        elif k == 'format.date': assert p['WFDateFormat'] == 'yyyyMMddHHmmss'; r = now.strftime('%Y%m%d%H%M%S')
        elif k == 'math': r = val(p['WFInput']) - val(p['WFMathOperand'])
        elif k == 'timer.start': done.append(('timer', val(p['WFDuration']['Value']['Magnitude'])))
        elif k == 'openurl': done.append(('open', val(p['WFInput'])))
        elif k == 'conditional':
            if p['WFControlFlowMode'] == 0:
                x, n = val(p['WFInput']['Variable']), int(p['WFNumberValue'])
                if not (x > n if p['WFCondition'] == S.MORE else x < n): skip = p['GroupingIdentifier']
        else: raise AssertionError('unknown action ' + k)
        if 'UUID' in p: out[p['UUID']] = r
    return done
D, flows, t = ROOT / 'shortcuts', S.build(), datetime.datetime(2026, 12, 28, 9, 0); f = lambda k: D / f'{k}.shortcut'
for k, x in flows.items(): assert plistlib.loads(f(k).read_bytes()) == S.pack(x), f'{k} is out of date: run toll/tools/shortcuts.py'
assert (D / 'list.txt').read_text().count('\n') == len(flows)
gate = lambda k: [('open', S.SITE + '?app=' + k)]; msg = lambda st, m, o: json.dumps({'state': st, 'min': m, 'open': o}); files = {}; after = t + datetime.timedelta(minutes=5, seconds=1)
for k in flows:
    if k != 'unlock': assert run(f(k), {}, t) == gate(k), 'never unlocked: asks a question'
assert run(f('unlock'), files, t, msg({'instagram': '20261228090500'}, 5, 'instagram://')) == [('timer', 5), ('open', 'instagram://')]
assert run(f('instagram'), files, t) == [], 'unlocked: stays open'; assert run(f('tiktok'), files, t) == gate('tiktok'); assert run(f('instagram'), files, after) == gate('instagram'), 'time up'
assert run(f('unlock'), files, t, msg({}, 0, '')) == []; assert run(f('instagram'), files, t) == gate('instagram'), 'locked early'
print('shortcut checks passed')
