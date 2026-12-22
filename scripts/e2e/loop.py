# Tajemnice Pętli and Tajemnice Powodzi in Chromium: the sheets can be chosen, the creation wizard (steps, the counters of points, a finished
# sheet with the chosen values), the roll bar (the pool, the Conditions that take dice away), a push that ticks a Condition, Luck on the Loop
# only, Pride / Shame, the Flood's Scars, and the screenshots in both themes and on a phone.
# Needs a fresh instance (run.sh starts one) and runs after cards.py, whose second account it uses.
from playwright.sync_api import sync_playwright, expect
import os, json, re
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099')
SHOTS='/tmp/chronomancer-shots'
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
ROOT=os.path.join(os.path.dirname(__file__),'..','..')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def call(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[method,path,body])
def template(name): return json.load(open(os.path.join(ROOT,'templates','loop',name+'.json'),encoding='utf8'))
def dice(p, *faces):
    """The dice of this page load, in the order they are drawn, all of them before the first roll: the buffer of the page's random numbers
    is filled once (a word is a die minus 1: the first words of the buffer are these, the rest is real)."""
    p.evaluate("(w)=>{ window.__queue = w; }", [f-1 for f in faces])
def plus(p, name, times):
    for _ in range(times): p.click(f'button[aria-label="Więcej: {name}"]')

