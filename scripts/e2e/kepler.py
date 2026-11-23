# Kepler in Chromium: the creation wizard (an archetype with places for its extra skills, traits that exclude each other, the free points with the level
# cap, an extra skill bought into a place, the equipment) and the sheet it makes (levels as dots, Initiative worked out, the Pain Threshold of a trait,
# no sideways scroll on a phone, both themes). A new account only, made by the administrator whose session news.py saved.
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


def lit(page, field):
    return page.locator(f'[data-dots={field}] .dot.on').count()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'gracz-kepler@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1300, 'height': 1000}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'gracz-kepler@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')

    # ---- the wizard
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Kepler')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()
    p.fill('[name=wiz-name]', 'Ada Test')
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()   # no archetype yet
    p.click('[data-type=pilot]')
    expect(p.locator('[data-extra-places] li')).to_have_count(2)   # Pilotaż and Pilotaż Kosmos have no line on the sheet
    assert p.input_value('[name=wiz-slot-piloting]') == '0' and p.input_value('[name=wiz-slot-space_piloting]') == '1'
    # two skills cannot share a place: the one the other has is not offered
    expect(p.locator('[name=wiz-slot-piloting] option[value="1"]')).to_be_disabled()
    p.screenshot(path=OUT + '/kepler-wizard-archetype.png', full_page=True)
    p.click('button[name=wiz-next]')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('Ada Test')
    expect(p.locator('[data-wiz-summary]')).to_contain_text('Pilot')

    # traits: three at most, and the ones of a group replace each other
    p.wait_for_selector('[data-trait]')
    p.click('[data-trait=authority]')
    expect(p.locator('[data-trait=empathy]')).to_be_disabled(); expect(p.locator('[data-trait=wit]')).to_be_disabled()
    p.click('[data-trait=tough]'); expect(p.locator('[data-trait=inner_armour]')).to_be_disabled()
    p.click('[data-trait=lucky]')
    assert p.locator('[data-left]').first.get_attribute('data-left') == '0'
    expect(p.locator('[data-trait=reflex]')).to_be_disabled()   # the fourth is not offered
    p.click('[data-trait=authority]')                            # taken back: its group is free again, the limit is not reached
    expect(p.locator('[data-trait=empathy]')).to_be_enabled()
    p.click('[data-trait=authority]')
    p.screenshot(path=OUT + '/kepler-wizard-traits.png', full_page=True)
    p.click('button[name=wiz-next]')

    # free points: four, nothing above level 4, an extra skill bought into a place costs one
    p.wait_for_selector('[data-extras]')
    assert p.locator('[data-left]').first.get_attribute('data-left') == '4'
    sk_name = {'strength': 'Siła', 'perception': 'Spostrzegawczość', 'unarmed': 'Walka Wręcz', 'short_arms': 'Broń Krótka', 'law': 'Prawo'}
    dot = lambda sk, k: p.locator(f'[data-skill={sk}] button[aria-label="{sk_name[sk]}: {k}"]')
    level = lambda sk: int(p.locator(f'li[data-skill={sk}]').get_attribute('data-level'))
    # Strength is 3 (the pilot does not raise it): the three printed dots are fixed, one point makes 4, a fifth dot is refused
    dot('strength', 1).click(force=True); dot('strength', 3).click(force=True)
    assert level('strength') == 3 and dot('strength', 3).get_attribute('data-locked') == 'true'
    dot('strength', 4).click(); assert level('strength') == 4
    expect(dot('strength', 5)).to_be_disabled()
    dot('strength', 4).click(); assert level('strength') == 3            # the bought dot can be taken back, the printed ones cannot
    # Perception is raised by the pilot (3 + 1 = 4): its fourth dot is the archetype's, so it is fixed too
    assert level('perception') == 4 and dot('perception', 4).get_attribute('data-locked') == 'true'
    dot('perception', 4).click(force=True); assert level('perception') == 4
    dot('unarmed', 3).click(); dot('short_arms', 3).click()
    p.select_option('[name=wiz-extra-add]', label='Prawo')
    assert p.input_value('[name=wiz-slot-law]') == '2'          # the first place that was free
    assert p.locator('[data-left]').first.get_attribute('data-left') == '1'   # 2 points and the price of the extra skill
    assert level('law') == 2                                           # the third place prints two dots (the pilot's own extras took the first two)
    dot('law', 3).click(); assert level('law') == 3
    assert p.locator('[data-left]').first.get_attribute('data-left') == '0'
    expect(dot('unarmed', 4)).to_be_disabled()                     # nothing left
    p.screenshot(path=OUT + '/kepler-wizard-points.png', full_page=True)
    p.click('button[name=wiz-next]')

    # equipment
    p.wait_for_selector('[name=wiz-kit]')
    p.select_option('[name=wiz-firearm]', index=1)
    assert 'Skafander' in p.input_value('[name=wiz-kit]') and 'dron' in p.input_value('[name=wiz-kit]').lower()
    p.screenshot(path=OUT + '/kepler-wizard-gear.png', full_page=True)
    p.click('button[name=wiz-create]'); p.wait_for_selector('.sheet', timeout=15000)
    card = p.url.split('/c/')[1].split('/')[0].split('?')[0]
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']
    assert v['name'] == 'Ada Test' and v['archetype'] == 'Pilot' and v['credits'] == 1000, v
    assert v['pain_mod'] == 1 and v['vitality_mod'] == 1, v             # the Tough trait
    assert v['unarmed'] == 3 and v['short_arms'] == 3 and v['perception'] == 4 and v['software'] == 3, v
    assert v.get('strength') is None and v.get('agility') is None, v    # the printed level is not stored
    assert v['extra1_name'] == 'Pilotaż' and v['extra1'] == 4, v         # the place printed 3, plus the archetype
    assert v['extra2_name'] == 'Pilotaż Kosmos' and v['extra2'] == 4, v
    assert v['extra3_name'] == 'Prawo' and v['extra3'] == 3, v           # the place printed 2, plus the point
    assert [r['trait_name'] for r in v['traits']] == ['Twardziel', 'Farciarz'] or len(v['traits']) == 3, v['traits']
    assert {r['trait_name'] for r in v['traits']} == {'Autorytet', 'Twardziel', 'Farciarz'} and all(r.get('trait_effect') for r in v['traits']), v['traits']
    assert [r['weapon_name'] for r in v['weapons']] == ['Nóż', 'Strzelba'], v['weapons']
    assert v.get('vitality') is None and v.get('willpower') is None, v   # the current ones follow the maximum until typed

    # ---- the sheet
    p.wait_for_selector('[data-tip=initiative]')
    expect(p.locator('[data-tip=initiative]')).to_contain_text('7')       # Perception 4 + Agility 3
    expect(p.locator('input[name=vitality_max]')).to_have_attribute('placeholder', '4')      # Endurance 3 and the +1 of Tough
    expect(p.locator('input[name=willpower_max]')).to_have_attribute('placeholder', '3')     # Will
    expect(p.locator('input[name=pain_threshold]')).to_have_attribute('placeholder', '4')
    expect(p.locator('input[name=vitality]')).to_have_attribute('placeholder', '4')          # follows the maximum until something is typed
    p.fill('input[name=vitality]', '2')                                   # lost in play
    p.wait_for_timeout(1800)
    assert call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']['vitality'] == 2
    p.locator('[role=tab]', has_text='Umiejętności').first.click(); p.wait_for_selector('[data-dots=strength]')
    assert lit(p, 'strength') == 3 and lit(p, 'perception') == 4 and lit(p, 'unarmed') == 3, (lit(p, 'strength'), lit(p, 'perception'), lit(p, 'unarmed'))
    assert lit(p, 'extra1') == 4 and lit(p, 'extra3') == 3
    p.screenshot(path=OUT + '/kepler-sheet-dark.png', full_page=True)
    p.evaluate("document.documentElement.setAttribute('data-theme','light')")
    p.screenshot(path=OUT + '/kepler-sheet-light.png', full_page=True)
    p.evaluate("document.documentElement.removeAttribute('data-theme')")
    for tab in ('Postać', 'Umiejętności', 'Ekwipunek'):
        p.locator('[role=tab]', has_text=tab).first.click()
        p.wait_for_timeout(200)
        p.screenshot(path=OUT + f'/kepler-tab-{tab}.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 900})
    for tab in ('Postać', 'Umiejętności', 'Ekwipunek'):
        p.locator('[role=tab]', has_text=tab).first.click()
        p.wait_for_timeout(200)
        assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f'the page scrolls sideways on a phone: {tab}'
    p.screenshot(path=OUT + '/kepler-phone.png', full_page=True)
    p.set_viewport_size({'width': 1300, 'height': 1000})

    # ---- the padlock: shut whenever the sheet is opened, so that no dot changes by a slip
    p.locator('[role=tab]', has_text='Umiejętności').first.click()
    lock = p.locator('button[name=dot-lock]')
    expect(lock).to_contain_text('zablokowane')
    p.locator('[data-dots=strength] .dot').nth(3).click()              # a new dot... refused while the padlock is shut
    assert lit(p, 'strength') == 3
    lock.click(); expect(lock).to_contain_text('odblokowane')

    # ---- the dots only go up: a printed or saved dot cannot be taken back, one added in this visit can
    p.locator('[data-dots=strength] .dot').nth(0).click()              # the first of the three printed dots
    p.locator('[data-dots=strength] .dot').nth(2).click()              # the last printed dot
    assert lit(p, 'strength') == 3
    p.locator('[data-dots=strength] .dot').nth(3).click()              # a new dot is added...
    assert lit(p, 'strength') == 4
    p.locator('[data-dots=strength] .dot').nth(3).click()              # ...and taken back in the same visit
    assert lit(p, 'strength') == 3
    assert p.locator('[data-dots=strength] .reset').count() == 0       # no way back to the printed level either
    lock.click(); expect(lock).to_contain_text('zablokowane')           # shut again: nothing moves
    p.locator('[data-dots=strength] .dot').nth(3).click()
    assert lit(p, 'strength') == 3
    # the level of a skill the wizard raised is saved: after a reload it is permanent, and the padlock is shut again
    p.reload(); p.wait_for_selector('[role=tab]'); p.locator('[role=tab]', has_text='Umiejętności').first.click(); p.wait_for_selector('[data-dots=perception]')
    expect(p.locator('button[name=dot-lock]')).to_contain_text('zablokowane')
    assert lit(p, 'perception') == 4
    p.locator('button[name=dot-lock]').click()
    p.locator('[data-dots=perception] .dot').nth(3).click()
    assert lit(p, 'perception') == 4
    p.locator('button[name=dot-lock]').click()

    # ---- the dice: a pool of d10 against the level of a skill, a reroll and a success bought with Willpower
    expect(p.locator('[data-kepler-dice]')).to_have_text('6')
    p.click('button[aria-label="Mniej kości"]'); expect(p.locator('[data-kepler-dice]')).to_have_text('5')
    p.click('button[name=kp-kind-strong]'); expect(p.locator('button[name=kp-kind-strong]')).to_have_attribute('aria-pressed', 'true')
    p.locator('[data-dots=strength] .rollbtn').click()
    p.wait_for_selector('.roll-kepler')
    assert p.locator('.roll-kepler').first.locator('[data-kepler-die]').count() == 5      # the five dice that were asked for
    assert 'Silne' in p.locator('.roll-kepler').first.inner_text()
    expect(p.locator('[data-kepler-dice]')).to_have_text('6')                              # back to the default after a roll
    expect(p.locator('button[name=kp-kind-normal]')).to_have_attribute('aria-pressed', 'true')
    p.locator('[data-dots=strength] .rollbtn').click()
    expect(p.locator('.roll-kepler')).to_have_count(2)
    first = p.locator('.roll-kepler').first
    assert first.locator('[data-kepler-die]').count() == 6
    zeros = first.locator('button.rerollable').count()
    assert zeros == first.locator('[data-kepler-die]').count() - sum(1 for t in first.locator('[data-kepler-die]').all_inner_texts() if t.strip() == '0')
    if zeros:
        first.locator('button.rerollable').first.click()                                   # a reroll is a new entry
        expect(p.locator('.roll-kepler')).to_have_count(3)
        assert 'przerzut' in p.locator('.roll-kepler').first.inner_text()
        assert p.locator('.roll-kepler').first.locator('button.rerollable').count() == 0   # one reroll in a test
    p.locator('[data-kepler-buy]').first.click()                                           # Willpower buys a success
    expect(p.locator('.roll-kepler').first).to_contain_text('Siła Woli: +1')
    p.screenshot(path=OUT + '/kepler-rolls.png', full_page=True)
    p.locator('[role=tab]', has_text='Postać').first.click()
    expect(p.locator('input[name=willpower]')).to_have_value('2')                          # a point of Willpower was spent
    p.locator('[role=tab]', has_text='Umiejętności').first.click()

    # ---- typing over a level and a derived value, and the print version
    p.locator('[role=tab]', has_text='Umiejętności').first.click()
    p.locator('button[name=dot-lock]').click()
    p.locator('[data-dots=strength] .dot').nth(4).click()
    p.wait_for_timeout(1800)
    assert call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']['strength'] == 5
    p.goto(BASE + f'/c/{card}/print'); p.wait_for_selector('.p-sheet, [class*=p-]')
    assert 'Pilotaż Kosmos' in p.inner_text('body') and 'Twardziel' in p.inner_text('body')
    p.screenshot(path=OUT + '/kepler-print.png', full_page=True)

    assert call(p, 'DELETE', f'/api/characters/{card}')['status'] in (200, 204)
    assert not errors, errors[:5]
    browser.close()
print('kepler.py OK')
