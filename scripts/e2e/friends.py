# Friends: the switch that makes a profile findable (off by default, needs a name), the search, a request, accepting it, the bell, removing.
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

with sync_playwright() as pw:
    b=pw.chromium.launch()
    adm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(adm)
    login(adm, EMAIL, PW)
    for e in ('hania@example.test','igor@example.test'):
        r=adm.evaluate("""async(e)=>{const r=await fetch('/api/admin/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:'tymczasowe-haslo-4',role:'user',locale:'pl'})});return r.status}""", e)
        assert r in (201,409), r

    hania=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(hania)
    login(hania,'hania@example.test','tymczasowe-haslo-4')
    # no name yet: the switch is off and disabled, and says why
    hania.goto(BASE+'/friends'); hania.wait_for_selector('input[name=searchable]')
    assert not hania.is_checked('input[name=searchable]') and hania.is_disabled('input[name=searchable]')
    expect(hania.locator('section[aria-labelledby=h-visible]')).to_contain_text('nazwę wyświetlaną')
    hania.screenshot(path=SHOTS+'/60-friends-noname.png', full_page=True)
    # the name comes from the account page; then the switch works and stays after a reload
    hania.click('text=Ustaw nazwę'); hania.wait_for_url('**/account')
    hania.fill('input[name=displayName]','Hania Znajoma'); hania.click('form:has(input[name=displayName]) button[type=submit]'); hania.wait_for_selector('text=Zapisano')
    hania.click('nav.subnav a:has-text("Znajomi")'); hania.wait_for_url('**/friends')
    hania.check('input[name=searchable]'); expect(hania.locator('input[name=searchable]')).to_be_checked()
    hania.reload(); hania.wait_for_selector('input[name=searchable]'); assert hania.is_checked('input[name=searchable]')

    igor=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(igor)
    login(igor,'igor@example.test','tymczasowe-haslo-4')
    assert igor.evaluate("async()=>(await fetch('/api/auth/me',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({displayName:'Igor Nowy'})})).status")==200
    igor.goto(BASE+'/friends'); igor.wait_for_selector('input[name=search]')
    assert igor.is_disabled('button:has-text("Szukaj")')           # fewer than three characters
    igor.fill('input[name=search]','zna'); igor.click('button:has-text("Szukaj")')
    row=igor.locator('section[aria-labelledby=h-find] .session-row'); expect(row).to_have_count(1); expect(row).to_contain_text('Hania Znajoma')
    assert 'example.test' not in igor.inner_text('section[aria-labelledby=h-find]')      # never the e-mail address
    igor.evaluate('window.scrollTo(0,0)'); igor.screenshot(path=SHOTS+'/61-friends-search-phone.png', full_page=True)
    igor.click('button:has-text("Dodaj do znajomych")'); expect(row).to_contain_text('Prośba wysłana')
    expect(igor.locator('section[aria-labelledby=h-outgoing]')).to_contain_text('Hania Znajoma')

    # Hania sees the bell and the request, and agrees
    hania.goto(BASE+'/'); hania.wait_for_selector('.nav')
    hania.goto(BASE+'/notifications'); hania.wait_for_selector('.notif-list li'); expect(hania.locator('.notif-list li').first).to_contain_text('prosi Cię o znajomość')
    hania.click('.notif-list li a'); hania.wait_for_url('**/friends')
    expect(hania.locator('section[aria-labelledby=h-incoming]')).to_contain_text('Igor Nowy')
    hania.wait_for_selector('section[aria-labelledby=h-incoming]')
    hania.screenshot(path=SHOTS+'/62-friends-request.png', full_page=True)
    hania.click('button:has-text("Przyjmij")'); expect(hania.locator('section[aria-labelledby=h-friends] .session-row')).to_have_count(1)
    assert hania.locator('section[aria-labelledby=h-incoming]').count()==0
    # Igor is told, and the friendship is there
    igor.goto(BASE+'/notifications'); igor.wait_for_selector('.notif-list li'); expect(igor.locator('.notif-list li').first).to_contain_text('przyjmuje Twoją prośbę')
    igor.goto(BASE+'/friends'); expect(igor.locator('section[aria-labelledby=h-friends] .session-row')).to_contain_text('Hania Znajoma')
    hania.screenshot(path=SHOTS+'/63-friends-list.png', full_page=True)
    # removing is asked twice, then it is gone for both
    fr=igor.locator('section[aria-labelledby=h-friends]')
    fr.get_by_role('button', name='Usuń').click(); fr.get_by_role('button', name='Na pewno?').click()
    expect(fr.locator('.session-row')).to_have_count(0)
    hania.reload(); hania.wait_for_selector('section[aria-labelledby=h-friends]'); expect(hania.locator('section[aria-labelledby=h-friends] .session-row')).to_have_count(0)
    # the export of one's own data: a downloaded JSON file with the name typed above and without the e-mail of the other account
    hania.goto(BASE+'/account'); hania.wait_for_selector('#export a')
    with hania.expect_download() as dl: hania.click('#export a')
    import json
    path=dl.value.path(); text=open(path).read(); data=json.loads(text)
    assert dl.value.suggested_filename.startswith('chronomancer-data-') and dl.value.suggested_filename.endswith('.json')
    assert data['format']=='chronomancer-export' and data['account']['displayName']=='Hania Znajoma' and 'igor@example.test' not in text
    hania.screenshot(path=SHOTS+'/64-account-export.png', full_page=True)
    print('friends ok; errors:', errs)
    if errs: sys.exit(1)
