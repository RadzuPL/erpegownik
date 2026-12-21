# Delta Green (starter *Dostęp ograniczony*): the Agent sheet works out the derived attributes, a test is read by the Delta Green rules
# (a double under the value is a critical, p. 33), the roll bar offers the ±20/±40 modifier instead of bonus dice, a failure offers the
# development tick and the development phase adds 1D4 (the starter's sheet, p. 13). The dice of the page are scripted. New account only.
from playwright.sync_api import sync_playwright, expect
import os
import re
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
    expect(p.locator('input[name=player]')).to_have_count(0)
    ys = [round(p.locator(f'.sec-statistics .group[data-group=stat_{k}]').bounding_box()['y']) for k in ['str', 'con', 'dex', 'int']]
    assert ys[0] == ys[1] == ys[2] and ys[3] > ys[0], ys   # three columns on a wide screen
    # 13 stays in the left column of the sheet on every tab (design system): the four boxes stand one under another, the Breaking Point a box like the others
    expect(p.locator('.sheet-side .sec-derived')).to_have_count(1)
    xs = [round(p.locator(f'.sec-derived .group[data-group={k}]').bounding_box()['x']) for k in ['hp', 'wp', 'san', 'bp']]
    assert max(xs) - min(xs) <= 1, xs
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
    # 13. Sanity loss sits on one line, as on the paper sheet
    boxes = [p.locator(f'input[name={n}]').bounding_box() for n in ['violence_1', 'violence_3', 'helpless_1', 'helpless_3']]
    assert max(b['y'] for b in boxes) - min(b['y'] for b in boxes) < 6, boxes
    expect(p.locator('.sec-san_loss input[type=checkbox]')).to_have_count(6)   # three boxes each, "adaptacja" is a word
    expect(p.locator('.sec-san_loss .group-after')).to_have_text(['adaptacja', 'adaptacja'])
    # text boxes side by side grow to the tallest one: drag Motivations down, Disorders follows (and its height is not kept)
    mot = p.locator('textarea[name=motivations]'); dis = p.locator('textarea[name=disorders]')
    b = mot.bounding_box(); p.mouse.move(b['x'] + b['width'] - 5, b['y'] + b['height'] - 5); p.mouse.down(); p.mouse.move(b['x'] + b['width'] - 5, b['y'] + b['height'] + 150, steps=8); p.mouse.up()
    p.wait_for_timeout(300)
    assert abs(mot.bounding_box()['height'] - dis.bounding_box()['height']) < 3, (mot.bounding_box(), dis.bounding_box())
    expect(p.locator('.band[data-band=psychological] .band-label')).to_have_text('Profil psychologiczny')
    p.emulate_media(color_scheme='dark'); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/133-dg-psyche-dark.png', full_page=True)
    p.locator('.sec-nav [role=tab]', has_text='Agent').click(); p.wait_for_timeout(200)
    p.screenshot(path=OUT + '/130-dg-agent-dark.png', full_page=True)
    p.emulate_media(color_scheme='light'); p.locator('.sec-nav [role=tab]', has_text='Psychika').click()
    p.locator('.sec-nav [role=tab]', has_text='Walka i sprzęt').click()
    p.screenshot(path=OUT + '/134-dg-combat.png', full_page=True)
    expect(p.locator('.sec-injuries .fld.area > span.sr-only')).to_have_count(1)   # the section title only, the box's own label is for a screen reader
    expect(p.locator('.sec-gear .fld.area > span.sr-only')).to_have_count(1)
    p.locator('.sec-nav [role=tab]', has_text='Uwagi').click()
    p.screenshot(path=OUT + '/135-dg-remarks.png', full_page=True)
    expect(p.locator('.sec-approving .fld > span.sr-only')).to_have_count(1)
    expect(p.locator('textarea[name=details]')).to_have_attribute('placeholder', re.compile('zwerbowany'))
    expect(p.locator('textarea[name=recruitment]')).to_have_count(0)
    p.emulate_media(color_scheme='light'); p.locator('.sec-nav [role=tab]', has_text='Agent').click(); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/136-dg-agent-light.png', full_page=True)

    # the creation wizard (starter pp. 16-19): a federal agent, array 1, Accounting from the options, eight bonuses, a hard experience
    p.emulate_media(color_scheme='dark')
    p.goto(BASE + '/cards/new'); p.wait_for_selector('select[name=system]')
    p.select_option('select[name=system]', label='Delta Green')
    expect(p.locator('button[name=wizard]')).to_be_enabled()
    p.click('button[name=wizard]'); p.wait_for_selector('.wizard [name=wiz-name]')
    expect(p.locator('button[name=wiz-next]')).to_be_disabled()
    expect(p.locator('.wizard label', has=p.locator('[name=wiz-name]'))).to_contain_text('1. ')
    p.fill('[name=wiz-name]', 'Reyes, Ana'); p.click('[data-type=federal_agent]')
    p.fill('[name=wiz-employer]', 'FBI'); p.fill('[name=wiz-nationality]', 'USA'); p.fill('[name=wiz-age]', '38')
    p.screenshot(path=OUT + '/137-dgw-agent.png', full_page=True)
    p.click('button[name=wiz-next]')

    p.check('[name=wiz-array][value="0"]')
    for stat, v in [('str', 13), ('con', 12), ('dex', 11), ('int', 13), ('pow', 12), ('cha', 11)]:
        p.select_option(f'[name=wiz-stat-{stat}]', str(v))
    expect(p.locator('[name=wiz-note-str]')).to_have_count(1)    # 13 is above 12: room for a distinguishing feature
    expect(p.locator('[name=wiz-note-dex]')).to_have_count(0)
    p.fill('[name=wiz-note-int]', 'pamięć do twarzy')
    expect(p.locator('[data-derived]')).to_contain_text('9. Cechy pochodne: PW 13 · PSW 12 · PP 60 · PZ 48')   # the box numbers of the paper sheet
    expect(p.locator('.wiz-summary, .wizard').first).to_contain_text('1. Zawód')
    p.screenshot(path=OUT + '/138-dgw-stats.png', full_page=True)
    p.click('button[name=wiz-next]')

    expect(p.locator('button[name=wiz-next]')).to_be_disabled()   # one option still to choose
    expect(p.locator('[data-entry="3"] .hint-btn')).to_have_attribute('aria-label', re.compile('HUMINT'))   # what an unfamiliar skill means
    p.click('[name=wiz-opt-4]')
    expect(p.locator('[name=wiz-opt-0]')).to_be_disabled()
    p.screenshot(path=OUT + '/139-dgw-skills.png', full_page=True)
    p.click('button[name=wiz-next]')

    expect(p.locator('[data-left]')).to_have_attribute('data-left', '160')
    p.click('[name=wiz-bonus-sk_firearms]'); p.click('[name=wiz-bonus-sk_firearms]')   # 50 -> 70 -> 80: the second gives only 10
    expect(p.locator('[data-skill=sk_firearms] b')).to_have_text('80%')
    expect(p.locator('[name=wiz-bonus-sk_firearms]')).to_be_disabled()
    for k in ['sk_alertness', 'sk_alertness', 'sk_drive', 'sk_search', 'sk_stealth']:
        p.click(f'[name=wiz-bonus-{k}]')
    p.select_option('[name=wiz-new-kind]', 'language'); p.fill('[name=wiz-new-name]', 'rosyjski'); p.click('[name=wiz-new-add]')
    p.click('[name=wiz-bonus-n0]'); p.click('[name=wiz-bonus-n0]')
    expect(p.locator('[data-left]')).to_have_attribute('data-left', '0')
    expect(p.locator('[name=wiz-bonus-sk_drive]')).to_be_disabled()
    p.screenshot(path=OUT + '/140-dgw-bonus.png', full_page=True)
    p.click('button[name=wiz-next]')

    for i, b in enumerate(['Marco, brat', 'Kościół św. Antoniego', 'Agent Holt, partner']):
        p.fill(f'[name=wiz-bond-{i}]', b)
    p.fill('[name=wiz-motivations]', 'Sprawiedliwość\nRodzina')
    p.click('button[name=wiz-next]')

    p.check('[name=wiz-trauma][value=hard_experience]')
    expect(p.locator('button[name=wiz-create]')).to_be_disabled()
    for i, k in enumerate(['sk_firearms', 'sk_alertness', 'sk_drive', 'sk_search']):
        p.select_option(f'[name=wiz-tskill-{i}]', k)
    p.select_option('[name=wiz-drop-bond]', '1')
    summary = p.locator('.wizard').first
    for label in ['1. Zawód', '2. Cechy', '3. Umiejętności', '4. Premie', '5. Więzi']:
        expect(summary).to_contain_text(label)
    # hard experience (p. 19): Occult +10, SAN -5; BP = SAN - POW
    expect(p.locator('[data-sanity]')).to_contain_text('PP 55 · PZ 43')
    expect(p.locator('[data-sanity]')).to_contain_text('Okultyzm 20%')
    p.screenshot(path=OUT + '/141-dgw-past.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the wizard scrolls sideways on a phone'
    p.screenshot(path=OUT + '/141-dgw-past-phone.png', full_page=True)
    p.emulate_media(color_scheme='light'); p.wait_for_timeout(200)
    p.screenshot(path=OUT + '/141-dgw-past-phone-light.png', full_page=True)
    p.emulate_media(color_scheme='dark'); p.set_viewport_size({'width': 1280, 'height': 900})
    p.click('button[name=wiz-create]')
    p.wait_for_url('**/c/*'); p.wait_for_selector('.rollbar')
    made = p.url.rsplit('/', 1)[1]
    v = call(p, 'GET', f'/api/characters/{made}')['body']['character']['values']
    assert v['name'] == 'Reyes, Ana' and v['employer'] == 'FBI' and v['age_dob'] == '38', v
    assert v['profession'] == 'Agent Federalny', v
    assert (v['str'], v['con'], v['dex'], v['int'], v['pow'], v['cha']) == (13, 12, 11, 13, 12, 11), v
    assert v['int_note'] == 'pamięć do twarzy', v
    assert v['sk_firearms'] == 90 and v['sk_alertness'] == 90 and v['sk_drive'] == 80 and v['sk_search'] == 80, v
    assert v['sk_stealth'] == 30 and v['sk_occult'] == 20, v
    assert v['san'] == 55 and v['bp'] == 43, v
    assert [b['bond_name'] for b in v['bonds']] == ['Marco, brat', 'Agent Holt, partner'] and all(b['bond_value'] == 11 for b in v['bonds']), v['bonds']
    assert [(r['prefix'], r['skill_name'], r['value']) for r in v['extra_skills']] == [('language', 'rosyjski', 40)], v['extra_skills']
    expect(p.locator('input[name=san]')).to_have_value('55')
    # the sheet: the First Aid box on one line, the training table across the section
    p.locator('.sec-nav [role=tab]', has_text='Walka i sprzęt').click()
    box = p.locator('label', has=p.locator('input[name=first_aid_attempted]')).bounding_box()
    assert box['height'] < 40, box
    p.locator('.sec-nav [role=tab]', has_text='Uwagi').click()
    sec = p.locator('section', has=p.locator('h2', has_text='Dodatkowe szkolenia')).first
    sec.get_by_role('button', name='Dodaj', exact=True).click(); sec.get_by_role('button', name='Dodaj', exact=True).click()
    sec.locator('input').first.fill('Nurkowanie')
    tbl = sec.locator('table').first.bounding_box(); wrap = sec.bounding_box()
    assert tbl['width'] > wrap['width'] * 0.8, (tbl, wrap)
    p.screenshot(path=OUT + '/143-dg-remarks-training.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
    assert p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the remarks tab scrolls sideways on a phone'
    expect(sec.locator('input').first).to_be_visible()
    sec.screenshot(path=OUT + '/143-dg-training-phone.png')
    p.set_viewport_size({'width': 1280, 'height': 900}); p.wait_for_timeout(300)
    p.locator('.sec-nav [role=tab]', has_text='Agent').click()
    p.screenshot(path=OUT + '/142-dgw-made.png', full_page=True)
    assert errors == [], errors
    print('deltagreen e2e ok')
    browser.close()
