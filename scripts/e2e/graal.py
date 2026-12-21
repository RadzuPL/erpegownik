# The Mroczny Graal sheet in Chromium: it can be chosen, the five Archetypes, the Taint and the Wind of Corruption, a roll per
# Archetype with Graal dice from the bar, the log, the Wind button, the print version, and an export that is read back by an import.
# Needs a fresh instance (run.sh starts one) and runs after cards.py, whose second account it uses.
from playwright.sync_api import sync_playwright, expect
import os, json, re
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
# the account that cards.py made (the admin has used up its logins by now: the limit is 10 in 15 minutes per account)
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def call(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[method,path,body])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    p=b.new_context(viewport={'width':1300,'height':1000}, locale='pl-PL').new_page(); watch(p)
    # the dice of this page are scripted for the Wind test below: every word is a die minus 1 (the first words, the rest is real)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE+'/login'); p.fill('input[name=email]',USER); p.fill('input[name=password]',USER_PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')
    p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]')
    options=p.locator('select[name=system] option').all_inner_texts(); assert 'Mroczny Graal' in options, options
    p.select_option('select[name=system]', label='Mroczny Graal'); p.click('text=Utwórz pustą kartę'); p.wait_for_url('**/c/*'); p.wait_for_selector('.sheet')
    card_id=p.url.rsplit('/',1)[1]
    tabs=p.locator('[role=tab]').all_inner_texts(); assert tabs[:2]==['Postać','Notatki z sesji'], tabs   # the gear is on the character tab, the Archetypes in the left column
    for k,n in [('knight',3),('hunter',1),('rogue',0),('priest',0),('sorcerer',2)]: p.fill(f'input[name={k}]',str(n))
    assert p.get_attribute('input[name=knight_now]','placeholder')=='3' and p.input_value('input[name=knight_now]')==''
    p.fill('input[name=knight_now]','2'); p.fill('input[name=flaw]','Bestia')
    p.locator('[data-tip=flaw_level] .dot, [data-tip=flaw_level] button').nth(2).click(); p.wait_for_timeout(200)
    assert p.locator('textarea[name^=flaw_levels]').count()==3
    assert p.locator('textarea[name^=wind_levels]').count()==1, 'the Wind starts at 1'
    eff=p.locator('[data-level-effect="1"]'); expect(eff).to_have_count(1); assert 'ponury' in eff.inner_text() and 's. 8' in eff.inner_text(), eff.inner_text()
    assert '6' in p.locator('[data-tip=dice_total]').inner_text(), 'six dice shared out (3+1+0+0+2): ' + p.locator('[data-tip=dice_total]').inner_text()
    assert p.locator('.rollbtn').count()==5, 'a roll button at every Archetype'
    p.screenshot(path=SHOTS+'/graal-sheet.png', full_page=True)

    entries=p.locator('.rolllog li.roll'); WORDS=re.compile(r'^[1-6] – (Zagłada|Komplikacja|Mniejszy sukces|Większy sukces)$')
    head=lambda i: entries.nth(i).locator('.td-total').inner_text()+' – '+entries.nth(i).locator('.td-outcome').inner_text()
    p.locator('[data-tip=knight_now] .rollbtn').click(); p.wait_for_selector('.rolllog li.roll')
    assert WORDS.match(head(0)), head(0)
    assert 'Kość Testu + 2 z Archetypu' in entries.nth(0).locator('.roll-detail').inner_text() and entries.nth(0).locator('.td-val').count()==3
    assert entries.nth(0).locator('.roll-label').inner_text()=='Rycerz'
    for _ in range(2): p.click('.graalbar button[aria-label="Jedna kość Graala więcej"]')
    p.locator('[data-tip=hunter_now] .rollbtn').click(); expect(entries).to_have_count(2)
    assert entries.nth(0).locator('.td-val').count()==4 and entries.nth(0).locator('.td-val.grail').count()==2, 'one Archetype die, two Graal dice and the Test die'
    assert p.locator('.graalbar .stepper-value').inner_text()=='0', 'the Graal dice go back to 0 after a roll'
    p.click('.graalbar button:has-text("Sam test")'); expect(entries).to_have_count(3); assert entries.nth(0).locator('.td-val').count()==1
    p.locator('[data-tip=wind] .dot, [data-tip=wind] button').nth(5).click(); p.wait_for_timeout(200)
    p.locator('[data-tip=knight_now] .rollbtn').click(); expect(entries).to_have_count(4)
    assert 'Wiatr Spaczenia 6' in entries.nth(0).locator('.roll-detail').inner_text()

    # the Wind rises: a scripted Doom on a Graal die (Test 3, Archetype 4 and 5, Graal 1), the button raises it once
    expect(p.locator('.sheet-id .save')).to_have_text('Zapisano', timeout=8000)
    p.reload(); p.wait_for_selector('.sheet')
    p.locator('[data-tip=wind] .dot, [data-tip=wind] button').nth(2).click()
    expect(p.locator('textarea[name^=wind_levels]')).to_have_count(3)
    assert p.locator('[data-level-effect]').count()==3 and 'Skaza' in p.locator('[data-level-effect="3"]').inner_text(), 'the book\'s words above each level of the Wind'
    p.screenshot(path=SHOTS+'/graal-wind-effects.png', full_page=True)
    p.evaluate("window.__queue=[2,3,4,0,2,3,4,0]")
    p.click('.graalbar button[aria-label="Jedna kość Graala więcej"]'); p.locator('[data-tip=knight_now] .rollbtn').click()
    raise_btn=entries.nth(0).locator('[data-wind-raise]'); expect(raise_btn).to_have_count(1)
    assert 'do 4' in raise_btn.inner_text(), raise_btn.inner_text()
    raise_btn.click(); expect(p.locator('textarea[name^=wind_levels]')).to_have_count(4); expect(raise_btn).to_have_count(0)
    expect(p.locator('.sheet-id .save')).to_have_text('Zapisano', timeout=8000)

    # print version
    p.fill('textarea[name=equipment]','Miecz, tarcza, lina'); p.wait_for_timeout(2500)
    p.goto(BASE+'/c/'+card_id+'/print'); p.wait_for_selector('.p-page'); text=p.inner_text('body')
    assert 'Bestia' in text and 'Miecz' in text, text[:200]
    p.screenshot(path=SHOTS+'/graal-print.png', full_page=True)

    # export, then import through the page: a new card with the same system and values
    p.goto(BASE+'/cards'); p.wait_for_selector('input[name=import-file]', state='attached')
    exp=call(p,'GET','/api/characters/'+card_id+'/export'); assert exp['status']==200 and exp['body']['format']=='erpegownik-card', exp
    assert exp['body']['template']['id'].startswith('graal'), exp['body']['template']
    path='/tmp/graal-card.json'; open(path,'w').write(json.dumps(exp['body']))
    before=p.locator('.card-item').count()
    p.set_input_files('input[name=import-file]', path); expect(p.locator('.card-item')).to_have_count(before+1, timeout=8000)
    assert 'Mroczny Graal' in p.inner_text('.cards')
    assert not p.locator('.msg.error').count(), p.locator('.msg.error').all_inner_texts()
    print('graal e2e OK; errors:', errs); assert errs==[], errs
    b.close()