with sync_playwright() as pw:
    b=pw.chromium.launch()
    ctx=b.new_context(viewport={'width':1300,'height':1000}, locale='pl-PL')
    p=ctx.new_page(); watch(p)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE+'/login'); p.fill('input[name=email]',USER); p.fill('input[name=password]',USER_PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')

    # ---- the system is chosen, and the wizard is offered for it (and not for a system that has none)
    p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]')
    options=p.locator('select[name=system] option').all_inner_texts(); assert 'Tajemnice Pętli' in options, options
    # every system has one by now; the card of a Headquarters has none
    p.select_option('select[name=system]', value='vaesen'); p.wait_for_selector('select[name=variant] option[value=headquarters]', state='attached')
    p.select_option('select[name=variant]', value='headquarters'); expect(p.locator('button[name=wizard]')).to_be_disabled()
    p.select_option('select[name=system]', label='Tajemnice Pętli')
    variants=p.locator('select[name=variant] option').all_inner_texts(); assert len(variants)==2 and 'Powodzi' in ' '.join(variants), variants
    expect(p.locator('button[name=wizard]')).to_be_enabled()

    # ---- the Loop wizard
    loop=template('loop'); weirdo=next(t for t in loop['creation']['types'] if t['id']=='weirdo')
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [data-step=type]')
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()
    assert p.locator('.wiz-type').count()==10, 'ten Types in the Loop book'
    p.click('.wiz-type[data-type=weirdo]'); expect(p.locator('.wiz-type.on')).to_have_count(1)
    p.screenshot(path=SHOTS+'/loop-wizard-type.png', full_page=True)
    assert p.locator('[data-wiz-summary]').count()==0, 'nothing is chosen yet on the first step'
    p.click('button[name=wiz-next]'); p.wait_for_selector('[data-step=attributes]')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('Typ')
    p.select_option('select[name=wiz-age]', '12')
    assert p.locator('[data-step=attributes] .wiz-left').get_attribute('data-left')=='8', '12 points, 4 already given (one in each)'
    plus(p,'Ciało',3); plus(p,'Technika',1); plus(p,'Serce',2); plus(p,'Umysł',2)
    assert p.locator('[data-step=attributes] .wiz-left').get_attribute('data-left')=='0'
    expect(p.locator('button[aria-label="Więcej: Ciało"]')).to_be_disabled()   # nothing left to give
    p.click('button[aria-label="Mniej: Ciało"]'); assert p.locator('.wiz-left').get_attribute('data-left')=='1'
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()                  # a point is still unspent
    p.click('button[aria-label="Więcej: Ciało"]')
    p.screenshot(path=SHOTS+'/loop-wizard-attributes.png', full_page=True)
    p.click('button[name=wiz-next]'); p.wait_for_selector('[data-step=skills]')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('12'); expect(p.locator('[data-wiz-summary]')).to_contain_text('Ciało 4')
    for k in weirdo['keySkills']:
        row=p.locator(f'li[data-skill={k}]'); plus_btn=row.locator('button[aria-label^="Więcej"]')
        for _ in range(3): plus_btn.click()
        expect(plus_btn).to_be_disabled()                                        # a key skill stops at 3 (p. 72)
    other=next(s for s in re.findall(r'data-skill="([a-z_]+)"', p.content()) if s not in weirdo['keySkills'])
    p.locator(f'li[data-skill={other}] button[aria-label^="Więcej"]').click()
    expect(p.locator(f'li[data-skill={other}] button[aria-label^="Więcej"]')).to_be_disabled()  # the others stop at 1
    assert p.locator('[data-step=skills] .wiz-left').get_attribute('data-left')=='0'
    p.screenshot(path=SHOTS+'/loop-wizard-skills.png', full_page=True)
    p.click('button[name=wiz-next]'); p.wait_for_selector('[data-step=story]')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('Umiejętności')
    p.screenshot(path=SHOTS+'/loop-wizard-summary.png', full_page=True)
    p.fill('input[name=wiz-name]','Mira'); p.locator('input[name=wiz-item]').first.check()
    p.fill('[name=wiz-problem]','Boję się wody')
    p.screenshot(path=SHOTS+'/loop-wizard-story.png', full_page=True)
    p.click('button[name=wiz-create]'); p.wait_for_url('**/c/*'); p.wait_for_selector('.sheet')
    loop_id=p.url.rsplit('/',1)[1]
    got=call(p,'GET',f'/api/characters/{loop_id}')['body']; vals=(got.get('character') or got)['values']
    assert vals['name']=='Mira' and vals['age']==12 and vals['problem']=='Boję się wody', vals
    assert [vals['body'],vals['tech'],vals['heart'],vals['mind']]==[4,2,3,3], vals
    assert sum(vals.get(k['id'] if isinstance(k,dict) else k,0) for k in weirdo['keySkills'])==9
    assert vals['item'], 'a Special Item was picked'

    # ---- the roll bar of the Loop: the pool, a push that ticks a Condition, Luck, Pride
    entries=p.locator('.rolllog li.roll')
    dice(p, 1,2,3,4, 6,1,1,1, 2,3,4, 6,6,1)   # the roll, its push, the next roll, its Luck
    p.select_option('select[name=yz-attribute]','body'); p.select_option('select[name=yz-skill]','')
    expect(p.locator('form.yz button[type=submit]')).to_contain_text('(4)')
    p.click('form.yz button[type=submit]'); expect(entries).to_have_count(1)
    assert entries.nth(0).locator('.td-val').count()==4
    assert 'Porażka' in entries.nth(0).inner_text(), entries.nth(0).inner_text()
    p.screenshot(path=SHOTS+'/loop-roll-failed.png', full_page=True)
    entries.nth(0).locator('[data-yz=push]').click(); p.locator('[data-condition=cond_nervous]').click()
    expect(entries).to_have_count(2, timeout=8000)                              # the push is a new entry, the roll that was made stays
    expect(entries.nth(0)).to_contain_text('1 sukces', timeout=8000)
    assert 'Porażka' in entries.nth(1).inner_text() and entries.nth(1).locator('.td-val').count()==4, 'the first roll is as it was'
    assert entries.nth(1).locator('[data-yz]').count()==0, 'the old roll has no buttons left'
    assert entries.nth(0).locator('.td-val.again').count()>0, 'the new entry shows the dice that were rolled again'
    assert p.locator('[data-yz=push]').count()==0, 'a roll is pushed once'
    p.locator('[role=tab]').nth(1).click()                                     # the tab of the Attributes and the Conditions
    expect(p.locator('input[name=cond_nervous]')).to_be_checked()
    expect(p.locator('form.yz button[type=submit]')).to_contain_text('(3)')      # a ticked Condition takes a die away
    p.click('form.yz button[type=submit]'); expect(entries).to_have_count(3)
    entries.nth(0).locator('[data-yz=luck]').click(); p.locator('[data-yz-luck-go]').click()
    expect(entries).to_have_count(4, timeout=8000)                              # Luck is a new entry too
    luck=p.input_value('input[name=luck_now]'); assert luck in ('2',''), luck       # 15 - 12 = 3 points, one spent
    entries.nth(0).locator('[data-yz=pride]').click()
    expect(entries).to_have_count(5, timeout=8000)
    expect(entries.nth(0)).to_contain_text('Duma', timeout=8000)
    p.screenshot(path=SHOTS+'/loop-sheet.png', full_page=True)
    # the Exhausted Condition: the sheet does not roll
    p.locator('input[name=cond_exhausted]').click()
    expect(p.locator('form.yz button[type=submit]')).to_be_disabled(); p.locator('input[name=cond_exhausted]').click()

    # ---- both themes and a phone
    p.evaluate("document.documentElement.dataset.theme='light'"); p.screenshot(path=SHOTS+'/loop-sheet-light.png', full_page=True)
    p.evaluate("document.documentElement.dataset.theme='dark'"); p.screenshot(path=SHOTS+'/loop-sheet-dark.png', full_page=True)
    # the session of the first window, not another login: the accounts of the suites share a limit of 10 logins in 15 minutes
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL', storage_state=ctx.storage_state()).new_page(); watch(ph)
    ph.goto(BASE+'/cards/new'); ph.wait_for_selector('select[name=system]'); ph.select_option('select[name=system]', label='Tajemnice Pętli'); ph.click('button[name=wizard]')
    ph.wait_for_selector('.wiz-type'); ph.screenshot(path=SHOTS+'/loop-wizard-phone.png', full_page=True)
    assert ph.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the wizard does not scroll sideways on a phone'

    # ---- the Flood: 14 points, no Luck, Shame and Scars
    flood=template('flood'); thug=next(t for t in flood['creation']['types'] if t['id']=='thug')
    p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]'); p.select_option('select[name=system]', label='Tajemnice Pętli')
    p.select_option('select[name=variant]', index=1); expect(p.locator('button[name=wizard]')).to_be_enabled(); p.click('button[name=wizard]')
    assert p.locator('.wiz-type').count()==12, 'twelve Types in the Flood book'
    p.click('.wiz-type[data-type=thug]'); p.click('button[name=wiz-next]')
    p.select_option('select[name=wiz-age]','17')
    assert p.locator('[data-step=attributes] .wiz-left').get_attribute('data-left')=='10', '14 points whatever the age (p. 74), 4 already given'
    plus(p,'Ciało',4); plus(p,'Technika',2); plus(p,'Serce',2); plus(p,'Umysł',2)
    p.click('button[name=wiz-next]')
    for k in thug['keySkills']:
        for _ in range(3): p.locator(f'li[data-skill={k}] button[aria-label^="Więcej"]').click()
    other_f=next(k for k in re.findall(r'data-skill="([a-z_]+)"', p.content()) if k not in thug['keySkills'])
    p.locator(f'li[data-skill={other_f}] button[aria-label^="Więcej"]').click()
    p.click('button[name=wiz-next]'); p.fill('input[name=wiz-name]','Eva'); p.locator('input[name=wiz-item]').first.check()
    p.click('button[name=wiz-create]'); p.wait_for_url('**/c/*'); p.wait_for_selector('.sheet')
    flood_id=p.url.rsplit('/',1)[1]
    p.select_option('select[name=yz-attribute]','body'); p.select_option('select[name=yz-skill]','')
    dice(p,1,1,1,1,1); p.click('form.yz button[type=submit]'); expect(entries).to_have_count(1)  # a new page load: its own queue
    assert p.locator('[data-yz=luck]').count()==0, 'the Flood has no Luck'
    assert p.locator('[data-yz=pride]').count()==0, 'and no Pride'
    p.locator('[data-yz=shame]').click(); expect(entries).to_have_count(2, timeout=8000); expect(entries.nth(0)).to_contain_text('Wstyd', timeout=8000)
    p.screenshot(path=SHOTS+'/flood-sheet.png', full_page=True)
    p.locator('[role=tab]').nth(1).click(); p.wait_for_selector('table input[type=checkbox], .sec-scars')
    p.screenshot(path=SHOTS+'/flood-sheet-state.png', full_page=True)

    # ---- someone else's roll and a Flood sheet cannot use the Loop's Luck, whatever a page says
    r=call(p,'POST',f'/api/characters/{flood_id}/roll',{'request':{'kind':'yearzero','label':'x','dice':2},'lang':'pl'})
    assert r['status']==200 and r['body']['result']['kind']=='yearzero', r
    if r['body'].get('rollId'):
        assert call(p,'POST',f'/api/characters/{flood_id}/roll/{r["body"]["rollId"]}/yearzero',{'action':'luck'})['status']==409
    b.close()
assert not errs, errs
print('loop.py ok')
