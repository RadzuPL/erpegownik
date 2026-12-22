# The first minutes of a new player: an invitation opened with no account, the way back to it after the activation e-mail (opened in
# another tab), the name, the first sheet that goes into the campaign by itself, and a roll whose result is seen on a phone and on a
# computer too narrow for the rolls column.
from playwright.sync_api import sync_playwright, expect
import os, sys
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

with sync_playwright() as pw:
    b=pw.chromium.launch()
    adm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL', storage_state='/tmp/chronomancer-shots/admin-state.json').new_page(); watch(adm); adm.goto(BASE+'/'); adm.wait_for_selector('.nav')   # the session news.py saved: see tour.py
    for e in ('mg-start@example.test','nowa@example.test'):
        assert api(adm,'POST','/api/admin/users',{'email':e,'password':'tymczasowe-haslo-5','role':'user','locale':'pl'})['status'] in (201,409)
    gm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(gm); login(gm,'mg-start@example.test','tymczasowe-haslo-5')
    assert api(gm,'PATCH','/api/auth/me',{'displayName':'Mistrz Startu'})['status']==200
    # a new account has no systems of its own: the games that have sheets are suggested
    gm.goto(BASE+'/campaigns/new'); gm.click('text=Dodaj system'); assert gm.locator('#known-systems option').count()>5
    sysid=api(gm,'POST','/api/systems',{'name':'Vaesen'})['json']['system']['id']
    cid=api(gm,'POST','/api/campaigns',{'name':'Pierwsza kampania','systemId':sysid,'myRole':'gm','people':[{'name':'Nowa Ania','role':'player'}]})['json']['campaign']['id']
    join='/join/'+api(gm,'POST',f'/api/campaigns/{cid}/invite')['json']['invite']['token']

    ctx=b.new_context(viewport={'width':390,'height':700}, locale='pl-PL', has_touch=True, is_mobile=True); ph=ctx.new_page(); watch(ph)
    ph.goto(BASE+join); expect(ph.locator('main')).to_contain_text('Mistrz Startu zaprasza Cię do kampanii Pierwsza kampania'); assert ph.url.endswith(join)
    expect(ph.locator('main')).not_to_contain_text('Nowa Ania')
    ph.screenshot(path=SHOTS+'/75-join-visitor-phone.png')
    sent=[]
    ph.on('request', lambda r: sent.append(r.post_data_json) if r.url.endswith('/api/auth/register') else None)
    ph.click('button:has-text("Zarejestruj się")'); ph.wait_for_url('**/register')
    ph.fill('input[name=email]','ktos-nowy@example.test')
    for i in (0,1): ph.locator('input[type=password]').nth(i).fill('tymczasowe-haslo-5')
    ph.click('button[type=submit]'); ph.wait_for_selector('.msg.ok'); assert sent[0]['next']==join, sent
    # the e-mail opens another tab, which remembers nothing by itself (no mail here: the answer of the server is played by the test)
    mail=ctx.new_page(); watch(mail); mail.route('**/api/auth/activate', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true}'))
    mail.goto(BASE+'/activate?token=x&next='+join.replace('/','%2F')); mail.wait_for_selector('.msg.ok'); mail.click('text=Przejdź do logowania')
    mail.fill('input[name=email]','nowa@example.test'); mail.fill('input[name=password]','tymczasowe-haslo-5'); mail.click('button[type=submit]')
    mail.wait_for_url('**'+join); ph=mail
    ph.check('label:has-text("Nowa Ania") input'); ph.click('button:has-text("Dołącz do kampanii")'); ph.wait_for_url('**/campaigns/'+cid)
    assert api(ph,'GET','/api/auth/me')['json']['user']['displayName']=='Nowa Ania'
    expect(ph.locator('section[aria-labelledby=h-my-character]')).to_contain_text('Zacznij od karty postaci'); assert ph.locator('.msg.warn').count()==0
    ph.screenshot(path=SHOTS+'/76-campaign-first-phone.png', full_page=True)
    # the game of the campaign is picked already, and the sheet lands in it
    ph.click('text=Zrób kartę postaci'); expect(ph.locator('main')).to_contain_text('Karta trafi do kampanii Pierwsza kampania'); expect(ph.locator('select[name=system] option:checked')).to_contain_text('Vaesen')
    coc=ph.locator('select[name=system] option').evaluate_all("x=>x.find(o=>o.textContent.includes('Cthulhu')).value")
    ph.select_option('select[name=system]',coc); ph.click('button:has-text("Utwórz pustą kartę")'); ph.wait_for_url('**/c/*'); sheet=ph.url.split('#')[0]
    ph.goto(BASE+'/campaigns/'+cid); expect(ph.locator('section[aria-labelledby=h-my-character] a')).to_have_text('Otwórz kartę')

    # a roll on a phone: the panel is far below, the note says the result; a tap on it leads to the panel and the note goes
    toast='.roll-toast'
    def roll(p, n):
        p.goto(sheet+'#skills'); p.reload(); die=p.locator('main .rollbtn:visible').nth(n); die.scroll_into_view_if_needed(); p.wait_for_timeout(300)
        assert p.locator(toast).count()==0, 'nothing is announced before a roll'
        die.click()
    roll(ph,4); ph.wait_for_selector(toast); ph.wait_for_timeout(200); ph.screenshot(path=SHOTS+'/77-roll-toast-phone.png')
    said=ph.locator(toast+' b').inner_text(); ph.click('.roll-toast-main'); expect(ph.locator(toast)).to_have_count(0)
    expect(ph.locator('.rolllog > li').first).to_be_in_viewport(); expect(ph.locator('.rolllog > li').first).to_contain_text(said)
    pc=b.new_context(viewport={'width':1366,'height':768}, locale='pl-PL', color_scheme='dark').new_page(); watch(pc); login(pc,'nowa@example.test','tymczasowe-haslo-5')
    roll(pc,4); pc.wait_for_selector(toast); pc.wait_for_timeout(200); pc.screenshot(path=SHOTS+'/78-roll-toast-1366.png')
    pc.click('.roll-toast-x'); expect(pc.locator(toast)).to_have_count(0)
    # three columns: the panel is in view, no note
    pc.set_viewport_size({'width':1600,'height':900}); roll(pc,4); expect(pc.locator('.rolllog > li').first).to_be_in_viewport(); pc.wait_for_timeout(500); assert pc.locator(toast).count()==0
    # the log of the campaign names the player
    gm.goto(BASE+'/campaigns/'+cid+'?tab=rolls'); expect(gm.locator('[data-roll-player]').first).to_have_attribute('data-roll-player','Nowa Ania')
    print('newcomer ok; errors:', errs)
    if errs: sys.exit(1)
