# The fan sheets of Mroczny Graal in Chromium: each can be chosen on the new-card screen, has what its printed sheet has, saves,
# and a roll on a sheet with no Wind of Corruption never says that the Wind rises. Runs after graal.py (same account), on a fresh instance.
from playwright.sync_api import sync_playwright, expect
import os
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099')
SHOTS='/tmp/chronomancer-shots'
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)

VARIANTS=['universal','pirate','potter','starwars','pokemon','ilvermorny']

with sync_playwright() as pw:
    b=pw.chromium.launch()
    p=b.new_context(viewport={'width':1300,'height':1000}, locale='pl-PL').new_page(); watch(p)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE+'/login'); p.fill('input[name=email]',USER); p.fill('input[name=password]',USER_PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')

    def create(vid):
        p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]')
        p.select_option('select[name=system]', label='Mroczny Graal')
        p.wait_for_selector(f'select[name=variant] option[value={vid}]', state='attached')
        p.select_option('select[name=variant]', value=vid); p.click('text=Utwórz pustą kartę'); p.wait_for_url('**/c/*'); p.wait_for_selector('.sheet')
    def save_done(): expect(p.locator('.sheet-bar .save')).to_have_text('Zapisano', timeout=8000)

    # the choice on the new-card screen lists all seven sheets of the system
    p.goto(BASE+'/cards/new'); p.wait_for_selector('select[name=system]'); p.select_option('select[name=system]', label='Mroczny Graal')
    p.wait_for_selector('select[name=variant] option[value=pirate]', state='attached')
    assert p.locator('select[name=variant] option').count()==7, p.locator('select[name=variant] option').all_inner_texts()

    # universal: the player names the Archetypes, and the name is the name of the roll
    create('universal')
    p.fill('input[name=a1_name]','Szermierz'); p.fill('input[name=a1]','2'); p.fill('input[name=track_title]','Wiatr')
    assert '2' in p.locator('[data-tip=dice_total]').inner_text()
    p.locator('[data-tip=track] .dot, [data-tip=track] button').nth(1).click(); p.wait_for_timeout(200)
    assert p.locator('textarea[name^=track_levels]').count()==2
    p.locator('[data-tip=a1_now] .rollbtn').click(); p.wait_for_selector('.rolllog li.roll')
    assert p.locator('.rolllog li.roll').nth(0).locator('.roll-label').inner_text()=='Szermierz'
    save_done(); p.screenshot(path=SHOTS+'/graal-universal.png', full_page=True)

    # pirate: the ship on a tab of its own, luck of three boxes and experience of four
    create('pirate')
    assert 'Statek' in p.locator('[role=tab]').all_inner_texts()
    p.fill('input[name=captain]','2')
    p.locator('[data-tip=devil_luck] .dot, [data-tip=devil_luck] button').nth(1).click(); p.wait_for_timeout(200)
    p.click('[role=tab]:has-text("Statek")'); p.fill('input[name=ship_name]','Czarna Perła'); p.fill('input[name=hull]','4')
    p.screenshot(path=SHOTS+'/graal-pirate-ship.png', full_page=True)
    p.click('[role=tab]:has-text("Postać")'); p.screenshot(path=SHOTS+'/graal-pirate.png', full_page=True)
    save_done()
    p.reload(); p.wait_for_selector('.sheet'); p.click('[role=tab]:has-text("Statek")'); assert p.input_value('input[name=ship_name]')=='Czarna Perła'

    # the sheets with the Karma of the printed sheet (no rules): the circles are there and are kept
    for vid,first in (('potter','gryffindor'),('starwars','jedi')):
        create(vid)
        p.fill(f'input[name={first}]','3')
        p.locator('[data-tip=karma] .dot, [data-tip=karma] button').nth(4).click(); p.wait_for_timeout(200)
        p.locator('[data-tip=flaw_level] .dot, [data-tip=flaw_level] button').nth(0).click(); p.wait_for_timeout(200)
        assert p.locator('textarea[name^=flaw_levels]').count()==1
        assert p.locator('[data-tip=wind]').count()==0, 'no Wind box on this sheet'
        save_done(); p.screenshot(path=SHOTS+f'/graal-{vid}.png', full_page=True)

    # pokemon: no Taint and no Wind; badges, six slots, a backpack and a pokédex on their own tabs. A roll with a Doom on a Graal die does not talk about the Wind.
    create('pokemon')
    assert p.locator('[data-tip=flaw_level]').count()==0 and p.locator('[data-tip=wind]').count()==0
    tabs=p.locator('[role=tab]').all_inner_texts(); assert 'Pokémony' in tabs, tabs
    p.fill('input[name=trainer]','1'); p.fill('input[name=age]','10')
    p.click('[role=tab]:has-text("Pokémony")')
    for n in range(8): p.click('button:has-text("Dodaj wiersz")')
    assert p.locator('.t-pokemon_team tbody tr').count()==8, 'no limit of six'
    row0=p.locator('.t-pokemon_team tbody tr').nth(0)
    row0.locator('input').nth(0).fill('Pikachu'); row0.locator('input').nth(1).fill('Elektryczny'); row0.locator('textarea').fill('Dostał od Asha')
    w=[row0.locator(sel).bounding_box()['width'] for sel in ('input >> nth=0','input >> nth=1','textarea')]
    assert abs(w[0]-w[1])<4 and 1.8<w[2]/w[0]<2.2, ('Pokemon 25%, Type 25%, Description 50%', w)
    p.click('[role=tab]:has-text("Postać")')
    p.evaluate("window.__queue=[3,2,0]")  # Test die 4, Archetype die 3, Graal die 1: a Doom on a Graal die with no 6
    p.click('.graalbar button[aria-label="Jedna kość Graala więcej"]'); p.locator('[data-tip=trainer_now] .rollbtn').click(); p.wait_for_selector('.rolllog li.roll')
    entry=p.locator('.rolllog li.roll').nth(0); expect(entry.locator('.td-val.lo')).to_have_count(1)
    assert entry.locator('.td-wind').count()==0 and entry.locator('[data-wind-raise]').count()==0, 'no Wind on this sheet: nothing rises'
    save_done(); p.screenshot(path=SHOTS+'/graal-pokemon.png', full_page=True)
    p.click('[role=tab]:has-text("Pokémony")'); p.screenshot(path=SHOTS+'/graal-pokemon-team.png', full_page=True)

    # ilvermorny: nine States, two with two circles
    create('ilvermorny')
    assert p.locator('input[name^=st_]').count()==0, 'no checkbox among the States: all are circles'
    nb=p.locator('[data-tip=st_tired] .dots-label').bounding_box(); db=p.locator('[data-tip=st_tired] .dot').first.bounding_box()
    assert db['x']<nb['x'], 'the circle stands to the left of the name'
    assert all(p.locator(f'[data-tip=st_{k}]').count()==1 for k in ('tired','wounded','cursed','charmed','rage','jealous','scared','dazed','out'))
    assert p.locator('[data-tip=trait_other], input[name=trait_other]').count()>=1 and 'Plusy' in p.inner_text('body') and 'Minusy' in p.inner_text('body')
    p.locator('[data-tip=st_tired] .dot, [data-tip=st_tired] button').nth(0).click()
    p.locator('[data-tip=st_wounded] .dot, [data-tip=st_wounded] button').nth(1).click(); p.wait_for_timeout(200)
    p.fill('input[name=obscurus]','1'); save_done()
    p.screenshot(path=SHOTS+'/graal-ilvermorny.png', full_page=True)
    p.goto(BASE+'/c/'+p.url.rsplit('/',1)[1]+'/print'); p.wait_for_selector('.p-page'); assert 'Zmęczony' in p.inner_text('body')

    print('graal variants e2e OK; errors:', errs); assert errs==[], errs
    b.close()
