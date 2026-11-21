# The log of rolls of a campaign: a player whose sheet is put in a campaign rolls with the "Do kampanii" button on, the roll shows on the
# "Rzuty" tab of the session of that day (for the game master as well), a roll made with the button off stays on the sheet only, the
# campaign's tab groups it by session, and a stranger has no such tab. New accounts only.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-5'
errors = []


def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)


def call(page, method, path, body=None):
    return page.evaluate(
        """async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",
        [method, path, body],
    )


def login(browser, email, name, width=1280):
    ctx = browser.new_context(viewport={'width': width, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', email); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    assert call(p, 'PATCH', '/api/auth/me', {'displayName': name})['status'] == 200
    return p


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    for email in ('dziennik-gm@example.test', 'dziennik-gracz@example.test', 'dziennik-obcy@example.test'):
        r = call(adm, 'POST', '/api/admin/users', {'email': email, 'password': PW, 'role': 'user', 'locale': 'pl'})
        assert r['status'] in (201, 409), r

    gm = login(browser, 'dziennik-gm@example.test', 'Mistrz Dziennika')
    pl = login(browser, 'dziennik-gracz@example.test', 'Gracz Dziennika')
    st = login(browser, 'dziennik-obcy@example.test', 'Obcy Dziennika')

    today = gm.evaluate("(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })()")
    camp = call(gm, 'POST', '/api/campaigns', {'name': 'Kampania Dziennika', 'myRole': 'gm', 'people': []})['body']['campaign']['id']
    token = call(gm, 'POST', f'/api/campaigns/{camp}/invite')['body']['invite']['token']
    assert call(pl, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True
    sess = call(gm, 'POST', '/api/sessions', {'campaignId': camp, 'date': today, 'time': '18:00', 'title': 'Dzisiejsza sesja', 'status': 'planned'})['body']['session']['id']
    card = call(pl, 'POST', '/api/characters', {'templateId': 'coc7-modern'})['body']['character']['id']
    assert call(pl, 'PUT', f'/api/characters/{card}', {'values': {'name': 'Harvey Rzutowy', 'str': 55, 'con': 60}})['status'] == 200
    assert call(pl, 'PUT', f'/api/campaigns/{camp}/character', {'characterId': card})['status'] == 200

    # ---- the sheet: the only campaign is the target, the toggle is on; a roll goes to the log and says so
    pl.goto(BASE + f'/c/{card}'); pl.wait_for_selector('.rollbar')
    toggle = pl.locator('.rollbar button[name=to-campaign]')
    expect(toggle).to_be_visible()
    expect(toggle).to_have_attribute('aria-pressed', 'true')
    expect(pl.locator('.rollbar-head .chip').first).to_contain_text('kampania Kampania Dziennika')
    pl.locator('.diceroller summary').click()
    pl.locator('.die-quick', has_text='K20').click()
    expect(pl.locator('.rolllog .roll-sent').first).to_contain_text('dzienniku kampanii')
    pl.screenshot(path=OUT + '/110-rolllog-sheet.png', full_page=True)
    # a roll made with the button off stays on the sheet: no mark, and the log of the session does not grow
    toggle.click()
    expect(toggle).to_have_attribute('aria-pressed', 'false')
    expect(pl.locator('.rollbar-head .chip').first).to_contain_text('lokalnie')
    pl.locator('.die-quick', has_text='K6').click()
    expect(pl.locator('.rolllog > li').first.locator('.roll-sent')).to_have_count(0)
    expect(pl.locator('.rolllog > li')).to_have_count(2)
    expect(toggle).to_have_attribute('aria-pressed', 'true')   # back on after the roll
    # free dice take brackets and multiplication; a local roll (button off) so that the log of the session stays as counted below
    toggle.click()
    pl.locator('input[name=dice-expression]').fill('(2k6+6)*5')
    pl.locator('.diceroller-form button[type=submit]').click()
    expect(pl.locator('.rolllog > li').first).to_contain_text('×')
    expect(pl.locator('.rolllog > li').first).to_contain_text('Suma:')
    pl.locator('input[name=dice-expression]').fill('(2k6')
    pl.locator('.diceroller-form button[type=submit]').click()
    expect(pl.locator('.rollbar p.msg.error')).to_contain_text('nawiasów')
    pl.screenshot(path=OUT + '/111-free-dice-brackets.png', full_page=True)
    toggle.click() if toggle.get_attribute('aria-pressed') == 'false' else None
    # the setting is on the Settings tab, with the campaign named
    pl.get_by_role('tab', name='Ustawienia').click()
    expect(pl.locator('select[name=log-campaign]')).to_have_value(camp)
    expect(pl.locator('select[name=log-campaign] option', has_text='Kampania Dziennika')).to_have_count(1)

    # ---- the game master reads it on the session page (as the organiser) and the campaign page
    gm.goto(BASE + f'/sessions/{sess}?tab=rolls'); gm.wait_for_selector('[data-panel=rolllog]')
    expect(gm.locator('[data-panel=rolllog] .roll')).to_have_count(1)
    expect(gm.locator('[data-panel=rolllog] .roll').first).to_contain_text('Harvey Rzutowy')
    expect(gm.locator('[data-panel=rolllog] .roll').first).to_contain_text('Gracz Dziennika')
    gm.screenshot(path=OUT + '/111-rolllog-session.png', full_page=True)
    gm.goto(BASE + f'/campaigns/{camp}?tab=rolls'); gm.wait_for_selector('[data-panel=rolllog]')
    expect(gm.locator('.rolllog-group')).to_have_count(1)
    expect(gm.locator('.rolllog-group-title')).to_contain_text('Dzisiejsza sesja')
    gm.screenshot(path=OUT + '/112-rolllog-campaign.png', full_page=True)
    gm.evaluate("localStorage.setItem('erpegownik.theme','dark')"); gm.reload(); gm.wait_for_selector('[data-panel=rolllog]')
    gm.screenshot(path=OUT + '/113-rolllog-campaign-dark.png', full_page=True)
    gm.evaluate("localStorage.removeItem('erpegownik.theme')")
    gm.set_viewport_size({'width': 390, 'height': 900}); gm.reload(); gm.wait_for_selector('[data-panel=rolllog]')
    assert gm.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'the log does not scroll sideways on a phone'
    gm.screenshot(path=OUT + '/114-rolllog-phone.png', full_page=True)
    gm.set_viewport_size({'width': 1280, 'height': 900})

    # ---- a player reads the campaign's log on the read-only pages; a stranger gets nothing
    pl.goto(BASE + f'/campaigns/{camp}?tab=rolls'); pl.wait_for_selector('[data-panel=rolllog]')
    expect(pl.locator('[data-panel=rolllog] .roll')).to_have_count(1)
    assert call(st, 'GET', f'/api/sessions/{sess}/rolls')['status'] == 404
    assert call(st, 'GET', f'/api/campaigns/{camp}/rolls')['status'] == 404

    # ---- taking the sheet out of the campaign clears the target and the toggle disappears
    assert call(pl, 'PUT', f'/api/campaigns/{camp}/character', {'characterId': None})['status'] == 200
    pl.goto(BASE + f'/c/{card}'); pl.wait_for_selector('.rollbar')
    expect(pl.locator('.rollbar button[name=to-campaign]')).to_have_count(0)

    assert not errors, errors
    browser.close()
print('rolllog e2e ok')
