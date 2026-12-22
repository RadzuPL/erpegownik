# The creation wizards of Mroczny Graal (the standard sheet and the universal one) and Mage: every step, the limits, and the finished sheet. New account only.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-7'
errors = []


def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)


def call(page, method, path, body=None):
    return page.evaluate(
        """async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",
        [method, path, body],
    )


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHRONO_CHROME') or None)
    state = OUT + '/admin-state.json'
    adm = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', **({'storage_state': state} if os.path.exists(state) else {})).new_page(); watch(adm)
    adm.goto(BASE + '/')
    adm.wait_for_selector('.nav, input[name=email]')
    if adm.locator('.nav').count() == 0:
        adm.fill('input[name=email]', os.environ['CHRONO_EMAIL']); adm.fill('input[name=password]', os.environ['CHRONO_PASSWORD'])
        adm.click('button[type=submit]')
    adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'kreator@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'kreator@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')

    def shot(name):
        """The open step in the light and the dark theme and on a phone."""
        for scheme in ('light', 'dark'):
            p.evaluate("(s) => document.documentElement.setAttribute('data-theme', s)", scheme)
            p.screenshot(path=f'{OUT}/wizard-{name}-{scheme}.png', full_page=True)
        p.evaluate("() => document.documentElement.setAttribute('data-theme', 'light')")
        p.set_viewport_size({'width': 390, 'height': 844})
        assert p.evaluate('document.documentElement.scrollWidth') <= 390, f'{name}: the phone page scrolls sideways'
        p.screenshot(path=f'{OUT}/wizard-{name}-phone.png', full_page=True)
        p.set_viewport_size({'width': 1280, 'height': 900})

    def start(system, variant=None):
        p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
        p.select_option('select[name=system]', label=system)
        if variant:
            p.wait_for_selector(f'select[name=variant] option[value={variant}]', state='attached')
            p.select_option('select[name=variant]', value=variant)
        expect(p.locator('button[name=wizard]')).to_be_enabled(); p.click('button[name=wizard]'); p.wait_for_selector('.wizard')

    nxt = p.locator('button[name=wiz-next]')
    make = p.locator('button[name=wiz-create]')
    plus = lambda row, n=1: [p.locator(f'{row} button').last.click() for _ in range(n)]
    def values():
        p.wait_for_url('**/c/*'); p.wait_for_selector('.sheet')
        return call(p, 'GET', '/api/characters/' + p.url.rsplit('/', 1)[1].split('?')[0])['body']['character']['values']

    # Mroczny Graal: name, six dice, a Taint, an item for every die
    start('Mroczny Graal'); expect(nxt).to_be_disabled()
    p.fill('input[name=wiz-name]', 'Gawain'); nxt.click()
    plus('[data-archetype=knight]', 3)
    expect(p.locator('[data-archetype=knight] button').last).to_be_disabled()  # at most three (p. 14)
    plus('[data-archetype=priest]', 2); expect(nxt).to_be_disabled()
    plus('[data-archetype=hunter]'); shot('graal-dice'); nxt.click()
    expect(nxt).to_be_disabled(); p.locator('[data-taint=wraith] input').click(); shot('graal-taint'); nxt.click()
    for item in ('sword', 'lance', 'lantern', 'holy_cross', 'wax_candle'): p.click(f'input[name=wiz-item-{item}]')
    expect(p.locator('input[name=wiz-item-mace]')).to_be_disabled(); expect(make).to_be_disabled()
    p.click('input[name=wiz-item-bow]'); shot('graal-gear'); make.click()
    v = values()
    assert (v['knight'], v['priest'], v['hunter'], v['flaw'], v['flaw_level']) == (3, 2, 1, 'Widmo', 1), v
    assert v['equipment'].split('\n') == ['miecz', 'lanca', 'latarnia', 'łuk', 'święty krzyż', 'woskowa świeca'], v

    # the universal sheet: own names of the Archetypes, no Taint, no lists of equipment
    start('Mroczny Graal', 'universal'); p.fill('input[name=wiz-name]', 'Ada'); nxt.click()
    p.fill('input[name=wiz-a1_name]', 'Pilotka'); plus('[data-archetype=a1]', 3); plus('[data-archetype=a2]', 3); nxt.click()
    p.locator('[data-taint=none] input').click(); make.click()
    v = values(); assert v['a1_name'] == 'Pilotka' and v['a1'] == 3 and 'flaw' not in v, v

    # Mage: the concept, 7/5/3, 13/9/5, seven Backgrounds, the Spheres and the freebie points
    start('Świat Mroku'); p.fill('input[name=wiz-name]', 'Rayan'); p.fill('input[name=wiz-nature]', 'Wizjoner'); p.fill('input[name=wiz-tradition]', 'Własna')
    expect(nxt).to_be_disabled(); p.select_option('select[name=wiz-affinity]', 'mind'); shot('mage-concept'); nxt.click()
    p.select_option('select[name=wiz-rank-mental]', '0')  # the mental group takes the first place, the physical one falls to the third
    for f, n in (('perception', 2), ('intelligence', 3), ('wits', 2), ('charisma', 2), ('manipulation', 2), ('appearance', 1), ('strength', 1), ('dexterity', 1), ('stamina', 1)): plus(f'[data-trait={f}]', n)
    shot('mage-attributes'); nxt.click()
    for f, n in (('t_alertness', 3), ('t_awareness', 3), ('t_expression', 3), ('t_dodge', 3), ('t_brawl', 1), ('s_drive', 3), ('s_meditation', 3), ('s_research', 3), ('k_occult', 3), ('k_science', 2)): plus(f'[data-trait={f}]', n)
    expect(p.locator('[data-trait=t_alertness] button').last).to_be_disabled()
    shot('mage-abilities'); nxt.click()
    for f, n in (('avatar', 3), ('library', 2), ('mentor', 2)): plus(f'[data-background={f}]', n)
    shot('mage-backgrounds'); nxt.click()
    plus('[data-sphere=sph_mind]', 1); plus('[data-sphere=sph_forces]', 2); plus('[data-sphere=sph_prime]', 2)
    assert p.locator('[data-above]').count() == 1
    p.fill('input[name=wiz-focus-sph_mind]', 'lustro'); shot('mage-spheres'); nxt.click()
    expect(make).to_be_disabled()  # a Sphere above Arete (p. 87)
    plus('[data-buy=arete]'); expect(p.locator('[data-above]')).to_have_count(0)
    plus('[data-buy=quintessence]'); plus('[data-buy=willpower]', 2)
    expect(p.locator('.wiz-left')).to_have_attribute('data-left', '8')
    shot('mage-freebies'); make.click()
    v = values()
    assert (v['intelligence'], v['arete'], v['sph_mind'], v['quintessence'], v['willpower'], v['affinity_sphere']) == (4, 2, 2, 7, 7, 'mind'), v
    assert v['backgrounds'][0]['bg_name'] == 'Avatar' and v['foci_list'][0]['focus_item'] == 'lustro', v
    p.screenshot(path=OUT + '/wizard-mage-sheet.png', full_page=True)
    browser.close()

assert not errors, errors
print('wizards ok')
