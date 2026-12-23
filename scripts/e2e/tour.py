# The tutorial of a new account: the start page, a campaign, the first sheet; clicking what a step points at, leaving and coming back,
# skipping it, turning it on again in the account settings; computer and phone.
import os, sys
os.environ['CHRONO_TOUR']='1'
import sitecustomize  # noqa: F401  (already loaded through PYTHONPATH; it reads CHRONO_TOUR when a context is made)
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def login(page, email, pw):
    page.goto(BASE+'/login'); page.fill('input[name=email]',email); page.fill('input[name=password]',pw); page.click('button[type=submit]'); page.wait_for_selector('.nav')
def api(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});let j=null;try{j=await r.json()}catch(e){}return {status:r.status,json:j}}""",[method,path,body])
def box(page, sel): return page.locator(sel).bounding_box()
def fits(page):
    b=box(page,'.tour'); v=page.viewport_size
    assert b['x']>=0 and b['y']>=0 and b['x']+b['width']<=v['width']+1 and b['y']+b['height']<=v['height']+1, (b, v)
    if page.locator('.tour-ring').is_visible():
        r=box(page,'.tour-ring'); assert r['height']>10 and r['y']<v['height'] and r['y']+r['height']>0, ('the frame is off the screen', r)
def walk(page, part, shot):
    """Goes to the end of a part; returns the number of steps."""
    page.wait_for_selector(f'.tour[data-tour-part={part}]'); page.wait_for_timeout(700)
    n=0
    while True:
        n+=1; page.wait_for_timeout(300); fits(page)
        page.screenshot(path=f'{SHOTS}/tour-{shot}-{part}-{n}.png')
        done=page.locator('.tour .btn.primary').inner_text()=='Gotowe'
        page.click('.tour .btn.primary')
        if done: break
        assert n<9
    expect(page.locator('.tour')).to_have_count(0); expect(page.locator('.tour-ring')).to_have_count(0)
    return n

with sync_playwright() as pw:
    b=pw.chromium.launch()
    # the session news.py saved: one more login of the administrator can pass the limit of 10 per 15 minutes when the suites run fast
    adm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL', storage_state=SHOTS+'/admin-state.json').new_page(); watch(adm); adm.goto(BASE+'/'); adm.wait_for_selector('.nav')
    for e in ('samouczek@example.test','samouczek-tel@example.test'):
        assert api(adm,'POST','/api/admin/users',{'email':e,'password':'tymczasowe-haslo-6','role':'user','locale':'pl'})['status'] in (201,409)
    pc=b.new_context(viewport={'width':1366,'height':768}, locale='pl-PL').new_page(); watch(pc); login(pc,'samouczek@example.test','tymczasowe-haslo-6')
    # what a step points at can be clicked; the place is kept when the person comes back
    pc.wait_for_selector('.tour[data-tour-part=start]'); expect(pc.locator('.tour-ring')).to_be_hidden(); pc.click('.tour .btn.primary')
    expect(pc.locator('.tour')).to_contain_text('sesje, kampanie i karty'); pc.click('button.nav-btn:has-text("Sesje")'); pc.wait_for_timeout(100); pc.screenshot(path=SHOTS+'/tour-menu-open.png')
    pc.click('.navmenu .menu a:has-text("Moje karty")'); pc.wait_for_url('**/cards'); expect(pc.locator('.tour')).to_have_count(0)
    pc.click('.nav a:has-text("Start")'); expect(pc.locator('.tour')).to_contain_text('sesje, kampanie i karty'); expect(pc.locator('.tour-head')).to_contain_text('2 z 6')
    pc.click('.tour button:has-text("Wstecz")'); assert walk(pc,'start','pc')==6
    pc.reload(); pc.wait_for_selector('.home-grid'); pc.wait_for_timeout(900); expect(pc.locator('.tour')).to_have_count(0)
    cid=api(pc,'POST','/api/campaigns',{'name':'Kampania samouczka','myRole':'gm','people':[]})['json']['campaign']['id']
    pc.goto(BASE+'/campaigns/'+cid); assert walk(pc,'campaign','pc')==2
    pc.goto(BASE+'/cards/new'); expect(pc.locator('select[name=system] option',has_text='Cthulhu')).not_to_have_count(0); coc=pc.locator('select[name=system] option').evaluate_all("x=>x.find(o=>o.textContent.includes('Cthulhu')).value")
    pc.select_option('select[name=system]',coc); pc.click('button:has-text("Utwórz pustą kartę")'); pc.wait_for_url('**/c/*'); sheet=pc.url
    assert walk(pc,'sheet','pc')==4
    assert api(pc,'GET','/api/auth/me')['json']['user']['ui']['tour']==[]
    # on again from the account settings, and skipped as a whole
    pc.goto(BASE+'/account'); expect(pc.locator('#tour')).to_contain_text('Samouczek jest wyłączony'); pc.locator('#tour').scroll_into_view_if_needed(); pc.screenshot(path=SHOTS+'/tour-settings.png')
    pc.click('button[name=tour-restart]'); pc.wait_for_selector('.tour[data-tour-part=start]'); expect(pc.locator('.tour-head')).to_contain_text('1 z 6')
    pc.click('.tour button:has-text("Pomiń samouczek")'); expect(pc.locator('.tour')).to_have_count(0)
    pc.goto(sheet); pc.wait_for_selector('.sec-nav'); pc.wait_for_timeout(900); expect(pc.locator('.tour')).to_have_count(0)
    # a phone, the dark theme, a player of the campaign
    ph=b.new_context(viewport={'width':390,'height':700}, locale='pl-PL', color_scheme='dark', has_touch=True, is_mobile=True).new_page(); watch(ph); login(ph,'samouczek-tel@example.test','tymczasowe-haslo-6')
    assert walk(ph,'start','ph')==6
    token=api(pc,'POST',f'/api/campaigns/{cid}/invite')['json']['invite']['token']
    ph.goto(BASE+'/join/'+token); ph.fill('input[name=name]','Tola'); ph.click('button:has-text("Dołącz do kampanii")'); ph.wait_for_url('**/campaigns/'+cid)
    assert walk(ph,'campaign','ph')==2
    ph.click('text=Zrób kartę postaci'); ph.select_option('select[name=system]',coc); ph.click('button:has-text("Utwórz pustą kartę")'); ph.wait_for_url('**/c/*')
    assert walk(ph,'sheet','ph')>=3
    assert ph.evaluate('()=>document.documentElement.scrollWidth<=window.innerWidth')
    print('tour ok; errors:', errs)
    if errs: sys.exit(1)
