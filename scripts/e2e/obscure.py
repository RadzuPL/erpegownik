# OBSCURE in Chromium: the creation wizard, the Effort Test (Energy spent by the sheet, Fear Dice from the PL, a panic, Advantage, food), and the back of the
# card "Umarłeś": it does not exist while the character lives, dying needs a confirmation, the die after death is a bare number in the log, both kinds of
# ghost are shown with a switch of the active one, the three boxes can be ticked only in the active kind, and the way back to the living card works.
# It also checks that the Modifier and Availability columns of a Vaesen sheet are aligned to the left.
# Needs a fresh instance (run.sh starts one) and runs after cards.py, whose second account it uses.
from playwright.sync_api import sync_playwright, expect
import os, re
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099')
SHOTS='/tmp/chronomancer-shots'
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def call(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[method,path,body])
def dice(p, *faces):
    """The dice of this page load, in the order they are drawn, all of them before the first roll (a word is a die minus 1)."""
    p.evaluate("(w)=>{ window.__queue = w; }", [f-1 for f in faces])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    ctx=b.new_context(viewport={'width':1300,'height':1000}, locale='pl-PL')
    p=ctx.new_page(); watch(p)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE+'/login'); p.fill('input[name=email]',USER); p.fill('input[name=password]',USER_PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')

    # ---- the wizard
    p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='OBSCURE')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()
    p.fill('[name=wiz-name]', 'Mira Test'); p.fill('[name=wiz-occupation]', 'Dziennikarka'); p.fill('[name=wiz-phobia]', 'Ciemność')
    p.screenshot(path=SHOTS+'/obscure-wizard-story.png', full_page=True)
    p.click('button[name=wiz-next]')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('Mira Test')
    dice(p, 4, 2, 1, 4, 3, 4, 5, 2)   # the Energy die, the flashback die; in the gear step the dice of the Devices table (1 and 4: the camera and the dictaphone), the camera's 2d6 (7), the dictaphone's battery (5) and the pistol's d6 rounds (2)
    p.click('button[name=wiz-energy-roll]'); p.click('button[name=wiz-flashbacks-roll]')
    assert p.input_value('[name=wiz-energy]')=='4' and p.input_value('[name=wiz-flashbacks]')=='2'
    expect(p.locator('[data-energy-result]')).to_contain_text('10 PE')
    p.fill('[name=wiz-energy]', '7'); expect(p.locator('button[name=wiz-next]')).to_be_disabled(); p.fill('[name=wiz-energy]', '4')
    p.screenshot(path=SHOTS+'/obscure-wizard-energy.png', full_page=True)
    p.click('button[name=wiz-next]'); p.wait_for_selector('[data-left]')
    # the equipment is rolled as in the book: a d6 for each column of the table, two items
    p.click('button[name=wiz-roll-gear]')
    expect(p.locator('[data-picked]')).to_have_count(2)
    expect(p.locator('[data-picked="Aparat z wyświetlaczem"]')).to_have_count(1); expect(p.locator('[data-picked="Dyktafon"]')).to_have_count(1)
    for item in ('pistol','sandwich','flask'): p.click(f'[data-item={item}]')
    # the supply of a picked item is rolled at once, shown in its row, and can be typed over or rolled again
    assert p.input_value('[name=wiz-supply-0]')=='7' and p.input_value('[name=wiz-supply-1]')=='5' and p.input_value('[name=wiz-supply-2]')=='2'
    p.fill('[name=wiz-supply-0]', '9'); assert p.input_value('[name=wiz-supply-0]')=='9'
    p.fill('[name=wiz-supply-0]', '7')
    assert p.locator('[data-left]').first.get_attribute('data-left')=='1'
    p.fill('[name=wiz-own-other]', 'Mapa miasta'); p.click('[name=wiz-own-add-other]')
    assert p.locator('[data-left]').first.get_attribute('data-left')=='0'
    p.screenshot(path=SHOTS+'/obscure-wizard-gear.png', full_page=True)
    p.click('button[name=wiz-create]'); p.wait_for_selector('form.sheet, .sheet', timeout=15000)
    card=re.search(r'/c/([0-9a-f-]{36})', p.url).group(1)
    v=call(p,'GET',f'/api/characters/{card}')['body']['character']['values']
    assert v['name']=='Mira Test' and v['pe']==10 and v['pe_max']==10 and v['flashbacks']==2, v
    assert v['devices'][0]['battery']==7 and v['devices'][0]['battery_dice']=='2d6', v['devices']
    assert v['weapons'][0]['ammo']==2 and v['weapons'][0]['weapon_mod']==2, v['weapons']
    assert {r['food_item'] for r in v['food']}=={'Kanapka','Piersiówka z alkoholem'} and any(r['food_mod']==-2 for r in v['food']), v['food']

    # ---- the gear tab: one column, the supply of the camera as boxes in one line, the names in full, no horizontal scroll, no title said twice
    p.click('[role=tab]:has-text("Ekwipunek")'); p.wait_for_selector('.supply-cell')
    cam=p.locator('tr', has=p.locator('input[value="Aparat z wyświetlaczem"]'))
    expect(cam.locator('.supply-cell .dot')).to_have_count(7)
    tops={cam.locator('.supply-cell .dot').nth(i).evaluate("e => Math.round(e.getBoundingClientRect().top)") for i in range(7)}
    assert len(tops)==1, tops   # the boxes are in one line
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), 'the page scrolls sideways'
    assert p.locator('.table-wrap').evaluate_all("els => els.every(e => e.scrollWidth <= e.clientWidth + 1)"), 'a table scrolls sideways'
    cam.locator('.supply-cell .dot').nth(2).click()   # three half hours or shots used
    p.wait_for_timeout(1800)
    s=call(p,'GET',f'/api/characters/{card}')['body']['character']['values']
    assert s['devices'][0]['battery_used']==3, s['devices']
    cam.locator('.supply-cell .rollbtn').click()      # rolled again from the card: a new number of boxes, the used ones start again
    expect(p.locator('.rolllog li.roll').first).to_contain_text('2d6')
    p.screenshot(path=SHOTS+'/obscure-gear.png', full_page=True)
    p.click('[role=tab]:has-text("Postać")')
    p.screenshot(path=SHOTS+'/obscure-character.png', full_page=True)
    # the boxes of Energy Points are as many as the maximum
    expect(p.locator('.sec-energy [aria-label^="Punkty Energii"] .dot, .sec-energy .dots-fld:first-of-type .dot')).to_have_count(10)

    # ---- before death there is no back of the card: no tab, and its address leads nowhere
    expect(p.locator('[role=tab]', has_text='Umarłeś')).to_have_count(0)
    p.goto(BASE+f'/c/{card}#ghost'); p.wait_for_selector('[role=tab]')
    expect(p.locator('.afterlife')).to_have_count(0)
    p.goto(BASE+f'/c/{card}'); p.wait_for_selector('[role=tab]')

    # ---- the Effort Test: the PL give Fear Dice, the PE spent are taken off the sheet by the sheet
    assert call(p,'PUT',f'/api/characters/{card}',{'values':{**v,'pl':2}})['status']==200
    p.reload(); p.wait_for_selector('.obscurebar')
    expect(p.locator('[data-ob-fear]')).to_contain_text('2')
    p.click('button[aria-label="Więcej PE do wydania"]')
    p.click('button[aria-label="Więcej PE do wydania"]')
    expect(p.locator('[data-ob-energy]')).to_have_text('2')
    p.fill('[name=ob-st]', '10')
    dice(p, 3, 4, 6, 2, 5, 3, 2, 2, 1, 6, 2, 2, 3, 5)   # all the rolls of this page load at once: the test, two Energy Dice, two Fear Dice; then a test and two Fear Dice (a panic); then a test and two Fear Dice that make a tie
    p.click('[name=ob-test]'); expect(p.locator('.rolllog li.roll')).to_have_count(2)   # the other entry is the roll of the supply made on the gear tab
    first=p.locator('.rolllog li.roll').first
    total=int(first.locator('[data-obscure-total]').get_attribute('data-obscure-total'))
    assert total==3+4+6+3, total   # test 3+4, the highest Energy Die 6, the lowest Fear Die 3
    p.screenshot(path=SHOTS+'/obscure-roll.png', full_page=True)
    # a panic
    p.click('[name=ob-test]'); expect(p.locator('.rolllog li.roll')).to_have_count(3, timeout=8000)
    expect(p.locator('.rolllog li.roll').first.locator('[data-panic]')).to_have_count(1)
    # a tie: the result is the Difficulty, nothing happens, nothing is lost
    p.fill('[name=ob-st]', '7')
    p.click('[name=ob-test]'); expect(p.locator('.rolllog li.roll')).to_have_count(4, timeout=8000)
    tie=p.locator('.rolllog li.roll').first
    expect(tie.locator('[data-outcome=tie]')).to_have_count(1)
    expect(tie).to_contain_text('Remis'); assert 'Brakuje' not in tie.inner_text()

    # ---- dying: it asks first, and the back of the card appears
    p.goto(BASE+f'/c/{card}'); p.wait_for_selector('[name=death-mark]')
    p.click('[name=death-mark]'); expect(p.locator('.death-ask')).to_be_visible()
    p.click('[name=death-cancel]'); expect(p.locator('[role=tab]', has_text='Umarłeś')).to_have_count(0)
    p.click('[name=death-mark]'); p.click('[name=death-mark-yes]')
    expect(p.locator('[role=tab]', has_text='Umarłeś')).to_have_count(1)
    p.wait_for_selector('.afterlife')
    expect(p.locator('[data-kind=bad] input[type=checkbox]').first).to_be_disabled()
    expect(p.locator('[data-kind=helpful] input[type=checkbox]').first).to_be_disabled()
    p.screenshot(path=SHOTS+'/obscure-dead-none.png', full_page=True)
    # the roll after death: 2 is a bad ghost; what the log says is a number
    dice(p, 2)
    p.click('[name=ghost-roll]'); expect(p.locator('.afterlife')).to_have_attribute('data-ghost','bad', timeout=8000)
    newest=p.locator('.rolllog li.roll').first.inner_text()
    assert re.search(r'\b2\b', newest) and not re.search(r'(?i)duch|zły|pomocny', newest), newest
    expect(p.locator('[data-kind=bad] input[type=checkbox]').first).to_be_enabled()
    expect(p.locator('[data-kind=helpful] input[type=checkbox]').first).to_be_disabled()
    p.locator('[data-kind=bad] input[type=checkbox]').nth(0).click()
    # switching the active version: the other one opens, the old one closes and keeps its tick
    p.click('[name=ghost-kind-helpful]'); expect(p.locator('.afterlife')).to_have_attribute('data-ghost','helpful')
    expect(p.locator('[data-kind=bad] input[type=checkbox]').first).to_be_disabled()
    expect(p.locator('[data-kind=bad] input[type=checkbox]').first).to_be_checked()
    expect(p.locator('[data-kind=helpful] input[type=checkbox]').first).to_be_enabled()
    p.locator('[data-kind=helpful] input[type=checkbox]').nth(1).click()
    p.screenshot(path=SHOTS+'/obscure-dead-helpful.png', full_page=True)
    p.wait_for_timeout(1800)
    s=call(p,'GET',f'/api/characters/{card}')['body']['character']['values']
    assert s['dead'] is True and s['ghost']=='helpful' and s['ghost_bad_1'] is True and s['ghost_helpful_2'] is True, s
    # the Effort Test is off for the dead
    p.click('[role=tab]:has-text("Postać")')
    expect(p.locator('[name=ob-test]')).to_be_disabled()

    # ---- back to the living card: the back disappears, and the ghost is forgotten
    p.click('[name=death-revive]'); p.click('[name=death-revive-yes]')
    expect(p.locator('[role=tab]', has_text='Umarłeś')).to_have_count(0)
    expect(p.locator('[name=ob-test]')).to_be_enabled()
    p.wait_for_timeout(1800)
    s=call(p,'GET',f'/api/characters/{card}')['body']['character']['values']
    assert not s.get('dead') and 'ghost' not in s and 'ghost_bad_1' not in s and 'ghost_helpful_2' not in s, s

    # ---- the print version of a living card has no back
    p.goto(BASE+f'/c/{card}/print'); p.wait_for_selector('.p-page')
    assert 'Umarłeś' not in p.inner_text('.p-page')

    # ---- a phone width, light theme
    p.set_viewport_size({'width':390,'height':800}); p.goto(BASE+f'/c/{card}'); p.wait_for_selector('.obscurebar')
    p.screenshot(path=SHOTS+'/obscure-phone.png', full_page=True)
    # on a phone the left column is the first tab, Status; the sheet still opens on its own first tab
    expect(p.locator('[role=tab][aria-selected=true]')).not_to_have_text('Stan')
    p.click('[role=tab]:has-text("Stan")'); p.wait_for_selector('.sec-energy')
    tops=p.locator('.sec-energy .dots-fld').first.locator('.dot').evaluate_all("els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().top)))]")
    assert len(tops)==1, tops   # the boxes of Energy Points are in one line on a phone too
    p.set_viewport_size({'width':1300,'height':1000})
    p.evaluate("document.documentElement.setAttribute('data-theme','light')")
    p.screenshot(path=SHOTS+'/obscure-light.png', full_page=True)
    p.evaluate("document.documentElement.removeAttribute('data-theme')")

    # ---- Vaesen: the Modifier and Availability columns are aligned to the left
    vc=call(p,'POST','/api/characters',{'templateId':'vaesen-character'})['body']['character']['id']
    assert call(p,'PUT',f'/api/characters/{vc}',{'values':{'name':'Elsa','weapons':[{'weapon':'Nóż','weapon_mod':1,'weapon_avail':2}]}})['status']==200
    p.goto(BASE+f'/c/{vc}'); p.wait_for_selector('[role=tab]')
    p.locator('[role=tab]', has_text='Rynsztunek').first.click() if p.locator('[role=tab]', has_text='Rynsztunek').count() else None
    cells=p.locator('td:has(input[type=number])')
    assert cells.count()>0
    aligns={cells.nth(i).evaluate("e => getComputedStyle(e).textAlign") for i in range(cells.count())}
    assert aligns<= {'left','start'}, aligns
    p.screenshot(path=SHOTS+'/vaesen-left-aligned.png', full_page=True)
    for ch in (card, vc): call(p,'DELETE',f'/api/characters/{ch}')
    assert not errs, errs[:5]
    b.close()
print('obscure.py OK')
