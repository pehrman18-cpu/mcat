"""Builds the shortcut files in toll/shortcuts/ from the app list in engine.js:  python3 toll/tools/shortcuts.py
They are unsigned. iPhones only accept signed files, so toll/install.sh signs them on a Mac with Apple's own `shortcuts` tool."""
import json, pathlib, plistlib, subprocess, uuid
ROOT = pathlib.Path(__file__).resolve().parents[1]
SITE, FILE, MARK = 'https://pehrman18-cpu.github.io/mcat/toll/', 'toll.txt', '\ufffc'

def uid(*parts): return str(uuid.uuid5(uuid.NAMESPACE_URL, '/'.join(map(str, parts)))).upper()  # same input, same file
class Flow:
    def __init__(s, name): s.name, s.actions = name, []
    def add(s, kind, out=None, **params):
        u = uid(s.name, len(s.actions))
        if out: params.update(UUID=u, CustomOutputName=out)
        s.actions.append({'WFWorkflowActionIdentifier': 'is.workflow.actions.' + kind, 'WFWorkflowActionParameters': params})
        return {'Type': 'ActionOutput', 'OutputUUID': u, 'OutputName': out}
    def when(s, value, condition, number, body):
        g = uid(s.name, 'if', len(s.actions))
        s.add('conditional', GroupingIdentifier=g, WFControlFlowMode=0, WFCondition=condition, WFNumberValue=number, WFInput={'Type': 'Variable', 'Variable': ref(value)})
        body(); s.add('conditional', GroupingIdentifier=g, WFControlFlowMode=2)
INPUT, NOW, LESS, MORE = {'Type': 'ExtensionInput'}, {'Type': 'CurrentDate'}, 0, 2
def ref(v): return {'Value': v, 'WFSerializationType': 'WFTextTokenAttachment'}
def text(before, v): return {'Value': {'string': before + MARK, 'attachmentsByRange': {'{%d, 1}' % len(before): v}}, 'WFSerializationType': 'WFTextTokenString'}

def unlock():
    f = Flow('Toll Unlock')
    msg = f.add('gettext', 'Message', WFTextActionText=text('', INPUT))
    f.add('documentpicker.save', WFInput=ref(msg), WFAskWhereToSave=False, WFFileDestinationPath=FILE, WFSaveFileOverwrite=True)
    d = f.add('detect.dictionary', 'Details', WFInput=ref(msg))
    m = f.add('getvalueforkey', 'Minutes', WFInput=ref(d), WFDictionaryKey='min')
    n = f.add('detect.number', 'Minutes number', WFInput=ref(m))
    def body():
        f.add('timer.start', WFDuration={'Value': {'Unit': 'min', 'Magnitude': n}, 'WFSerializationType': 'WFQuantityFieldValue'})
        o = f.add('getvalueforkey', 'App link', WFInput=ref(d), WFDictionaryKey='open')
        f.add('openurl', WFInput=ref(o))
    f.when(n, MORE, '0', body); return f

def check(key, name):
    f = Flow('Toll ' + name)
    saved = f.add('documentpicker.open', 'Saved', WFGetFilePath=FILE, WFFileErrorIfNotFound=False, WFShowFilePicker=False)
    t = f.add('detect.text', 'Saved text', WFInput=ref(saved)); d = f.add('detect.dictionary', 'Details', WFInput=ref(t))
    s = f.add('getvalueforkey', 'Open apps', WFInput=ref(d), WFDictionaryKey='state'); v = f.add('getvalueforkey', 'Closes at', WFInput=ref(s), WFDictionaryKey=key)
    z = f.add('gettext', 'Closing text', WFTextActionText=text('0', v))  # never unlocked = 0, which is always in the past
    end = f.add('detect.number', 'Closing number', WFInput=ref(z))
    dt = f.add('format.date', 'Now text', WFDate=text('', NOW), WFDateFormatStyle='Custom', WFDateFormat='yyyyMMddHHmmss')
    now = f.add('detect.number', 'Now number', WFInput=ref(dt))
    left = f.add('math', 'Time left', WFInput=ref(end), WFMathOperation='-', WFMathOperand=ref(now))
    f.when(left, LESS, '0', lambda: f.add('openurl', WFInput=SITE + '?app=' + key)); return f

def pack(f):
    return {'WFWorkflowActions': f.actions, 'WFWorkflowClientVersion': '2605.0.5', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': 463140863, 'WFWorkflowIconGlyphNumber': 59511}, 'WFWorkflowImportQuestions': [], 'WFWorkflowTypes': [],
        'WFWorkflowInputContentItemClasses': ['WFStringContentItem'], 'WFWorkflowOutputContentItemClasses': [], 'WFWorkflowHasOutputFallback': False}
def build():
    apps = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', "import {DEFAULTS} from './engine.js';console.log(JSON.stringify(DEFAULTS.apps))"], cwd=ROOT))
    return {'unlock': unlock(), **{k: check(k, a['name']) for k, a in apps.items()}}
if __name__ == '__main__':
    out, flows = ROOT / 'shortcuts', build()
    for k, f in flows.items(): (out / f'{k}.shortcut').write_bytes(plistlib.dumps(pack(f), fmt=plistlib.FMT_BINARY, sort_keys=False))
    (out / 'list.txt').write_text(''.join(f'{k}|{f.name}\n' for k, f in flows.items())); print(len(flows), 'shortcuts written')
