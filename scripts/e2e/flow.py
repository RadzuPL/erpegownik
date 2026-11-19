# Clicks through the main flows in Chromium (see scripts/e2e/run.sh). The overdue step needs a planned session in the past:
# shots.py seeds one, so run it first.
from playwright.sync_api import sync_playwright, expect
import os, sys
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
errs=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(); c=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL'); p=c.new_page()
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    p.goto(BASE+'/login'); p.fill('input[name=email]',EMAIL); p.fill('input[name=password]',PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')
    p.evaluate("""async()=>{const q=await (await fetch('/api/sessions')).json();for(const x of q.sessions.filter(x=>x.title.startsWith('Test')))await fetch('/api/sessions/'+x.id,{method:'DELETE'})}""")
    p.evaluate("""async()=>{const r=await (await fetch('/api/systems')).json();for(const x of r.systems.filter(x=>x.name==='Wolsung'||x.name==='Wolsung 2e'))await fetch('/api/systems/'+x.id,{method:'DELETE'})}""")
    # 1. add a session through the form with a custom system
    p.goto(BASE+'/sessions/new?date=2026-09-26&back=/sessions'); p.wait_for_selector('form')
    p.click('text=Dodaj system'); p.fill('input[name=new-system]','Wolsung'); p.click('.system-select button.primary')
    expect(p.locator('select[name=system] option:checked')).to_have_text('Wolsung')
    p.fill('input[name=hours]','3,5'); p.fill('input[name=title]','Test formularza')
    p.click('text=Dodaj osobę'); p.fill('input[name=person-0]','Basia')
    p.click('.save-bar button.primary'); p.wait_for_url('**/sessions/*')
    # a new session opens its own page (as a new campaign does); the list shows it
    p.wait_for_selector('.page-tabs'); p.goto(BASE+'/sessions')
    p.wait_for_selector('.session-row'); print('rows with title:', p.locator('.session-row:has-text("Test formularza")').count())
    assert p.locator('.session-row:has-text("Test formularza")').count()==1
    assert p.locator('.session-row:has-text("Test formularza") :text("3 h 30 min")').count()==1
    # status default for a past date must be "Odbyta"
    assert p.locator('.session-row:has-text("Test formularza") .badge.st-played').count()==1
    # 2. edit + delete
    p.click('text=Test formularza'); p.wait_for_selector('form'); p.fill('input[name=title]','Test po edycji'); p.click('.save-bar button.primary')
    # saving a session that exists keeps the page open
    expect(p.locator('.save-bar .save-state')).to_have_text('Zapisano.'); assert p.url.rstrip('/').split('/')[-2]=='sessions' or '/sessions/' in p.url
    p.goto(BASE+'/sessions')
    p.click('text=Test po edycji'); p.click('button:has-text("Usuń sesję")'); p.click('text=Na pewno?'); p.wait_for_url('**/sessions')
    assert p.locator('text=Test po edycji').count()==0
    # 2b. rename an own system on /systems; a campaign with a system fixes the system of its sessions
    p.goto(BASE+'/systems'); p.wait_for_selector('.session-row')
    p.click('.session-row:has-text("Wolsung") >> text=Zmień nazwę'); p.fill('input[name=system-name]','Wolsung 2e'); p.click('.session-row >> text=Zapisz')
    expect(p.locator('.session-row strong:has-text("Wolsung 2e")')).to_have_count(1)
    sid=p.evaluate("""async()=>{const r=await (await fetch('/api/systems')).json();return r.systems.find(x=>x.name==='Wolsung 2e').id}""")
    p.evaluate("""async(sid)=>{const r=await fetch('/api/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Test kampania',systemId:sid,status:'active',myRole:'gm',people:[]})});return r.status}""", sid)
    cid=p.evaluate("""async()=>{const r=await (await fetch('/api/campaigns')).json();return r.campaigns.find(x=>x.name==='Test kampania').id}""")
    p.goto(BASE+'/sessions/new?date=2026-09-27&campaign='+cid+'&back=/sessions'); p.wait_for_selector('form')
    assert p.locator('select[name=system]').count()==0
    expect(p.locator('.fixed-value')).to_have_text('Wolsung 2e')
    assert p.locator('input[name=time]').get_attribute('step')=='300'
    p.fill('input[name=title]','Test sesja kampanii'); p.click('.save-bar button.primary'); p.wait_for_url('**/sessions/*'); p.wait_for_selector('.page-tabs'); p.goto(BASE+'/sessions')
    row=p.locator('.session-row:has-text("Test sesja kampanii")')
    expect(row.locator('strong')).to_have_text('Test kampania: Test sesja kampanii')
    expect(row.locator('.session-sub')).to_contain_text('Wolsung 2e')
    p.screenshot(path='/tmp/chronomancer-shots/sessions-row.png')
    p.evaluate("""async()=>{const q=await (await fetch('/api/sessions')).json();for(const x of q.sessions.filter(x=>x.title.startsWith('Test')))await fetch('/api/sessions/'+x.id,{method:'DELETE'});const c=await (await fetch('/api/campaigns')).json();for(const x of c.campaigns.filter(x=>x.name==='Test kampania'))await fetch('/api/campaigns/'+x.id+'?sessions=delete',{method:'DELETE'})}""")
    # 3. calendar: mark busy with hours
    p.goto(BASE+'/calendar?m=2026-12&d=2026-12-24'); p.wait_for_selector('.cal')
    p.click('text=+ Dodaj'); p.click('text=Zaznacz termin jako zajęty'); p.uncheck('input[name=whole-day]')
    p.fill('input[name=busy-from]','10:00'); p.fill('input[name=busy-to]','09:00'); p.click('text=Zaznacz jako zajęte')
    p.wait_for_selector('.msg.error'); print('bad range ->', p.inner_text('.msg.error'))
    p.fill('input[name=busy-to]','12:00'); p.click('text=Zaznacz jako zajęte'); p.wait_for_selector('.busy-list')
    assert p.locator('.busy-list :text("10:00–12:00")').count()==1
    p.click('.busy-list button'); p.wait_for_selector('.busy-list', state='detached')
    # 4. overdue quick action
    p.goto(BASE+'/'); p.wait_for_selector('.attention')
    # the seed has planned sessions on fixed dates, so how many are overdue depends on today: press the button until none is left
    for _ in range(10):
        if p.locator('.attention').count()==0: break
        p.locator('.attention button:has-text("Odbyła się")').first.click(); p.wait_for_timeout(400)
    p.wait_for_selector('.attention', state='detached')
    # 5. campaign delete keep sessions
    p.goto(BASE+'/campaigns/new'); p.fill('input[name=name]','Do usunięcia'); p.click('.save-bar button.primary'); p.wait_for_url('**/campaigns/*'); p.wait_for_selector('text=Usuń kampanię, sesje zostaw')
    p.click('text=Usuń kampanię, sesje zostaw'); p.click('text=Na pewno?'); p.wait_for_url('**/campaigns')
    # 6. second account: register, activate via admin, delete the account
    p2=b.new_context(locale='pl-PL').new_page(); p2.on('pageerror', lambda e: errs.append(str(e)))
    r=p2.request.post(BASE+'/api/admin/users') if False else None
    p.evaluate("""fetch('/api/admin/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'gracz@example.test',password:'tymczasowe-haslo-1',role:'user',locale:'pl'})}).then(r=>r.status)""")
    p2.goto(BASE+'/login'); p2.fill('input[name=email]','gracz@example.test'); p2.fill('input[name=password]','tymczasowe-haslo-1'); p2.click('button[type=submit]'); p2.wait_for_selector('.nav')
    p2.goto(BASE+'/account'); p2.click('text=Usuń konto'); p2.fill('input[name=deleteConfirm]','zle-haslo'); p2.click('form >> text=Usuń konto')
    p2.wait_for_selector('.msg.error'); print('wrong pw ->', p2.inner_text('.msg.error'))
    p2.fill('input[name=deleteConfirm]','tymczasowe-haslo-1'); p2.click('form >> text=Usuń konto'); p2.wait_for_url('**/login')
    print('flow ok; errors:', errs)
    if errs:
        sys.exit(1)
    b.close()
