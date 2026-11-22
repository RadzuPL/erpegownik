# Team dice (/teamdice) in Chromium: rooms of friends who roll together, open to everybody. Two guests in one room see the same
# roll at once, the systems (Mroczny Graal, Call of Cthulhu, Mage), and a signed-in person with a display name is shown by it.
# Needs a fresh instance (run.sh starts one) and runs after cards.py, whose second account it uses.
from playwright.sync_api import sync_playwright, expect
import os, re
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
# the account that cards.py made (the admin has used up its logins by now: the limit is 10 in 15 minutes per account)
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)

with sync_playwright() as pw:
    b=pw.chromium.launch()
    def person(**kw):
        ctx=b.new_context(viewport={'width':1200,'height':900}, locale='pl-PL', permissions=['clipboard-read','clipboard-write'], **kw); pg=ctx.new_page(); watch(pg); return pg
    A=person()
    # a guest: the link is in the bar, no sign-in, the room opens at once with no questions
    A.goto(BASE+'/'); A.wait_for_selector('.landing')   # a visitor stays on the start page
    link=A.locator('.guest-nav a:has-text("Kości z ekipą")'); expect(link).to_have_count(1)
    assert A.locator('.nav').count()==0, 'a visitor has no member menu'
    link.click(); A.wait_for_selector('input[name=room]')
    assert A.locator('button:has-text("Otwórz pokój")').is_disabled()
    A.fill('input[name=room]','a/b'); A.click('button:has-text("Otwórz pokój")'); assert 'Nazwa pokoju' in A.inner_text('.msg.error')
    A.fill('input[name=room]','Ekipa testowa'); A.click('button:has-text("Otwórz pokój")'); A.wait_for_selector('.td-picker')
    assert A.inner_text('h1')=='Pokój: Ekipa testowa' and A.locator('input[name=nick]').count()==0
    expect(A.locator('.td-status strong')).to_have_text('gość')
    A.screenshot(path=SHOTS+'/teamdice-room.png')
    # the strip of dice is above the history, every die is its own shape
    geo=A.evaluate("({strip:document.querySelector('.td-strip').getBoundingClientRect().bottom,history:document.querySelector('.td-history').getBoundingClientRect().top})"); assert geo['strip']<=geo['history'], geo
    assert A.locator('.td-die').count()==7
    opts=A.locator('select[name=system] option').all_inner_texts(); print('systems in the room:', opts); assert 'Mroczny Graal' in opts and len(opts)==4, opts
    # a friend opens the copied link
    A.click('button:has-text("Kopiuj link do pokoju")'); A.wait_for_selector('button:has-text("Skopiowano!")', timeout=3000)
    url=A.evaluate('navigator.clipboard.readText()'); assert url==BASE+'/teamdice/?room=Ekipa%20testowa', url
    O=person(); O.goto(url); O.wait_for_selector('.td-picker'); assert O.inner_text('h1')=='Pokój: Ekipa testowa'
    expect(A.locator('.td-who')).to_have_count(2); expect(O.locator('.td-who')).to_have_count(2)
    # a roll of 2d6 + d20 + 3 is seen by the other page with no reload
    A.fill('input[name=character]','Aragorn')
    plus=lambda pg,sides: pg.locator(f'.td-die[data-die="{sides}"] .td-count button').nth(1)
    plus(A,6).click(); plus(A,6).click(); A.locator('.td-die[data-die="20"] .td-die-face').click(); A.fill('input[name=modifier]','3')
    assert '2k6 + 1k20 + 3' in A.inner_text('.td-will'), A.inner_text('.td-will')
    A.click('button.td-rollbtn'); A.wait_for_selector('.td-roll'); O.wait_for_selector('.td-roll')
    read=lambda pg: pg.evaluate("""()=>{const li=document.querySelector('.td-roll');return {who:li.querySelector('.td-name').textContent,
      groups:[...li.querySelectorAll('.td-group:not(.td-modifier)')].map(g=>[...g.querySelectorAll('.td-val')].map(v=>Number(v.textContent))),total:Number(li.querySelector('.td-total').textContent)}}""")
    mine=read(A); theirs=read(O)
    assert mine['who']=='Aragorn – gość' and mine==theirs, (mine,theirs)
    assert mine['total']==sum(mine['groups'][0])+mine['groups'][1][0]+3, mine
    # Mroczny Graal in the room: 1 Test die + 2 Archetype + 2 Graal = 5 dice, in words
    A.select_option('select[name=system]','graal'); A.wait_for_selector('.td-die[data-id=archetype]')
    assert A.locator('.td-die.grail[data-id=grail]').count()==1
    A.locator('.td-die[data-id=archetype] .td-count button').nth(1).click()  # the picker starts at 1 Archetype die
    A.locator('.td-die[data-id=grail] .td-count button').nth(1).click(); A.locator('.td-die[data-id=grail] .td-count button').nth(1).click()
    assert '5k6: Kość Testu, 2 Archetypu, 2 Graala' in A.inner_text('.td-will'), A.inner_text('.td-will')
    A.click('button.td-rollbtn'); expect(A.locator('.td-roll')).to_have_count(2); expect(O.locator('.td-roll')).to_have_count(2)
    g=A.locator('.td-roll').first; assert g.get_attribute('data-system')=='graal' and g.locator('.td-val').count()==5 and g.locator('.td-val.grail').count()==2
    assert g.locator('.td-outcome').inner_text() in ('Zagłada','Komplikacja','Mniejszy sukces','Większy sukces')
    assert O.locator('.td-roll').first.get_attribute('data-system')=='graal'
    A.screenshot(path=SHOTS+'/teamdice-graal.png')
    # a signed-in person with a display name is shown by it (and a guest cannot pass for the account)
    M=person(); M.goto(BASE+'/login'); M.fill('input[name=email]',USER); M.fill('input[name=password]',USER_PW); M.click('button[type=submit]'); M.wait_for_selector('.nav')
    me=M.evaluate("fetch('/api/auth/me').then(r=>r.json())")['user']
    if not me['displayName']:
        M.evaluate("fetch('/api/auth/me',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({displayName:'Mistrz Radzu'})})"); M.wait_for_timeout(300)
    M.click('.nav a:has-text("Kości z ekipą")'); M.wait_for_selector('input[name=room]'); M.fill('input[name=room]','Ekipa testowa'); M.click('button:has-text("Otwórz pokój")'); M.wait_for_selector('.td-picker')
    M.fill('input[name=character]','Gandalf'); plus(M,6).click(); M.click('button.td-rollbtn'); M.wait_for_selector('.td-roll:has-text("Gandalf")')
    sig=M.locator('.td-roll:has-text("Gandalf")').first.locator('.td-name').inner_text(); print('signed in roll:', sig); assert re.match(r'^Gandalf – (?!gość).+',sig), sig
    assert M.locator('.td-roll').first.locator('.td-guest').count()==0
    expect(A.locator('.td-roll').first.locator('.td-name')).to_contain_text('Gandalf')
    acct=M.evaluate("fetch('/api/auth/me').then(r=>r.json())")['user']['displayName']
    A.fill('input[name=character]',acct); A.click('button.td-rollbtn')
    expect(M.locator('.td-roll').first.locator('.td-name')).to_have_text(acct+' – gość')
    M.screenshot(path=SHOTS+'/teamdice-account.png')
    print('teamdice e2e OK; errors:', errs); assert errs==[], errs
    b.close()
