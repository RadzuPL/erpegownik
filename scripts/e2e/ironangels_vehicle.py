# Iron Angels vehicles in Chromium: the wizard (a model of p. 58, the weapon configuration of p. 58 within the Hull points: the Goliat of the book's example),
# the sheet it makes (technical data, damage boxes up to the Hull, the AI dice after a lost level, the ramming damage), the roll bar (an AI test with a
# weapon, its push with the complication die that notes a critical error, the vehicle's defence), the warnings (weapons over the Hull, a wrecked vehicle),
# no sideways scroll on a phone, both themes. A new account only, made by the administrator whose session news.py saved.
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
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'pilot-ia@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1300, 'height': 1000}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    # the dice of this page come from a queue when one is set (see CLAUDE.md: the buffer of createRng is filled once per page load)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'pilot-ia@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    more = lambda row: p.locator(f'{row} button[aria-label^="Więcej"]')
    nxt = p.locator('button[name=wiz-next]')

    # ---- 1. the model
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Iron Angels')
    p.select_option('select[name=variant]', label='Iron Angels: Karta pojazdu')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('[data-step=model]')
    expect(nxt).to_be_disabled()
    expect(p.locator('[data-type=reaper]')).to_contain_text('★')        # a SQUAD starts with a Reaper (p. 54)
    expect(p.locator('[data-type=goliath]')).to_contain_text('Kadłub 15')
    p.click('[data-type=goliath]')
    p.screenshot(path=OUT + '/iav-wizard-model.png', full_page=True)
    nxt.click()

    # ---- 2. the weapons of the example on p. 58: ANATHEMA 3 + DRAGON 2 + 4 NILFHEIM + 6 RED REDEMPTION = 15
    p.wait_for_selector('[data-step=weapons]')
    expect(p.locator('[data-item=thanatos]')).to_have_count(0)           # only the Valkiria and the Sky Crusader take it
    more('[data-item=anathema]').click(); more('[data-item=dragon]').click()
    for _ in range(4): more('[data-item=nilfheim]').click()
    for _ in range(6): more('[data-item=red_redemption]').click()
    expect(p.locator('[data-points]')).to_have_attribute('data-points', '15/15')
    expect(more('[data-item=vortex]')).to_be_disabled()                  # no point left
    p.fill('[name=wiz-squad]', 'Shadow Legion')
    expect(p.locator('button[name=wiz-create]')).to_have_text('Utwórz pojazd')
    expect(p.locator('.wizard h2')).to_have_text('Kreator pojazdu')
    p.screenshot(path=OUT + '/iav-wizard-weapons.png', full_page=True)
    p.click('button[name=wiz-create]'); p.wait_for_selector('.sheet', timeout=15000)
    card = p.url.split('/c/')[1].split('/')[0].split('?')[0]
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']
    assert v['name'] == 'Ciężki transporter szturmowy Goliat' and v['kind'] == 'transporter' and v['squad'] == 'Shadow Legion', v
    assert [v['crew'], v['hull'], v['armor'], v['ai_auto'], v['ai_assist'], v['power_core'], v['mass'], v['speed']] == [6, 15, 9, 8, 4, 14, '22', '150 km/h'], v
    assert [(r['vw_name'], r['vw_count'], r['vw_points']) for r in v['vweapons']] == [
        ('Działko Kreutz-Murasaka ANATHEMA V8', 1, 3), ('Miotacz ognia DRAGON', 1, 2), ('Pocisk NILFHEIM', 4, 4), ('Pocisk RED REDEMPTION', 6, 6)], v['vweapons']

    # ---- the sheet
    p.wait_for_selector('[data-dots=hull_dmg]')
    expect(p.locator('[data-dots=hull_dmg] .dot')).to_have_count(15)     # one box per Hull point
    # the boxes sit next to their name, not at the far right of the section
    gap = p.evaluate("(() => { const f = document.querySelector('[data-dots=hull_dmg]').closest('.dots-fld'); return f.querySelector('.dot').getBoundingClientRect().left - f.querySelector('.dots-label').getBoundingClientRect().right; })()")
    assert gap < 40, gap
    expect(p.locator('output[name=ram_damage]')).to_have_text('8')        # ceil(15 / 2), p. 55
    expect(p.locator('output[name=ai_auto_now]')).to_have_text('8')
    expect(p.locator('[data-iav-points]')).to_have_attribute('data-iav-points', '15/15')
    p.screenshot(path=OUT + '/iav-sheet-dark.png', full_page=True)
    p.evaluate("document.documentElement.setAttribute('data-theme','light')")
    p.screenshot(path=OUT + '/iav-sheet-light.png', full_page=True)
    p.evaluate("document.documentElement.removeAttribute('data-theme')")

    # ---- the AI test with ANATHEMA (+2): 10 d6; all ones, then the push: 10 sixes and the complication die 2 (critical error)
    p.evaluate("window.__queue = [...Array(10).fill(0), ...Array(10).fill(5), 1]")
    p.select_option('[name=iav-weapon]', index=1)
    expect(p.locator('button[name=iav-test]')).to_contain_text('10k6')
    expect(p.locator('button[name=iav-use]')).to_contain_text('zostało 1')
    p.click('button[name=iav-test]')
    p.wait_for_selector('.roll-ia')
    expect(p.locator('.roll-ia').first).to_have_attribute('data-ia-successes', '0')
    expect(p.locator('[data-ia-push]')).to_contain_text('kość komplikacji')
    p.locator('[data-ia-push]').first.click()
    expect(p.locator('.roll-ia')).to_have_count(2)
    expect(p.locator('.roll-ia').first).to_have_attribute('data-ia-successes', '10')
    expect(p.locator('[data-iav-complication]')).to_have_attribute('data-iav-complication', '2')
    expect(p.locator('.roll-ia').first).to_contain_text('Błąd krytyczny')
    expect(p.locator('.roll-ia').first).to_contain_text('Obrażenia: 28 (Bazowe 7, 3 Trafienia Krytyczne)')   # 10 successes, at most 3 Critical Hits (p. 44)
    expect(p.locator('[data-ia-push]')).to_have_count(1)             # no limit on pushes
    expect(p.locator('[data-ia-push]')).to_contain_text('2. raz')
    expect(p.locator('output[name=ai_auto_now]')).to_have_text('7')        # the lost level is noted (p. 56)
    expect(p.locator('button[name=iav-test]')).to_contain_text('7k6')
    # the vehicle's defence: the armour as d6, never pushed
    p.click('button[name=iav-defence]')
    expect(p.locator('.roll-ia')).to_have_count(3)
    assert p.locator('.roll-ia').first.locator('[data-ia-die]').count() == 9
    expect(p.locator('.roll-ia').first.locator('[data-ia-push]')).to_have_count(0)
    # a rocket fired: one piece less
    p.select_option('[name=iav-weapon]', index=3)                    # NILFHEIM, 4 pieces
    p.click('button[name=iav-use]')
    expect(p.locator('button[name=iav-use]')).to_contain_text('zostało 3')
    # a crash from altitude zone 2: d3 + 2
    p.fill('input[name=altitude]', '2'); p.locator('input[name=altitude]').blur()
    expect(p.locator('button[name=iav-crash]')).to_contain_text('k3 + 2')
    p.click('button[name=iav-crash]')
    expect(p.locator('li.roll').first).to_contain_text('Katastrofa')
    p.screenshot(path=OUT + '/iav-rolls.png', full_page=True)
    p.wait_for_timeout(1800)
    assert call(p, 'GET', f'/api/characters/{card}')['body']['character']['values']['ai_loss'] == 1

    # ---- the warnings: a weapon over the Hull, a wrecked vehicle
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']
    rows = v['values']['vweapons'] + [{'vw_name': 'Pocisk NILFHEIM', 'vw_mod': 1, 'vw_count': 1, 'vw_points': 1}]
    assert call(p, 'PUT', f'/api/characters/{card}', {'values': {**v['values'], 'vweapons': rows, 'hull_dmg': 3}, 'rev': v['rev']})['status'] == 200
    p.reload(); p.wait_for_selector('[data-iav-warning]')
    expect(p.locator('[data-iav-warning]')).to_contain_text('16 pkt')
    v = call(p, 'GET', f'/api/characters/{card}')['body']['character']
    assert call(p, 'PUT', f'/api/characters/{card}', {'values': {**v['values'], 'hull_dmg': 15}, 'rev': v['rev']})['status'] == 200
    p.reload(); p.wait_for_selector('[data-iav-warning]')
    expect(p.locator('[data-iav-warning]')).to_contain_text('nie nadaje się do użytku')
    p.click('button[name=iav-repair]')                                 # a field repair: one Hull point back
    expect(p.locator('[data-iav-warning]')).to_have_count(1)           # weapons over the Hull still
    expect(p.locator('[data-iav-warning]')).to_contain_text('16 pkt')
    p.click('button[name=iav-dock]')
    expect(p.locator('output[name=ai_auto_now]')).to_have_text('8')    # the lost level is back

    # ---- a blank vehicle sheet without the wizard
    blank = call(p, 'POST', '/api/characters', {'templateId': 'ironangels-vehicle'})['body']['character']['id']
    p.goto(BASE + f'/c/{blank}'); p.wait_for_selector('[data-dots=hull_dmg]')
    expect(p.locator('button[name=iav-test]')).to_be_disabled()
    p.screenshot(path=OUT + '/iav-blank.png', full_page=True)
    assert call(p, 'DELETE', f'/api/characters/{blank}')['status'] in (200, 204)

    # ---- a phone
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('[data-dots=hull_dmg]')
    p.set_viewport_size({'width': 390, 'height': 900})
    p.wait_for_timeout(200)
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the vehicle sheet scrolls sideways on a phone'
    p.screenshot(path=OUT + '/iav-phone.png', full_page=True)
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Iron Angels'); p.select_option('select[name=variant]', label='Iron Angels: Karta pojazdu')
    p.click('button[name=wizard]'); p.wait_for_selector('[data-step=model]')
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the vehicle wizard scrolls sideways on a phone'
    p.screenshot(path=OUT + '/iav-phone-wizard.png', full_page=True)

    assert call(p, 'DELETE', f'/api/characters/{card}')['status'] in (200, 204)
    assert not errors, errors[:5]
    browser.close()
print('ironangels_vehicle.py OK')
