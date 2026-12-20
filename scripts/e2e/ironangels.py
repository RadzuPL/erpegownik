# Iron Angels in Chromium: the creation wizard step by step (PR, an archetype with a rolled Flaw, a specialisation with its Main Attribute, a role of
# the book and its Professional Skill, the coin for the Power Dice, the 14 and 13 points with their caps, the Auron's upgrades within PR and the GearPort),
# the sheet it makes (Resilience, armour and GearPort worked out, the professional skill's typed name), the roll bar (a skill with its Power Die and the
# Armour Die, a push that ticks a box of damage, the second push of a talent, the Defence Roll), no sideways scroll on a phone, both themes.
# A new account only, made by the administrator whose session news.py saved.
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


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'gracz-ia@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1300, 'height': 1000}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'gracz-ia@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    more = lambda row: p.locator(f'{row} button[aria-label^="Więcej"]')
    less = lambda row: p.locator(f'{row} button[aria-label^="Mniej"]')
    nxt = p.locator('button[name=wiz-next]')

    # ---- 1. PR, age, service, name
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Iron Angels')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    expect(nxt).to_be_disabled()                                   # no name yet
    p.fill('[name=wiz-name]', 'Kai Test')
    more('[data-field=pr]').click()
    expect(p.locator('[data-field=pr]')).to_contain_text('porucznik')
    for _ in range(10): more('[data-field=service]').click(force=True)
    expect(more('[data-field=service]')).to_be_disabled()           # at most 10 years (p. 26)
    p.screenshot(path=OUT + '/ia-wizard-identity.png', full_page=True)
    nxt.click()

    # ---- 2. archetype and a rolled Flaw
    p.wait_for_selector('[data-step=archetype]')
    expect(nxt).to_be_disabled()
    p.click('[data-type=messiah]')
    p.click('button[name=wiz-flaw-roll]')
    assert p.locator('input[name=wiz-flaw]:checked').count() == 1
    p.locator('input[name=wiz-flaw]').nth(1).check()               # picked instead of rolled
    p.screenshot(path=OUT + '/ia-wizard-archetype.png', full_page=True)
    nxt.click()

    # ---- 3. specialisation and talent
    p.wait_for_selector('[data-step=spec]')
    p.click('[data-type=assault_operator]')
    expect(nxt).to_be_disabled()                                   # no talent yet
    p.locator('input[name=wiz-talent][value=demolisher]').check()
    nxt.click()

    # ---- 4. role: the book's three are for PR 1-2, an own one is always offered
    p.wait_for_selector('[data-step=role]')
    expect(p.locator('[data-type=angel_of_death]')).to_be_enabled()
    p.click('[data-type=own]'); p.wait_for_selector('[data-own-role]')
    expect(nxt).to_be_disabled()                                   # an own role needs its name and its skill
    p.click('[data-type=angel_of_death]')
    p.screenshot(path=OUT + '/ia-wizard-role.png', full_page=True)
    nxt.click()

    # ---- 5. story
    p.wait_for_selector('[data-step=story]')
    p.select_option('[name=wiz-turning]', index=2)
    p.fill('[name=wiz-goal]', 'Zobaczyć morze')
    p.fill('[name=wiz-rel-buddy]', 'Jax')
    nxt.click()

    # ---- 6. Power Dice and Attributes
    p.wait_for_selector('[data-step=attributes]')
    expect(nxt).to_be_disabled()                                   # no coin yet
    p.click('button[name=wiz-coin]')
    assert p.input_value('[name=wiz-power-strength]') in ('k8', 'k10') and p.input_value('[name=wiz-power-dexterity]') in ('k8', 'k10')
    p.select_option('[name=wiz-power-strength]', 'k10'); p.select_option('[name=wiz-power-dexterity]', 'k8')
    assert left(p) == 6                                            # 14 - 4 x 2
    for _ in range(3): more('[data-attribute=strength]').click()
    expect(more('[data-attribute=strength]')).to_be_disabled()     # the Main Attribute goes up to 5
    more('[data-attribute=dexterity]').click(); more('[data-attribute=intelligence]').click(); more('[data-attribute=empathy]').click()
    assert left(p) == 0
    expect(more('[data-attribute=dexterity]')).to_be_disabled()
    p.screenshot(path=OUT + '/ia-wizard-attributes.png', full_page=True)
    nxt.click()

    # ---- 7. skills: the professional one starts at 2 and counts into the 13
    p.wait_for_selector('[data-step=skills]')
    assert int(p.locator('[data-skill=int_prof]').get_attribute('data-level')) == 2
    expect(p.locator('[data-skill=int_prof]')).to_contain_text('Zmysł taktyczny')
    assert p.locator('[data-skill=str_prof]').count() == 0            # only the role's slot is shown
    assert left(p) == 11
    for _ in range(4): more('[data-skill=combat]').click()
    expect(more('[data-skill=combat]')).to_be_disabled()           # a skill of the specialisation: 4
    for _ in range(2): more('[data-skill=medicine]').click()
    expect(more('[data-skill=medicine]')).to_be_disabled()         # any other: 2
    for _ in range(4): more('[data-skill=marksmanship]').click()
    more('[data-skill=impact]').click()
    assert left(p) == 0
    expect(nxt).to_be_enabled()
    p.screenshot(path=OUT + '/ia-wizard-skills.png', full_page=True)
    nxt.click()

    # ---- 8. description
    p.wait_for_selector('[data-step=details]')
    p.fill('[name=wiz-hyperdopamine]', 'Zapach deszczu')
    p.fill('[name=wiz-birthplace]', 'Seattle')
    nxt.click()

    # ---- 9. Auron, weapons, squad
    p.wait_for_selector('[data-step=armor]')
    assert p.locator('[data-item=shadow]').get_attribute('data-count') == '1'    # the service pistol, outside the GearPort
    more('[data-upgrade=cargo]').click(); more('[data-upgrade=nanocarbon]').click()
    expect(more('[data-upgrade=powerpack]')).to_be_disabled()      # PR 2: two upgrades
    expect(more('[data-item=owl]')).to_be_disabled()                # the OWL is the combat technician's only
    for _ in range(2): more('[data-item=frag_grenade]').click()
    more('[data-item=gladius]').click()
    assert p.locator('[data-gearport]').get_attribute('data-gearport') == '3/13', p.locator('[data-gearport]').get_attribute('data-gearport')
    p.fill('[name=wiz-squad]', 'Stalowe Wilki')
    p.screenshot(path=OUT + '/ia-wizard-armor.png', full_page=True)
    p.click('button[name=wiz-create]'); p.wait_for_selector('.sheet', timeout=15000)
    card = p.url.split('/c/')[1].split('/')[0].split('?')[0]
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']
    assert v['name'] == 'Kai Test' and v['pr'] == 2 and v['rank'] == 'porucznik' and v['service_years'] == 10, v
    assert v['archetype'] == 'Mesjasz' and v['flaw'] == 'Syndrom bohatera' and v['specialization'] == 'Operator Szturmowy' and v['role'] == 'Anioł Śmierci', v
    assert v['strength'] == 5 and v['dexterity'] == 3 and v['power_str'] == 'k10' and v['power_dex'] == 'k8', v
    assert v['int_prof_name'] == 'Zmysł taktyczny' and v['int_prof'] == 2 and v['combat'] == 4 and v['impact'] == 1, v
    assert v['upg_cargo'] == 1 and v['upg_nanocarbon'] == 1 and v.get('upg_powerpack') is None, v
    assert [r['weapon_name'] for r in v['weapons']] == ['Gladius Błękitnych Enklaw', 'Pistolet służbowy Shadow', 'Granat odłamkowy ×2'], v['weapons']
    assert v['talents'][0]['talent_name'] == 'Człowiek-demolka', v['talents']
    assert v['relations'][0] == {'rel_kind': 'Kumpel', 'rel_who': 'Jax'}, v['relations']
    assert v['goal'] == 'Zobaczyć morze' and v['hyperdopamine'] == 'Zapach deszczu' and v['squad'] == 'Stalowe Wilki', v

    # ---- the sheet: derived values
    p.locator('[role=tab]', has_text='Odporność').first.click(); p.wait_for_selector('input[name=phys_res]')
    expect(p.locator('input[name=phys_res]')).to_have_attribute('placeholder', '8')    # ceil((5 + 3) / 2) + PR 2 + 2
    expect(p.locator('input[name=ment_res]')).to_have_attribute('placeholder', '3')    # ceil((3 + 3) / 2)
    p.screenshot(path=OUT + '/ia-sheet-state.png', full_page=True)
    p.locator('[role=tab]', has_text='Pancerz').first.click(); p.wait_for_selector('input[name=armor_now]')
    expect(p.locator('input[name=armor_now]')).to_have_attribute('placeholder', '8')   # 7 + NanoCarbon
    p.screenshot(path=OUT + '/ia-sheet-gear.png', full_page=True)
    p.locator('[role=tab]', has_text='Cechy').first.click(); p.wait_for_selector('[data-dots=combat]')
    expect(p.locator('input[name=int_prof_name]')).to_have_value('Zmysł taktyczny')
    p.screenshot(path=OUT + '/ia-sheet-dark.png', full_page=True)
    p.evaluate("document.documentElement.setAttribute('data-theme','light')")
    p.screenshot(path=OUT + '/ia-sheet-light.png', full_page=True)
    p.evaluate("document.documentElement.removeAttribute('data-theme')")

    # ---- the roll bar: Combat (Strength) is 5 + 4 d6, the Power Die k10 and the Armour Die k10
    p.locator('[data-dots=combat] .pick').click()
    # the selects are set after a render: wait for them instead of reading them at once
    expect(p.locator('[name=ia-skill]')).to_have_value('combat'); expect(p.locator('[name=ia-attribute]')).to_have_value('strength')
    expect(p.locator('[data-ia-pool]')).to_have_attribute('data-ia-pool', '9k6 + k10 + k10')
    p.click('button[name=ia-armor]')                                # out of the armour: no Armour Die
    expect(p.locator('[data-ia-pool]')).to_have_attribute('data-ia-pool', '9k6 + k10')
    p.click('button[name=ia-armor]')
    p.locator('[name=ia-weapon]').select_option(index=1)            # the Gladius: Base Damage 2
    expect(p.locator('[data-ia-pool]')).to_contain_text('Obrażenia Bazowe 2')
    p.locator('.ia button[type=submit]').click()
    p.wait_for_selector('.roll-ia')
    assert p.locator('.roll-ia').first.locator('[data-ia-die]').count() == 13   # 9 + Gladius +2 = 11 d6, the Power and the Armour Die
    p.locator('[data-ia-push]').first.click()                       # a push: the whole pool again, one physical damage
    expect(p.locator('.roll-ia')).to_have_count(2)
    expect(p.locator('[data-ia-push]')).to_have_count(1)            # pushed again, as often as wanted, numbered
    expect(p.locator('[data-ia-push]').first).to_contain_text('2. raz')
    p.locator('[data-ia-push]').first.click()
    expect(p.locator('.roll-ia')).to_have_count(3)
    expect(p.locator('.roll-ia').first).to_contain_text('Forsowanie nr 2')
    expect(p.locator('[data-ia-push]').first).to_contain_text('3. raz')
    # Marksmanship takes the Armour Die only with the HoloCom on (p. 32)
    p.select_option('[name=ia-attribute]', 'dexterity'); p.select_option('[name=ia-skill]', 'marksmanship')
    expect(p.locator('[data-ia-pool]')).to_have_attribute('data-ia-pool', '7k6 + k8 + k10')   # Dexterity 3 + Marksmanship 4
    p.click('button[name=ia-holocom]')
    expect(p.locator('[data-ia-pool]')).to_have_attribute('data-ia-pool', '7k6 + k8')
    p.click('button[name=ia-holocom]')
    # a Determination Point: one automatic success, the point comes off the sheet
    expect(p.locator('button[name=ia-determination]')).to_contain_text('(2)')
    p.click('button[name=ia-determination]')
    p.locator('.ia button[type=submit]').click()
    expect(p.locator('.roll-ia')).to_have_count(4)
    expect(p.locator('.roll-ia').first).to_contain_text('Punkt Determinacji')
    expect(p.locator('button[name=ia-determination]')).to_contain_text('(1)')
    # Empathy is mental: no Power Die, no Armour Die
    p.select_option('[name=ia-attribute]', 'empathy'); p.select_option('[name=ia-skill]', 'insight')
    expect(p.locator('[data-ia-pool]')).to_have_attribute('data-ia-pool', '3k6')
    # the Defence Roll: 8 Armour Points as d6 plus a k10, never pushed
    p.click('button[name=ia-defence]')
    expect(p.locator('.roll-ia')).to_have_count(5)
    assert p.locator('.roll-ia').first.locator('[data-ia-die]').count() == 9
    expect(p.locator('.roll-ia').first.locator('[data-ia-push]')).to_have_count(0)
    p.screenshot(path=OUT + '/ia-rolls.png', full_page=True)
    p.wait_for_timeout(1800)
    assert call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']['phys_dmg'] == 2   # two pushes of a Strength skill

    # ---- Critical Wounds (pp. 45-46): at the Resilience the threshold is shown; a push past it raises the threshold, not a box
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']
    v.update({'phys_dmg': 8, 'phys_crit': 4})
    assert call(p, 'PUT', f'/api/characters/{card}', {'values': v})['status'] == 200
    p.reload(); p.wait_for_selector('[role=tab]')
    p.locator('[role=tab]', has_text='Cechy').first.click(); p.wait_for_selector('[data-dots=combat]')
    expect(p.locator('[data-ia-critical=physical]')).to_contain_text('Próg 4: Obrażenia wewnętrzne')
    expect(p.locator('[data-ia-critical=mental]')).to_have_count(0)
    p.click('button[name=ia-lucky]')
    expect(p.locator('.rolllog > li').first).to_contain_text('Najniższa')
    p.locator('[data-dots=combat] .pick').click()
    p.locator('.ia button[type=submit]').click()
    expect(p.locator('.rolllog > li').first.locator('[data-ia-push]')).to_have_count(1)
    p.locator('.rolllog > li').first.locator('[data-ia-push]').click()
    expect(p.locator('[data-ia-critical=physical]')).to_contain_text('Próg 5: Krwotok')
    p.screenshot(path=OUT + '/ia-critical.png', full_page=True)
    p.wait_for_timeout(1800)
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']
    assert v['phys_dmg'] == 8 and v['phys_crit'] == 5, (v['phys_dmg'], v.get('phys_crit'))

    # ---- a sheet made without the wizard: no upgrade ticked still gives the Auron's own numbers
    blank = call(p, 'POST', '/api/characters', {'templateId': 'ironangels-character'})['body']['character']['id']
    p.goto(BASE + f'/c/{blank}'); p.wait_for_selector('[role=tab]')
    p.locator('[role=tab]', has_text='Pancerz').first.click(); p.wait_for_selector('output[name=armor_max]')
    expect(p.locator('output[name=armor_max]')).to_have_text('7')
    expect(p.locator('output[name=gearport_max]')).to_have_text('10')
    expect(p.locator('input[name=energy_max]')).to_have_attribute('placeholder', '3')
    expect(p.locator('[data-dots=energy] .dot')).to_have_count(3)
    p.screenshot(path=OUT + '/ia-blank-gear.png', full_page=True)
    p.locator('[role=tab]', has_text='Odporność').first.click(); p.wait_for_selector('[data-dots=phys_dmg]')
    p.screenshot(path=OUT + '/ia-blank-state.png', full_page=True)
    assert call(p, 'DELETE', f'/api/characters/{blank}')['status'] in (200, 204)
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('[role=tab]')

    # ---- a phone
    p.set_viewport_size({'width': 390, 'height': 900})
    for tab in ('Postać', 'Cechy', 'Odporność', 'Pancerz'):
        p.locator('[role=tab]', has_text=tab).first.click()
        p.wait_for_timeout(200)
        assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f'the page scrolls sideways on a phone: {tab}'
        p.screenshot(path=OUT + f'/ia-phone-{tab}.png', full_page=True)
    p.set_viewport_size({'width': 1300, 'height': 1000})
    # the wizard on a phone
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.set_viewport_size({'width': 390, 'height': 900})
    p.select_option('select[name=system]', label='Iron Angels'); p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    p.fill('[name=wiz-name]', 'X'); nxt.click(); p.click('[data-type=celebrity]')
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the wizard scrolls sideways on a phone'
    p.screenshot(path=OUT + '/ia-phone-wizard.png', full_page=True)

    assert call(p, 'DELETE', f'/api/characters/{card}')['status'] in (200, 204)
    assert not errors, errors[:5]
    browser.close()
print('ironangels.py OK')
