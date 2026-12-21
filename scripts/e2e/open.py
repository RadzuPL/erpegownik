# Stage 3 in Chromium: an open session with one seat, the page behind the sign-up link (signed out, then signed in),
# the waiting list and moving up, the organiser's panel, the .ics file and the Google Calendar link, the Discord button.
# Needs a fresh instance with DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET set (run.sh does it; nothing is sent to Discord).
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
def post(page, path, body):
    return page.evaluate("""async([p,b])=>{const r=await fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[path,body])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    org=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(org)

    # the login page offers Discord when it is configured; the start address sends the browser to Discord with PKCE and a state
    anon=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL'); ap=anon.new_page(); watch(ap)
    ap.goto(BASE+'/login'); ap.wait_for_selector('a.btn.discord')
    assert ap.get_attribute('a.btn.discord','href').startswith('/api/auth/discord/start'), ap.get_attribute('a.btn.discord','href')
    ap.screenshot(path=SHOTS+'/30-login-discord.png')
    r=anon.request.get(BASE+'/api/auth/discord/start?lang=pl', max_redirects=0)
    loc=r.headers.get('location','')
    assert r.status==302 and loc.startswith('https://discord.com/oauth2/authorize?'), (r.status, loc)
    assert 'code_challenge_method=S256' in loc and 'scope=identify+email' in loc.replace('%20','+'), loc
    assert 'client_secret' not in loc
    assert 'erp_oauth=' in r.headers.get('set-cookie','')

    login(org, EMAIL, PW)
    s=post(org,'/api/sessions',{'date':'2027-04-10','time':'18:00','durationMin':180,'status':'planned','title':'Otwarta sesja','capacity':1,'description':'Przynieś kości.','myRole':'gm','people':[]})
    assert s['status']==201, s
    sid=s['body']['session']['id']
    org.goto(BASE+'/sessions/'+sid+'?tab=signups'); org.wait_for_selector('#h-signup')
    org.click('button:has-text("Otwórz zapisy")'); org.wait_for_selector('section[aria-labelledby=h-signup] .copy-field input')
    link=org.input_value('section[aria-labelledby=h-signup] .copy-field input'); assert '/s/' in link, link
    path=link.replace(BASE,'')
    org.screenshot(path=SHOTS+'/31-signup-panel-empty.png', full_page=True)

    for em in ('ola@example.test','bartek@example.test'):
        post(org,'/api/admin/users',{'email':em,'password':'tymczasowe-haslo-3','role':'user','locale':'pl'})

    # signed out: the page is readable, signing up asks for an account, and the login brings the visitor back here
    ap.goto(BASE+path); ap.wait_for_selector('h1'); expect(ap.locator('h1')).to_have_text('Otwarta sesja')
    ap.wait_for_selector('text=Wolne: 1 z 1')
    assert ap.locator('button:has-text("Zapisz mnie")').count()==0
    ap.screenshot(path=SHOTS+'/32-open-signed-out.png', full_page=True)
    ap.click('button:has-text("Zaloguj się lub załóż konto")'); ap.wait_for_url('**/login')
    ap.fill('input[name=email]','ola@example.test'); ap.fill('input[name=password]','tymczasowe-haslo-3'); ap.click('button[type=submit]')
    ap.wait_for_url('**'+path)
    ap.wait_for_selector('input[name=name]')                      # an account with no name has to give one
    ap.fill('input[name=name]','Ola'); ap.screenshot(path=SHOTS+'/33-open-signed-in.png', full_page=True)
    ap.click('button:has-text("Zapisz mnie")'); ap.wait_for_selector('text=Masz miejsce na tej sesji.')
    ap.wait_for_selector('#h-cal')
    ics=ap.locator('section[aria-labelledby=h-cal] a[download]').get_attribute('href'); assert ics.endswith('/ics'), ics
    gc=ap.locator('section[aria-labelledby=h-cal] a[target=_blank]').get_attribute('href')
    assert gc.startswith('https://calendar.google.com/calendar/render?action=TEMPLATE'), gc
    assert 'dates=20270410T180000%2F20270410T210000' in gc, gc
    body=ap.evaluate("async(p)=>await (await fetch(p)).text()", ics)
    assert 'BEGIN:VCALENDAR' in body and 'DTSTART:20270410T180000' in body and 'DTEND:20270410T210000' in body and 'SUMMARY:Otwarta sesja' in body, body
    ap.screenshot(path=SHOTS+'/34-open-confirmed.png', full_page=True)

    # the organiser lists the session: every signed-in account finds it under "Otwarte sesje"
    org.goto(BASE+'/sessions/'+sid+'?tab=signups'); org.wait_for_selector('input[name=public]')
    assert not org.is_checked('input[name=public]')
    org.check('input[name=public]'); org.wait_for_selector('section[aria-labelledby=h-signup] .copy-field input')
    org.reload(); org.wait_for_selector('input[name=public]'); assert org.is_checked('input[name=public]')
    org.screenshot(path=SHOTS+'/45-signup-public.png', full_page=True); org.goto(BASE+'/open'); org.wait_for_selector('.nav'); org.screenshot(path=SHOTS+'/47-open-list-admin.png')
    ap.goto(BASE+'/open'); ap.wait_for_selector('ul[aria-label="Sesje z otwartymi zapisami"] .session-row')
    pub=ap.locator('ul[aria-label="Sesje z otwartymi zapisami"] .session-row')
    expect(pub).to_have_count(1)
    expect(pub.first).to_contain_text('Otwarta sesja')
    expect(pub.first).to_contain_text('Ma miejsce')
    expect(ap.locator('section[aria-labelledby=h-mysignups]')).to_contain_text('Ma miejsce')   # the confirmed account also sees its own place
    ap.screenshot(path=SHOTS+'/46-open-list.png', full_page=True)
    pub.locator('a').first.click(); ap.wait_for_url('**'+path)

    # a visitor with no account: the login screen links to the list, the list shows the session without any names, a click opens
    # the page behind the link, and "sign in to sign up" brings the visitor back to the list
    vis=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL'); vp=vis.new_page(); watch(vp)
    vp.goto(BASE+'/login'); vp.wait_for_selector('.guest-nav a:has-text("Otwarte sesje")')
    # in the top bar next to Team dice, not inside the login card (the description of the app has a link of its own, further down)
    expect(vp.locator('.guest-nav a')).to_have_text(['Kości z ekipą','Otwarte sesje']); expect(vp.locator('.landing-login a:has-text("Otwarte sesje")')).to_have_count(0)
    vp.click('.guest-nav a:has-text("Otwarte sesje")'); vp.wait_for_url('**/open'); expect(vp.locator('.guest-nav a.on')).to_have_text('Otwarte sesje')
    vp.wait_for_selector('ul[aria-label="Sesje z otwartymi zapisami"] .session-row')
    vrow=vp.locator('ul[aria-label="Sesje z otwartymi zapisami"] .session-row'); expect(vrow).to_have_count(1)
    expect(vrow.first).to_contain_text('Otwarta sesja'); expect(vrow.first).to_contain_text('Brak wolnych miejsc')
    assert vp.locator('#h-mysignups').count()==0 and vp.locator('#h-invitations').count()==0 and vp.locator('.nav').count()==0
    assert 'ola@example.test' not in vp.content() and '"Ola"' not in vp.content()
    assert vp.url.endswith('/open')                                  # no redirect to the login
    vp.screenshot(path=SHOTS+'/49-open-list-visitor.png', full_page=True)
    vrow.locator('a').first.click(); vp.wait_for_url('**'+path); vp.wait_for_selector('h1')
    assert vp.locator('button:has-text("Zapisz mnie")').count()==0
    vp.goto(BASE+'/open'); vp.click('button:has-text("Zaloguj się, żeby się zapisać")'); vp.wait_for_url('**/login')
    vp.fill('input[name=email]','bartek@example.test'); vp.fill('input[name=password]','tymczasowe-haslo-3'); vp.click('button[type=submit]')
    vp.wait_for_url('**/open'); vp.wait_for_selector('.nav'); vp.wait_for_selector('#h-mysignups, ul[aria-label="Sesje z otwartymi zapisami"] .session-row')
    assert vp.locator('button:has-text("Zaloguj się, żeby się zapisać")').count()==0
    vis.close()

    # the second person, on a phone: no seat left, so the waiting list
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(ph)
    ph.goto(BASE+path); ph.click('button:has-text("Zaloguj się lub załóż konto")'); ph.wait_for_url('**/login')
    ph.fill('input[name=email]','bartek@example.test'); ph.fill('input[name=password]','tymczasowe-haslo-3'); ph.click('button[type=submit]')
    ph.wait_for_url('**'+path); ph.wait_for_selector('text=Brak wolnych miejsc')
    ph.fill('input[name=name]','Bartek'); ph.click('button:has-text("Zapisz mnie na listę oczekujących")')
    ph.wait_for_selector('text=Jesteś na liście oczekujących (miejsce 1)')
    ph.screenshot(path=SHOTS+'/35-open-waiting-phone.png', full_page=True)
    ph.goto(BASE+'/open'); ph.wait_for_selector('#h-mysignups')       # the waiting place shows under "Moje zapisy" although the session is not listed
    expect(ph.locator('section[aria-labelledby=h-mysignups]')).to_contain_text('miejsce 1')
    ph.screenshot(path=SHOTS+'/48-my-signups-phone.png', full_page=True)
    ph.goto(BASE+path); ph.wait_for_selector('text=Jesteś na liście oczekujących')
    assert ph.locator('#h-cal').count()==0                       # a waiting person gets no calendar entry yet
    assert not ph.evaluate("document.documentElement.scrollWidth > window.innerWidth")

    # the organiser sees both, in order, and the bell says what happened
    org.goto(BASE+'/sessions/'+sid+'?tab=signups'); org.wait_for_selector('.signup-list li')
    expect(org.locator('.signup-list li')).to_have_count(2)
    expect(org.locator('.signup-list li').nth(0)).to_contain_text('Ola')
    expect(org.locator('.signup-list li').nth(1)).to_contain_text('Bartek')
    org.wait_for_selector('text=Zajęte miejsca: 1 z 1')
    org.screenshot(path=SHOTS+'/36-signup-panel.png', full_page=True)
    org.goto(BASE+'/notifications'); org.wait_for_selector('.notif-list li'); org.screenshot(path=SHOTS+'/37-notifications.png')
    assert org.locator('.notif-list li', has_text='Nowy zapis na sesję').count()>=2

    # Ola gives the seat up: Bartek moves up and is told
    ap.click('button:has-text("Zrezygnuj")')
    ap.wait_for_selector('input[name=name]')                      # she is a visitor again
    ph.goto(BASE+'/notifications'); ph.wait_for_selector('.notif-list li')
    assert ph.locator('.notif-list li', has_text='Masz miejsce na sesji').count()==1
    ph.screenshot(path=SHOTS+'/38-promoted-phone.png')
    ph.goto(BASE+path); ph.wait_for_selector('text=Masz miejsce na tej sesji.')

    # Bartek now sees the session in his diary, read only, with his sign-up and the calendar buttons
    ph.goto(BASE+'/sessions/'+sid); ph.wait_for_selector('#h-mysignup')
    assert ph.locator('input[name=title]').count()==0
    ph.wait_for_selector('#h-cal'); ph.screenshot(path=SHOTS+'/39-session-view-signup-phone.png', full_page=True)
    assert not ph.evaluate("document.documentElement.scrollWidth > window.innerWidth")

    # the organiser removes him: he loses the session and is told
    org.goto(BASE+'/sessions/'+sid+'?tab=signups'); org.wait_for_selector('.signup-list li')
    expect(org.locator('.signup-list li')).to_have_count(1)
    org.click('.signup-list li .row-menu-btn'); org.click('.signup-list li .menu [data-action=remove]'); org.click('.signup-list li .menu [data-action=remove]')
    expect(org.locator('.signup-list li')).to_have_count(0)
    ph.goto(BASE+'/notifications'); ph.wait_for_selector('.notif-list li')
    assert ph.locator('.notif-list li', has_text='Organizator usunął Cię z zapisów').count()==1
    ph.goto(BASE+'/sessions/'+sid); ph.wait_for_selector('text=Nie znaleziono')

    # closing the link: the old address stops working, with a readable message
    org.click('button:has-text("Zamknij zapisy")'); org.wait_for_selector('button:has-text("Otwórz zapisy")')
    ap.goto(BASE+'/open'); ap.wait_for_selector('text=Na razie nikt nie wystawił otwartej sesji.')
    ap.goto(BASE+path); ap.wait_for_selector('text=Ten link nie działa'); ap.screenshot(path=SHOTS+'/40-open-invalid.png')

    # the calendar: export link of the planned sessions, and the file it gives
    org.goto(BASE+'/calendar?m=2027-04&d=2027-04-10'); org.wait_for_selector('a[href^="/api/calendar.ics"]')
    href=org.get_attribute('a[href^="/api/calendar.ics"]','href'); assert href.startswith('/api/calendar.ics'), href
    body=org.evaluate("async(p)=>await (await fetch(p)).text()", href)
    assert 'SUMMARY:Otwarta sesja' in body and body.count('BEGIN:VEVENT')>=1, body

    # light theme and the open page again (new link)
    org.evaluate("localStorage.setItem('erpegownik.theme','light')")
    org.goto(BASE+'/sessions/'+sid+'?tab=signups'); org.click('button:has-text("Otwórz zapisy")'); org.wait_for_selector('section[aria-labelledby=h-signup] .copy-field input')
    org.screenshot(path=SHOTS+'/41-signup-panel-light.png', full_page=True)
    link2=org.input_value('section[aria-labelledby=h-signup] .copy-field input').replace(BASE,'')
    ap.evaluate("localStorage.setItem('erpegownik.theme','light')")
    ap.goto(BASE+link2); ap.wait_for_selector('h1'); ap.screenshot(path=SHOTS+'/42-open-light.png', full_page=True)
    org.evaluate("localStorage.setItem('erpegownik.theme','dark')"); ap.evaluate("localStorage.setItem('erpegownik.theme','dark')")
    org.reload(); org.wait_for_selector('.signup-list, section[aria-labelledby=h-signup]'); org.screenshot(path=SHOTS+'/43-signup-panel-dark.png', full_page=True)
    ap.reload(); ap.wait_for_selector('h1'); ap.screenshot(path=SHOTS+'/44-open-dark.png', full_page=True)
    org.evaluate("localStorage.removeItem('erpegownik.theme')")
    print('open ok; errors:', errs)
    if errs: sys.exit(1)
