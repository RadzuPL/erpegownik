# "AI agents" on the account: make a token (shown once), connect an agent to POST /mcp with it, let it add past sessions, see them in the
# diary, take the whole import back, revoke the token. The agent is a plain HTTP client: no cookie, only the token.
from playwright.sync_api import sync_playwright, expect
import json, os, urllib.request, urllib.error
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099')
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)

def mcp(token, method, params=None, rid=1):
    req=urllib.request.Request(BASE+'/mcp', data=json.dumps({'jsonrpc':'2.0','id':rid,'method':method,'params':params or {}}).encode(), method='POST',
        headers={'content-type':'application/json','authorization':'Bearer '+token})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'null')
def tool(token, name, args):
    st, body = mcp(token, 'tools/call', {'name':name,'arguments':args}); assert st==200, (st, body)
    return json.loads(body['result']['content'][0]['text'])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    ctx=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL', storage_state=SHOTS+'/admin-state.json'); page=ctx.new_page(); watch(page)
    page.goto(BASE+'/agents'); page.wait_for_selector('h1:has-text("Agenci AI")')
    expect(page.locator('nav.subnav a.on')).to_have_text('Agenci AI')
    expect(page.locator('.copy-field input').first).to_have_value(BASE+'/mcp')
    expect(page.locator('text=Nie masz jeszcze żadnego tokenu.')).to_be_visible()
    expect(page.locator('button:has-text("Utwórz token")')).to_be_disabled()
    page.fill('input[name=tokenName]','Agent z e2e'); page.click('button:has-text("Utwórz token")')
    page.wait_for_selector('[role=status] .copy-field input')
    token=page.locator('[role=status] .copy-field input').input_value()
    assert token.startswith('erp_') and len(token)==47, token
    expect(page.locator('.member-list li', has_text='Agent z e2e')).to_have_count(1)
    expect(page.locator('pre')).to_contain_text(token)       # the block for a local agent has the token in it, once
    page.screenshot(path=SHOTS+'/80-agents.png', full_page=True)
    page.reload(); page.wait_for_selector('h1:has-text("Agenci AI")')
    assert token not in page.content(), 'the token is shown once'
    expect(page.locator('.member-list li', has_text='ostatnio użyty')).to_have_count(0)

    # the agent: it only has the token
    st, init = mcp(token,'initialize',{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'e2e','version':'0'}}); assert st==200 and init['result']['serverInfo']['name']=='erpegownik'
    assert mcp('erp_'+'z'*43,'ping')[0]==401
    camp=tool(token,'create_campaign',{'name':'Kampania z e2e','system':'Testowy system'})
    assert camp['created'] is True
    rows=[{'date':'2022-05-07','title':'Pierwsza','notes':'Linia 1\nLinia 2 <b>nie HTML</b>','players':['Ala']},{'date':'2022-05-21','title':'Druga'}]
    plan=tool(token,'import_sessions',{'campaign':'Kampania z e2e','sessions':rows}); assert plan['dryRun'] and plan['wouldCreate']==2
    done=tool(token,'import_sessions',{'campaign':'Kampania z e2e','sessions':rows,'dry_run':False}); assert done['saved']==2
    assert tool(token,'import_sessions',{'campaign':'Kampania z e2e','sessions':rows,'dry_run':False})['saved']==0

    # the person sees the sessions in the diary
    page.goto(BASE+'/sessions'); page.wait_for_selector('select[name=f-year] option[value="2022"]', state='attached'); page.select_option('select[name=f-year]','2022'); page.wait_for_selector('text=Pierwsza')
    expect(page.locator('text=Druga').first).to_be_visible()
    page.screenshot(path=SHOTS+'/81-agents-imported.png', full_page=True)
    # what the agent did is listed, and the import can be taken back
    page.goto(BASE+'/agents'); page.wait_for_selector('h1:has-text("Agenci AI")')
    expect(page.locator('.member-list li', has_text='2 sessions saved')).to_have_count(1)
    expect(page.locator('.member-list li', has_text='ostatnio użyty')).to_have_count(1)
    page.screenshot(path=SHOTS+'/82-agents-log.png', full_page=True)
    page.locator('li', has_text='2 sesji ·').locator('button:has-text("Cofnij import")').click()
    page.locator('li', has_text='2 sesji ·').locator('button:has-text("Na pewno?")').click()
    expect(page.locator('.msg[role=status]')).to_contain_text('usunięto sesji: 2')
    page.goto(BASE+'/sessions'); page.wait_for_selector('h1')
    expect(page.locator('text=Pierwsza')).to_have_count(0)

    # revoke: the agent is out at once
    page.goto(BASE+'/agents'); page.wait_for_selector('h1:has-text("Agenci AI")')
    page.locator('li', has_text='Agent z e2e').locator('button:has-text("Odwołaj")').click()
    page.locator('li', has_text='Agent z e2e').locator('button:has-text("Na pewno?")').click()
    expect(page.locator('text=Nie masz jeszcze żadnego tokenu.')).to_be_visible()
    assert mcp(token,'ping')[0]==401
    # English too
    page.evaluate("localStorage.setItem('erpegownik.lang','en')"); page.reload(); page.wait_for_selector('h1')
    # phone width: nothing runs off the screen
    m=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL', storage_state=SHOTS+'/admin-state.json').new_page(); watch(m)
    m.goto(BASE+'/agents'); m.wait_for_selector('h1:has-text("Agenci AI")')
    assert m.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"), 'sideways scroll on a phone'
    m.screenshot(path=SHOTS+'/83-agents-phone.png', full_page=True)
    b.close()
assert not errs, errs
print('agents ok')
