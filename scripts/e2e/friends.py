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
    # the controls on the right of the bar: the theme, the language, the bell, the name; the bell is framed like the others
    kids=hania.evaluate("()=>[...document.querySelectorAll('.hdr-ctl > *')].map(e=>e.matches('.bell')?'bell':e.matches('.lang')?'lang':e.matches('.usermenu')?'user':e.matches('[data-theme-mode]')?'theme':'?')")
    assert kids==['theme','lang','bell','user'], kids
    assert hania.evaluate("()=>getComputedStyle(document.querySelector('.hdr-ctl a.bell')).borderTopWidth")=='1px'
    assert hania.locator('.nav a.bell').count()==0, 'the bell left the menu'
    # a new account is told what to do first: the name on top, and each item leads to its page
    expect(hania.locator('.bell-n')).to_have_text('2')
    hania.click('a.bell'); hania.wait_for_selector('.notif-list li')
    expect(hania.locator('.notif-list li')).to_have_count(2)
    expect(hania.locator('.notif-list li').nth(0)).to_contain_text('nazwy wyświetlanej'); expect(hania.locator('.notif-list li').nth(1)).to_contain_text('Znajomi')
    hania.screenshot(path=SHOTS+'/65-welcome.png')
    hania.locator('.notif-list li').nth(1).locator('a').click(); hania.wait_for_url('**/friends')
    hania.go_back(); hania.locator('.notif-list li').nth(0).locator('a').click(); hania.wait_for_url('**/account')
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
    # the friend link: Hania hides her profile and still can be added, by a link; a signed-out visitor is sent to sign in and back
    hania.click('input[name=searchable]'); expect(hania.locator('input[name=searchable]')).not_to_be_checked()
    sec=hania.locator('section[aria-labelledby=h-link]'); sec.get_by_role('button', name='Utwórz link').click()
    field=sec.locator('input[aria-label="Link do dodania Cię do znajomych"]'); expect(field).to_have_value(__import__('re').compile(r'/f/[A-Za-z0-9_-]{40,}$'))
    link=field.input_value(); old=link
    hania.screenshot(path=SHOTS+'/66-friend-link.png', full_page=True)
    v=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(v)
    v.goto(link); v.wait_for_url('**/login')
    v.fill('input[name=email]','igor@example.test'); v.fill('input[name=password]','tymczasowe-haslo-4'); v.click('button[type=submit]'); v.wait_for_selector('.nav')
    v.wait_for_url('**/f/**'); expect(v.locator('h1')).to_have_text('Zaproszenie do znajomych'); expect(v.locator('main')).to_contain_text('Hania Znajoma zaprasza Cię')
    assert 'example.test' not in v.inner_text('main')
    v.screenshot(path=SHOTS+'/67-friend-link-page.png')
    v.click('button:has-text("Dodaj do znajomych")'); expect(v.locator('.msg.ok')).to_contain_text('Hania Znajoma jest teraz na Twojej liście znajomych')
    v.click('text=Przejdź do znajomych'); v.wait_for_url('**/friends'); expect(v.locator('section[aria-labelledby=h-friends] .session-row')).to_contain_text('Hania Znajoma')
    hania.goto(BASE+'/notifications'); hania.wait_for_selector('.notif-list li'); expect(hania.locator('.notif-list li').first).to_contain_text('Igor Nowy dodaje się do Twoich znajomych przez Twój link')
    # opening it again says so; a new link makes the old one dead
    v.goto(link); v.wait_for_selector('.msg.ok'); expect(v.locator('.msg.ok')).to_have_text('Już jesteście znajomymi.')
    hania.goto(BASE+'/friends'); sec=hania.locator('section[aria-labelledby=h-link]'); sec.get_by_role('button', name='Utwórz nowy (stary przestanie działać)').click()
    expect(sec.locator('input[aria-label="Link do dodania Cię do znajomych"]')).not_to_have_value(old)
    v.goto(old); v.wait_for_selector('.msg.error'); expect(v.locator('.msg.error')).to_contain_text('Ten link nie działa')
    sec.get_by_role('button', name='Wyłącz link').click(); expect(sec.get_by_role('button', name='Utwórz link')).to_be_visible()
    # the export of one's own data: a downloaded JSON file with the name typed above and without the e-mail of the other account
    hania.goto(BASE+'/account'); hania.wait_for_selector('#export a')
    with hania.expect_download() as dl: hania.click('#export a')
    import json
    path=dl.value.path(); text=open(path).read(); data=json.loads(text)
    assert dl.value.suggested_filename.startswith('erpegownik-data-') and dl.value.suggested_filename.endswith('.json')
    assert data['format']=='erpegownik-export' and data['account']['displayName']=='Hania Znajoma' and 'igor@example.test' not in text
    hania.screenshot(path=SHOTS+'/64-account-export.png', full_page=True)
    print('friends ok; errors:', errs)
    if errs: sys.exit(1)
