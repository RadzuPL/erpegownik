# Fallout 2D20 in Chromium: the creation wizard of the human sheet (an origin that locks a specialisation, attributes by points and as a ready set, the
# skill points, a perk behind its requirement, a kit with choices and rolled amounts), the sheet it makes, the roll bar (a test of 2D20, combat dice, a
# reroll paid with Luck), the robot's wizard and sheet, both themes and a phone. A new account only, made by the administrator whose session news.py saved.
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


def left(page):
    return int(page.locator('[data-left]').first.get_attribute('data-left'))


def no_side_scroll(page):
    wide = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    assert wide <= 0, f'{page.url}: {wide}px wider than the window'


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'gracz-fo@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1560, 'height': 1000}, locale='pl-PL')
    ctx.set_default_timeout(10000)
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'gracz-fo@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    more = lambda row: p.locator(f'{row} button[aria-label^="Więcej"]')
    less = lambda row: p.locator(f'{row} button[aria-label^="Mniej"]')
    nxt = p.locator('button[name=wiz-next]')

    def values(card):
        return call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']

    def created():
        p.click('button[name=wiz-create]'); p.wait_for_selector('.sheet', timeout=15000)
        return p.url.split('/c/')[1].split('/')[0].split('?')[0]

    # ---- 1. name and origin
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Fallout 2D20')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    p.fill('[name=wiz-name]', 'Ada Test')
    expect(nxt).to_be_disabled()                                   # no origin yet
    p.locator('[data-origin=survivor] input').check()
    expect(nxt).to_be_disabled()                                   # a survivor picks traits
    p.locator('[data-trait] input').nth(0).check(); p.locator('[data-trait] input').nth(1).check()
    expect(p.locator('[data-trait] input').nth(2)).to_be_disabled()
    expect(nxt).to_be_enabled()
    p.screenshot(path=OUT + '/fo-wizard-origin.png', full_page=True)
    p.locator('[data-origin=super_mutant] input').check(); nxt.click()
    p.wait_for_selector('[data-step=attributes]')
    expect(p.locator('[data-attribute=strength]')).to_contain_text('7')   # 5 + 2 of the origin
    p.locator('.wizard button.btn.ghost').last.click()
    p.locator('[data-origin=vault_ghoul] input').check(); nxt.click()

    # ---- 2. attributes: five points over the 5s, or a ready set
    p.wait_for_selector('[data-step=attributes]')
    assert left(p) == 5
    less('[data-attribute=charisma]').click()
    assert left(p) == 6
    expect(less('[data-attribute=charisma]')).to_be_disabled()      # 4 is the least (p. 48)
    p.click('button[name=wiz-array-0]'); expect(nxt).to_be_enabled()
    p.click('button[name=wiz-by-points]')
    for _ in range(3): more('[data-attribute=agility]').click()
    more('[data-attribute=strength]').click(); more('[data-attribute=endurance]').click()
    expect(more('[data-attribute=luck]')).to_be_disabled()
    p.screenshot(path=OUT + '/fo-wizard-attributes.png', full_page=True)
    nxt.click()

    # ---- 3. skills: three specialisations and the one of the origin, 9 + Intelligence points
    p.wait_for_selector('[data-step=skills]')
    expect(p.locator('[name=wiz-spec-survival]')).to_be_checked(); expect(p.locator('[name=wiz-spec-survival]')).to_be_disabled()
    assert left(p) == 14
    for s in ('small_guns', 'sneak', 'melee'): p.locator(f'[name=wiz-spec-{s}]').check()
    expect(p.locator('[name=wiz-spec-barter]')).to_be_disabled()
    expect(p.locator('[data-skill=small_guns]')).to_contain_text('PS 10')   # Agility 8 + 2
    more('[data-skill=small_guns]').click()
    expect(more('[data-skill=small_guns]')).to_be_disabled()        # 3 at most for a new character
    more('[data-skill=sneak]').click(); more('[data-skill=melee]').click(); more('[data-skill=survival]').click()
    for s in ('repair', 'athletics', 'medicine'):
        for _ in range(3): more(f'[data-skill={s}]').click()
    more('[data-skill=lockpick]').click()
    assert left(p) == 0
    p.screenshot(path=OUT + '/fo-wizard-skills.png', full_page=True)
    nxt.click()

    # ---- 4. a perk whose requirement is met
    p.wait_for_selector('[data-step=perk]')
    expect(nxt).to_be_disabled()
    assert p.locator('[data-perk]').count() > 10
    p.locator('[data-perk] input').first.check()
    p.screenshot(path=OUT + '/fo-wizard-perk.png', full_page=True)
    nxt.click()

    # ---- 5. the kit, its amounts
    p.wait_for_selector('[data-step=gear]')
    assert p.locator('[data-kit]').count() == 2                     # a vault ghoul has the two vault kits
    p.locator('[data-kit=vault_security] input').check()
    for box in p.locator('[data-choice]').all(): box.locator('input').first.check()
    expect(p.locator('button[name=wiz-create]')).to_be_disabled()   # amounts not rolled
    p.click('button[name=wiz-amounts]')
    expect(p.locator('button[name=wiz-create]')).to_be_enabled()
    p.screenshot(path=OUT + '/fo-wizard-gear.png', full_page=True)
    card = created()
    v = values(card)
    assert v['name'] == 'Ada Test' and v['agility'] == 8 and v['charisma'] == 5 and v['strength'] == 6, v
    assert v['small_guns'] == 3 and v['small_guns_spec'] is True and v['repair'] == 3 and not v.get('repair_spec'), v
    assert len(v['weapons']) >= 2 and len(v['perks']) == 1 and v['ammo'][0]['ammo_count'] >= 8, v

    # ---- the sheet
    p.wait_for_selector('.rating-row')
    expect(p.locator('output[name=small_guns_tn], [data-rating=small_guns] output').first).to_have_text('11')
    p.screenshot(path=OUT + '/fo-sheet-dark.png', full_page=True)
    p.evaluate("document.documentElement.setAttribute('data-theme','light')")
    p.screenshot(path=OUT + '/fo-sheet-light.png', full_page=True)
    p.evaluate("document.documentElement.removeAttribute('data-theme')")
    for tab, shot in (('Walka', 'combat'), ('Ekwipunek', 'gear'), ('Profity', 'perks')):
        p.locator('[role=tab]', has_text=tab).first.click(); p.wait_for_timeout(200)
        p.screenshot(path=OUT + f'/fo-sheet-{shot}.png', full_page=True)

    # ---- the roll bar: a test from the list of skills, then the damage of a weapon, then a die again for a point of Luck
    p.locator('[role=tab]').first.click(); p.wait_for_selector('.rating-row')
    p.locator('[data-rating=small_guns] .pick').click()
    expect(p.locator('[name=fo-skill]')).to_have_value('small_guns'); expect(p.locator('[name=fo-attribute]')).to_have_value('agility')
    expect(p.locator('[data-fo-target]')).to_have_attribute('data-fo-target', '11')
    p.click('button[name=fo-roll]'); p.wait_for_selector('.roll-fo')
    first = p.locator('.rolllog > li').first
    assert first.locator('[data-fo-die]').count() == 2
    luck = values(card).get('luck_now')
    first.locator('[data-fo-die]').first.click()
    first.locator('[data-fo-reroll=luck]').click()
    expect(p.locator('.rolllog > li')).to_have_count(2)
    p.wait_for_timeout(1800)
    assert values(card)['luck_now'] == (5 if luck is None else luck) - 1, (luck, values(card).get('luck_now'))
    p.locator('[name=fo-weapon]').select_option(index=1)
    if p.locator('button[name=fo-locate]').get_attribute('aria-pressed') != 'true': p.click('button[name=fo-locate]')
    p.click('button[name=fo-damage]')
    expect(p.locator('.rolllog > li')).to_have_count(3)
    p.screenshot(path=OUT + '/fo-rolls.png', full_page=True)

    # ---- the robot
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Fallout 2D20')
    p.select_option('select[name=variant]', index=1)
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    assert p.locator('[data-origin]').count() == 0                  # one origin: nothing to pick
    p.fill('[name=wiz-name]', 'Zgrzyt'); nxt.click()
    p.wait_for_selector('[data-step=attributes]'); p.click('button[name=wiz-array-1]'); nxt.click()
    p.wait_for_selector('[data-step=skills]')
    i = 0
    boxes = p.locator('[name^=wiz-spec-]:enabled:not(:checked)')
    while boxes.count(): boxes.first.check()
    while left(p) > 0: p.locator('[data-skill] button[aria-label^="Więcej"]:enabled').first.click()
    nxt.click(); p.wait_for_selector('[data-step=perk]'); p.locator('[data-perk] input').first.check(); nxt.click()
    p.wait_for_selector('[data-step=gear]'); p.locator('[data-kit=gutsy] input').check()
    for box in p.locator('[data-choice]').all(): box.locator('input').first.check()
    if p.locator('button[name=wiz-amounts]').count(): p.click('button[name=wiz-amounts]')
    p.screenshot(path=OUT + '/fo-robot-wizard-gear.png', full_page=True)
    robot = created(); p.wait_for_selector('.rating-row')
    assert values(robot)['name'] == 'Zgrzyt'
    p.screenshot(path=OUT + '/fo-robot-sheet.png', full_page=True)
    p.locator('[role=tab]', has_text='Walka').first.click(); p.wait_for_timeout(200)
    p.screenshot(path=OUT + '/fo-robot-combat.png', full_page=True)

    # ---- print, and a phone
    p.goto(BASE + f'/c/{card}/print'); p.wait_for_timeout(1200)
    p.screenshot(path=OUT + '/fo-print.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844})
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('[role=tab]')
    for i, tab in enumerate(p.locator('[role=tab]').all()):
        tab.click(); p.wait_for_timeout(200); no_side_scroll(p)
        p.screenshot(path=OUT + f'/fo-phone-{i}.png', full_page=True)

    assert not errors, errors
    print('fallout ok')
    browser.close()
