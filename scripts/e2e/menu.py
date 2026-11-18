# The main menu: groups that open (Sessions, Planner), the account menu under the name (account settings, administrator settings for
# administrators only, log out), the tabs of both settings areas, and the dropdown closing on Escape and on a click elsewhere.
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
    ctx=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL'); page=ctx.new_page(); watch(page)
    login(page, EMAIL, PW)

    # the top level: Start, two groups, Statistics and the bell; no administrator links in it any more
    nav=page.locator('.nav')
    assert nav.locator('> a:has-text("Start")').count()==1 and nav.locator('> a:has-text("Statystyki")').count()==1
    assert nav.locator('button.nav-btn').count()==2
    for gone in ('Użytkownicy','Ustawienia','Kampanie','Kalendarz','Terminy'):
        assert nav.locator(f'a:text-is("{gone}")').count()==0, gone

    # Sessions: three links; the group is lit while the page belongs to it
    page.click('button.nav-btn:has-text("Sesje")')
    items=page.locator('.navmenu .menu a[role=menuitem]'); expect(items).to_have_text(['Moje sesje','Moje kampanie','Moje karty','Zapisy'])
    page.screenshot(path=SHOTS+'/50-menu-sessions.png')
    page.keyboard.press('Escape'); expect(page.locator('.navmenu .menu')).to_have_count(0)
    page.click('button.nav-btn:has-text("Sesje")'); page.click('.navmenu .menu a:has-text("Zapisy")')
    page.wait_for_url('**/open'); expect(page.locator('.navmenu .menu')).to_have_count(0)
    assert 'on' in page.get_attribute('button.nav-btn:has-text("Sesje")','class').split()
    page.click('button.nav-btn:has-text("Sesje")'); page.click('.navmenu .menu a:has-text("Moje karty")'); page.wait_for_url('**/cards')
    assert 'on' in page.get_attribute('button.nav-btn:has-text("Sesje")','class').split()
    page.click('button.nav-btn:has-text("Sesje")'); page.click('.navmenu .menu a:has-text("Moje kampanie")'); page.wait_for_url('**/campaigns')
    page.click('button.nav-btn:has-text("Sesje")'); page.click('.navmenu .menu a:has-text("Moje sesje")'); page.wait_for_url('**/sessions')

    # Planner: date polls and the calendar; a click elsewhere closes it
    page.click('button.nav-btn:has-text("Terminarz")')
    expect(page.locator('.navmenu .menu a[role=menuitem]')).to_have_text(['Ustalanie terminów','Kalendarz'])
    page.mouse.click(700,500); expect(page.locator('.navmenu .menu')).to_have_count(0)
    page.click('button.nav-btn:has-text("Terminarz")'); page.click('.navmenu .menu a:has-text("Kalendarz")'); page.wait_for_url('**/calendar')
    assert 'on' in page.get_attribute('button.nav-btn:has-text("Terminarz")','class').split()
    assert 'on' not in page.get_attribute('button.nav-btn:has-text("Sesje")','class').split()
    page.click('button.nav-btn:has-text("Terminarz")'); page.click('.navmenu .menu a:has-text("Ustalanie terminów")'); page.wait_for_url('**/polls')

    # under the name: account settings, administrator settings, log out (nothing else)
    page.click('.usermenu button.hdr-user')
    expect(page.locator('.usermenu .menu [role=menuitem]')).to_have_text(['Ustawienia konta','Ustawienia administratora','Wyloguj'])
    page.screenshot(path=SHOTS+'/51-menu-user.png')
    page.click('.usermenu .menu a:has-text("Ustawienia konta")'); page.wait_for_url('**/account')
    tabs=page.locator('nav.subnav a'); expect(tabs).to_have_text(['Konto','Znajomi','Moje systemy','Agenci AI'])
    page.screenshot(path=SHOTS+'/52-account-settings.png')
    page.click('nav.subnav a:has-text("Moje systemy")'); page.wait_for_url('**/systems'); expect(page.locator('nav.subnav')).to_contain_text('Ustawienia konta')
    page.fill('input[name=new-system]','Przykładowy system'); page.screenshot(path=SHOTS+'/56-systems-add-row.png')
    # the add row is a block of its own: room between it and the list that follows
    gap=page.evaluate("()=>{const f=document.querySelector('form.add-row').getBoundingClientRect(),l=document.querySelector('ul.session-list');return l?l.getBoundingClientRect().top-f.bottom:99}")
    assert gap>=8, gap
    page.click('.usermenu button.hdr-user'); page.click('.usermenu .menu a:has-text("Ustawienia administratora")'); page.wait_for_url('**/admin/users')
    expect(page.locator('nav.subnav a')).to_have_text(['Użytkownicy','Wszystkie karty','Nowości','Ustawienia'])
    page.screenshot(path=SHOTS+'/53-admin-settings.png')
    page.click('nav.subnav a:has-text("Ustawienia")'); page.wait_for_url('**/admin/settings')
    page.goto(BASE+'/admin'); page.wait_for_selector('nav.subnav'); expect(page.locator('nav.subnav')).to_contain_text('Ustawienia administratora')

    # an ordinary account has no administrator entry, and the page itself is not there for them
    r=page.evaluate("""async()=>{const r=await fetch('/api/admin/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'zwykly@example.test',password:'tymczasowe-haslo-4',role:'user',locale:'pl'})});return r.status}""")
    assert r in (201,409), r
    u=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(u)
    login(u,'zwykly@example.test','tymczasowe-haslo-4')
    u.click('.usermenu button.hdr-user')
    expect(u.locator('.usermenu .menu [role=menuitem]')).to_have_text(['Ustawienia konta','Wyloguj'])
    u.goto(BASE+'/admin/users'); u.wait_for_selector('text=Nie ma takiej strony')

    # light theme, and a phone: the groups still open and fit
    page.evaluate("localStorage.setItem('erpegownik.theme','light')"); page.goto(BASE+'/'); page.wait_for_selector('.nav')
    page.click('button.nav-btn:has-text("Terminarz")'); page.screenshot(path=SHOTS+'/54-menu-planner-light.png')
    page.evaluate("localStorage.removeItem('erpegownik.theme')")
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(ph)
    login(ph, EMAIL, PW)
    ph.click('button.nav-btn:has-text("Sesje")'); ph.screenshot(path=SHOTS+'/55-menu-sessions-phone.png')
    box=ph.locator('.navmenu .menu').bounding_box(); assert box['x']>=0 and box['x']+box['width']<=390, box
    ph.click('.navmenu .menu a:has-text("Moje kampanie")'); ph.wait_for_url('**/campaigns')
    assert not ph.evaluate("document.documentElement.scrollWidth > window.innerWidth")
    ph.click('.usermenu button.hdr-user'); ph.screenshot(path=SHOTS+'/56-menu-user-phone.png')
    box=ph.locator('.usermenu .menu').bounding_box(); assert box['x']>=0 and box['x']+box['width']<=390, box
    print('menu ok; errors:', errs)
    if errs: sys.exit(1)
