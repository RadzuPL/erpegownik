# The Mage sheet, template version 6: the health levels on the first tab (a click goes round / X *), the count and the wound penalty under them,
# the extras of an ordinary roll (wounds, Willpower, a condition), and the roll of magic: Arete as the pool, the Spheres picked, vulgar magic,
# Quintessence spent, the difficulty worked out, the warning about a missing focus, Quintessence and Paradox moved on the sheet after the roll.
# The dice of the page are scripted. New account only.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-6'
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
    # the page draws after the session is checked: wait for one or the other, or a saved session looks like none
    adm.wait_for_selector('.nav, input[name=email]')
    if adm.locator('.nav').count() == 0:
        adm.fill('input[name=email]', os.environ['CHRONO_EMAIL']); adm.fill('input[name=password]', os.environ['CHRONO_PASSWORD'])
        adm.click('button[type=submit]')
    adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'mag@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'mag@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    card = call(p, 'POST', '/api/characters', {'templateId': 'mage-handbook'})['body']['character']['id']
    values = {
        'name': 'Rayan Morgan (kopia testowa)', 'arete': 3, 'sph_forces': 3, 'sph_matter': 2, 'quintessence': 3, 'paradox': 1, 'willpower': 5,
        'wits': 3, 't_alertness': 2, 'health': [2, 2], 'xp_total': 115, 'xp_spent': 93,
        'foci_list': [{'focus_sphere': 'forces', 'focus_item': 'Zapalniczka Zippo'}],
        'conditions': [{'cond_name': 'Guz po Paradoksie', 'cond_mod': 1, 'cond_when': 'skupienie'}],
        'merits': [{'merit_name': 'Szczęście', 'merit_uses': 3, 'merit_uses_used': 2}, {'merit_name': 'Zdrowy Rozsądek'}],
        'nature': 'Wizjoner',
    }
    r = call(p, 'PUT', f'/api/characters/{card}', {'values': values}); assert r['status'] == 200, r
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('.rollbar')

    # the first tab has the health track next to Willpower and Quintessence
    track = p.locator('[data-health=health]')
    expect(track).to_be_visible()
    expect(track.locator('.health-count')).to_have_text('Obrażenia: 2 / 7')
    expect(track.locator('.health-box').nth(0)).to_have_text('X')
    expect(track).to_contain_text('kara −1 kości')
    track.locator('.health-box').nth(2).click()
    expect(track.locator('.health-box').nth(2)).to_have_text('/')
    track.locator('.health-box').nth(2).click()
    track.locator('.health-box').nth(2).click()
    expect(track.locator('.health-box').nth(2)).to_have_text('*')
    expect(track.locator('.health-count')).to_have_text('Obrażenia: 3 / 7')
    track.locator('.health-box').nth(2).click(button='right')
    expect(track.locator('.health-box').nth(2)).to_have_text('')
    # the last level (Zmasakrowany): the roll bar warns, but the roll is still allowed
    track.locator('.health-box').nth(6).click()
    expect(p.locator('.rollbar')).to_contain_text('niezdolna do działania')
    track.locator('.health-box').nth(6).click(button='right')
    expect(p.locator('.rollbar')).not_to_contain_text('niezdolna do działania')
    p.screenshot(path=OUT + '/120-mage-vitals.png', full_page=True)

    # an ordinary roll: the wound chip is on by itself, the condition is offered and changes the difficulty
    expect(p.locator('button[name=pool-wounds]')).to_have_attribute('aria-pressed', 'true')
    p.locator('button[name=pool-condition]').click()
    expect(p.locator('.pool')).to_contain_text('Ze stanami ST wynosi 7')
    p.locator('button[name=pool-condition]').click()

    # the roll of magic: Forces 3 and Matter 2, vulgar, 2 Quintessence: difficulty 3 + 4 - 2 = 5; pool Arete 3 minus 1 for wounds
    p.locator('button[name=mode-magic]').click()
    p.locator('button[data-sphere=sph_forces]').click()
    p.locator('button[data-sphere=sph_matter]').click()
    p.locator('button[name=magic-vulgar]').click()
    p.select_option('select[name=magic-quintessence]', '2')
    expect(p.locator('[data-magic-difficulty]')).to_have_attribute('data-magic-difficulty', '5')
    expect(p.locator('[data-no-focus]')).to_contain_text('Materia')
    p.screenshot(path=OUT + '/121-mage-magic-bar.png', full_page=True)
    p.evaluate('window.__queue=[5,9]')  # a 6 and a 10
    p.locator('form[data-magic] button[type=submit]').click()
    first = p.locator('.rolllog > li').first
    expect(first).to_contain_text('2 sukcesy')
    expect(first).to_contain_text('magia wulgarna: Materia, Siły')
    expect(first).to_contain_text('Kwintesencja −2')
    expect(first).to_contain_text('rany −1')
    # Quintessence 3 - 2 = 1, Paradox 1 + 1 for vulgar magic = 2
    p.wait_for_timeout(1500)
    saved = call(p, 'GET', f'/api/characters/{card}')['body']
    vals = saved['character']['values'] if 'character' in saved else saved['values']
    assert vals.get('quintessence') == 1 and vals.get('paradox') == 2, vals
    p.screenshot(path=OUT + '/122-mage-magic-rolled.png', full_page=True)

    # Initiative from the button of the traits: Wits 3 + Alertness 2, minus 1 for wounds, against the difficulty of the sheet (4)
    p.locator('button[name=mode-traits]').click()
    init = p.locator('button[name=preset-initiative]')
    expect(init).to_contain_text('(4, ST 4)')
    init.click()
    first = p.locator('.rolllog > li').first
    expect(first).to_contain_text('Inicjatywa: Spryt + Czujność')
    expect(first).to_contain_text('ST 4')

    # a click on Arete rolls Arete alone, a click on Willpower the permanent Willpower alone (no ability)
    p.locator('[data-tip=arete] button.pick').click()
    expect(p.locator('select[name=pool-attribute]')).to_have_value('arete')
    expect(p.locator('select[name=pool-ability]')).to_be_disabled()
    p.evaluate('window.__queue=[9,9,9]')
    p.locator('.pool button[type=submit]').click()
    first = p.locator('.rolllog > li').first
    expect(first).to_contain_text('Arete')
    p.locator('[data-tip=willpower] button.pick').click()
    expect(p.locator('select[name=pool-attribute]')).to_have_value('willpower')
    p.locator('.pool button[type=submit]').click()
    expect(p.locator('.rolllog > li').first).to_contain_text('Siła Woli')

    # the same in the light theme and on a phone
    p.evaluate("document.documentElement.dataset.theme='light'"); p.wait_for_timeout(200)
    p.screenshot(path=OUT + '/123-mage-light.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/124-mage-phone.png', full_page=True)
    p.set_viewport_size({'width': 1280, 'height': 900})

    # the magic tab: foci per Sphere, talismans, the settings of the roll; the merits reset their uses
    p.locator('.sec-nav [role=tab]', has_text='Magia').click()
    expect(p.locator('text=Rekwizyty').first).to_be_visible()
    p.screenshot(path=OUT + '/125-mage-magic-tab.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Atrybuty i Zdolności').click()
    expect(p.locator('text=Specjalizacje').first).to_be_visible()
    # the experience calculator: Wits 3 -> 4 costs 12 (Attributes x4); buying raises Wits and the experience spent (93 -> 105)
    p.select_option('select[name=xp-trait]', 'wits')
    expect(p.locator('[data-xp-price]')).to_have_attribute('data-xp-price', '12')
    p.locator('button[name=xp-buy]').click()
    expect(p.locator('input[name=xp_spent]')).to_have_value('105')
    expect(p.locator('[data-xp-price]')).to_have_attribute('data-xp-price', '16')
    # a new Sphere costs 10
    p.select_option('select[name=xp-trait]', 'sph_mind')
    expect(p.locator('[data-xp-price]')).to_have_attribute('data-xp-price', '10')
    # the Backgrounds offer the handbook's names
    p.locator('.t-backgrounds').locator('xpath=ancestor::div[contains(@class,"tbl")]').get_by_role('button', name='Dodaj', exact=True).click()
    expect(p.locator('datalist#dl-backgrounds-bg_name option')).to_have_count(14)
    p.screenshot(path=OUT + '/126-mage-traits-tab.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Możliwości magiczne').click()
    p.screenshot(path=OUT + '/127-mage-spells-tab.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Historia i cechy').click()
    expect(p.locator('text=Natura: opis').first).to_be_visible()
    p.screenshot(path=OUT + '/128-mage-story-tab.png', full_page=True)
    # the names of Nature and Demeanor stand above their descriptions and are the same values as in the details
    expect(p.locator('input[name=nature_name]')).to_have_value('Wizjoner')
    p.fill('input[name=demeanor_name]', 'Gbur')
    opts = p.locator('datalist#dl-demeanor_name option')
    expect(opts).to_have_count(20)
    # the uses of a merit: the row keeps its width whatever the number, the number stops at 12, the wheel does not change it, × stays
    name_cell = p.locator('input[name=merits_1_merit_name]')
    uses = p.locator('input[name=merits_1_merit_uses]')
    w0 = name_cell.bounding_box()['width']
    uses.fill('4'); p.wait_for_timeout(100)
    w4 = name_cell.bounding_box()['width']
    uses.fill('12'); p.wait_for_timeout(100)
    w12 = name_cell.bounding_box()['width']
    assert abs(w0 - w4) < 1 and abs(w0 - w12) < 1, (w0, w4, w12)
    uses.fill('15')
    expect(uses).to_have_value('12')
    uses.focus(); uses.hover(); p.mouse.wheel(0, -300); p.wait_for_timeout(100)
    expect(uses).to_have_value('12')
    rm = p.locator('.t-merits td.rm button').nth(1)
    assert rm.is_visible(), 'the button that deletes a row stays in view'
    p.screenshot(path=OUT + '/128-mage-story-tab.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Postać').click()
    expect(p.locator('input[name=demeanor]')).to_have_value('Gbur')
    p.locator('.sec-nav [role=tab]', has_text='Historia i cechy').click()
    reset = p.locator('button[name=merits-merit_uses-reset]')
    expect(reset).to_be_enabled()
    reset.click()
    expect(reset).to_be_disabled()

    bad = [e for e in errors if 'status of 4' not in e]
    assert not bad, bad
    browser.close()
print('mage ok')
