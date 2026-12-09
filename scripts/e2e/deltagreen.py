# Delta Green (starter *Dostęp ograniczony*): the Agent sheet works out the derived attributes, a test is read by the Delta Green rules
# (a double under the value is a critical, p. 33), the roll bar offers the ±20/±40 modifier instead of bonus dice, a failure offers the
# development tick and the development phase adds 1D4 (the starter's sheet, p. 13). The dice of the page are scripted. New account only.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-dg'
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
    adm = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json').new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'agent-dg@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'agent-dg@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    card = call(p, 'POST', '/api/characters', {'templateId': 'deltagreen-agent'})['body']['character']['id']
    values = {
        'name': 'Cornwell, Dana', 'profession': 'Agent Specjalny FBI', 'employer': 'FBI', 'nationality': 'USA',
        'str': 12, 'con': 13, 'dex': 11, 'int': 13, 'pow': 14, 'cha': 10, 'int_note': 'bystra',
        'sk_alertness': 20, 'sk_firearms': 50, 'sk_science': 40, 'sk_science_name': 'Biologia',
        'bonds': [{'bond_name': 'Taylor, były mąż', 'bond_value': 10}, {'bond_name': 'Agent Waite, partner', 'bond_value': 10}],
        'motivations': 'Czytanie ludzi\nPrzestrzeganie prawa',
        'violence_1': True,
        'weapons': [{'weapon': 'Glock 22', 'skill': 'sk_firearms', 'base_range': '15 m', 'damage': '1K10', 'ammo': '15'}],
    }
    r = call(p, 'PUT', f'/api/characters/{card}', {'values': values})
    assert r['status'] == 200, r
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('.rollbar')
    # starter p. 16: STR 12, CON 13, POW 14 -> 13 HP, 14 WP, 70 SAN, BP 56
    expect(p.locator('[data-times=str]')).to_contain_text('60')
    expect(p.locator('input[name=hp_max]')).to_have_attribute('placeholder', '13')
    expect(p.locator('input[name=wp_max]')).to_have_attribute('placeholder', '14')
    expect(p.locator('input[name=san]')).to_have_attribute('placeholder', '70')
    expect(p.locator('input[name=bp]')).to_have_attribute('placeholder', '56')
    expect(p.locator('[data-dg-mod] button')).to_have_count(5)
    p.screenshot(path=OUT + '/130-dg-agent.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/130-dg-agent-phone.png', full_page=True)
    p.set_viewport_size({'width': 1280, 'height': 900}); p.wait_for_timeout(300)

    # tens and units die: 3,3 (33, a double) then 7,5 (75); then 1D4 = 3 (the word is the die minus one)
    p.evaluate('window.__queue=[3,3,7,5,2]')
    p.locator('.sec-nav [role=tab]', has_text='Umiejętności').click()
    p.locator('[data-dg-mod] button', has_text='+20%').click()
    p.locator('[data-skill=sk_alertness] .rollbtn').click()
    top = p.locator('.rolllog > li').first
    expect(top).to_contain_text('33/40')
    expect(top).to_contain_text('Krytyczny sukces')
    expect(top.locator('button', has_text='Zaznacz do rozwoju')).to_have_count(0)   # a success is not ticked in Delta Green
    expect(p.locator('[data-dg-mod] button.on')).to_have_text('0')   # back to no modifier after the roll
    p.locator('[data-skill=sk_alertness] .rollbtn').click()
    top = p.locator('.rolllog > li').first
    expect(top).to_contain_text('75/20')
    expect(top).to_contain_text('Porażka')
    expect(top.locator('button', has_text='Forsuj')).to_have_count(0)
    top.locator('button', has_text='Zaznacz do rozwoju').click()
    expect(p.locator('input[name=sk_alertness_used]')).to_be_checked()
    expect(p.locator('[data-skill=sk_alertness] .box')).to_have_count(0)   # no half and fifth values
    p.screenshot(path=OUT + '/131-dg-skills.png', full_page=True)
    p.locator('#dev-title').click()
    p.locator('[data-dev=sk_alertness] button').click()
    expect(p.locator('[data-dev=sk_alertness]')).to_contain_text('+3 (1K4) → 23%')
    p.locator('.dev-actions button').click()
    expect(p.locator('input[name=sk_alertness]')).to_have_value('23')
    expect(p.locator('input[name=sk_alertness_used]')).not_to_be_checked()
    p.screenshot(path=OUT + '/132-dg-development.png', full_page=True)

    p.locator('.sec-nav [role=tab]', has_text='Psychika').click()
    p.screenshot(path=OUT + '/133-dg-psyche.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Walka i sprzęt').click()
    p.screenshot(path=OUT + '/134-dg-combat.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Uwagi').click()
    p.screenshot(path=OUT + '/135-dg-remarks.png', full_page=True)
    p.emulate_media(color_scheme='light'); p.locator('.sec-nav [role=tab]', has_text='Agent').click(); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/136-dg-agent-light.png', full_page=True)
    assert errors == [], errors
    print('deltagreen e2e ok')
    browser.close()
