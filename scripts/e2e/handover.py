# Handing a campaign over: the owner (a player who made the campaign and its sessions) gives a member the role of a game master,
# who then writes an announcement on the campaign and on a session, and offers the campaign to the game master, who accepts it.
# Afterwards the old owner sees it read only, as a player. Uses new accounts only (made by the administrator, whose session
# news.py saved), so that nothing here changes what the other suites count.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-4'
errors = []


def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)


def call(page, method, path, body=None):
    return page.evaluate(
        """async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",
        [method, path, body],
    )


def login(browser, email, name):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    page = ctx.new_page(); watch(page)
    page.goto(BASE + '/login'); page.fill('input[name=email]', email); page.fill('input[name=password]', PW)
    page.click('button[type=submit]'); page.wait_for_selector('.nav')
    assert call(page, 'PATCH', '/api/auth/me', {'displayName': name})['status'] == 200
    return ctx, page


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    for email in ('wlasciciel-przejecia@example.test', 'mg-przejecia@example.test', 'gracz-przejecia@example.test'):
        r = call(adm, 'POST', '/api/admin/users', {'email': email, 'password': PW, 'role': 'user', 'locale': 'pl'})
        assert r['status'] in (201, 409), r

    own_ctx, own = login(browser, 'wlasciciel-przejecia@example.test', 'Gracz Zakładający')
    mg_ctx, mg = login(browser, 'mg-przejecia@example.test', 'Mistrz Przejmujący')
    pl_ctx, pl = login(browser, 'gracz-przejecia@example.test', 'Gracz Zwykły')

    # the owner made the campaign as a player, with the game master typed in by name, and two sessions
    sysid = call(own, 'POST', '/api/systems', {'name': 'System Przejęcia'})['body']['system']['id']
    cid = call(own, 'POST', '/api/campaigns', {'name': 'Kampania Przejęcia', 'systemId': sysid, 'myRole': 'player', 'people': [{'name': 'Mistrz Przejmujący', 'role': 'gm'}]})['body']['campaign']['id']
    sessions = []
    for date, status in (('2031-02-01', 'played'), ('2031-09-01', 'planned')):
        sessions.append(call(own, 'POST', '/api/sessions', {'campaignId': cid, 'date': date, 'time': '18:00', 'status': status, 'durationMin': 180, 'people': [{'name': 'Mistrz Przejmujący', 'role': 'gm'}]})['body']['session']['id'])
    token = call(own, 'POST', f'/api/campaigns/{cid}/invite', {})['body']['invite']['token']
    claim = [c for c in call(mg, 'GET', f'/api/invites/{token}')['body']['claimable'] if c['name'] == 'Mistrz Przejmujący'][0]['id']
    assert call(mg, 'POST', f'/api/invites/{token}/accept', {'claim': claim})['body']['joined'] is True
    assert call(pl, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True

    # the owner's page of the people: a role for each account, and the hand-over
    own.goto(BASE + f'/campaigns/{cid}?tab=people')
    own.wait_for_selector('.people-list')
    rows = own.locator('.people-list li')
    expect(rows).to_have_count(3)  # the owner and the two accounts
    row_pl = own.locator('.people-list li[data-member-name="Gracz Zwykły"]')
    expect(row_pl.locator('.badge.player')).to_have_count(1)
    own.screenshot(path=OUT + '/80-handover-people.png', full_page=True)
    # the explanations are in a bubble, not on the page: no paragraph under the heading, the bubble opens on hover
    assert own.locator('#h-camp-cards ~ p').count() == 0
    own.locator('#h-camp-cards .hint-btn').hover(); own.screenshot(path=OUT + '/80b-hint-bubble.png'); own.mouse.move(0, 0)
    row_pl.locator('.row-menu-btn').click(); own.screenshot(path=OUT + '/80c-row-menu.png')
    row_pl.locator('.menu [data-action=role-gm]').click()
    expect(row_pl.locator('.badge.gm')).to_have_count(1)
    members = call(own, 'GET', f'/api/campaigns/{cid}')['body']['campaign']['members']
    assert [m['role'] for m in members if m['name'] == 'Gracz Zwykły'] == ['gm'], members

    # that game master, who owns nothing, announces on the campaign and on a session
    pl.goto(BASE + f'/campaigns/{cid}?tab=announcements')
    pl.wait_for_selector('textarea[name=announcement]')
    pl.fill('textarea[name=announcement]', 'Zbiórka o 17:30'); pl.click('button:has-text("Dodaj ogłoszenie")')
    expect(pl.locator('.announce-list li')).to_have_count(1)
    expect(pl.locator('.announce-list li').first).to_contain_text('Zbiórka o 17:30')
    expect(pl.locator('.announce-list li button:has-text("Usuń")')).to_have_count(1)
    pl.screenshot(path=OUT + '/81-handover-gm-announce.png', full_page=True)
    pl.goto(BASE + f'/sessions/{sessions[1]}?tab=announcements')
    pl.wait_for_selector('textarea[name=announcement]')
    pl.fill('textarea[name=announcement]', 'Przynieście kostki'); pl.click('button:has-text("Dodaj ogłoszenie")')
    expect(pl.locator('.announce-list li').first).to_contain_text('Przynieście kostki')
    # a plain player has no form (checked on the second account below, after the hand-over)

    # the owner offers the campaign to the game master
    own.goto(BASE + f'/campaigns/{cid}?tab=people'); own.wait_for_selector('.people-list')
    row_mg = own.locator('.people-list li[data-member-name="Mistrz Przejmujący"]')
    row_mg.locator('.row-menu-btn').click(); row_mg.locator('.menu [data-action=transfer]').click()
    expect(row_mg).to_contain_text('Przekazać kampanię osobie Mistrz Przejmujący?')
    row_mg.locator('button:has-text("Wyślij propozycję")').click()
    expect(row_mg).to_contain_text('Propozycja czeka na odpowiedź')
    expect(row_mg.locator('button:has-text("Wycofaj propozycję")')).to_have_count(1)
    own.screenshot(path=OUT + '/82-handover-offered.png', full_page=True)
    # the one who is offered it sees a bell item and a banner, not the form
    mg.goto(BASE + '/notifications')
    expect(mg.locator('.notif-list li').first).to_contain_text('proponuje przekazać Ci kampanię')
    mg.goto(BASE + f'/campaigns/{cid}')
    mg.wait_for_selector('.transfer-offer')
    assert mg.locator('input[name=name]').count() == 0, 'the offer is not the campaign yet'
    assert '{' not in mg.locator('.transfer-offer').inner_text(), 'a placeholder of the text was left unfilled'
    mg.screenshot(path=OUT + '/83-handover-offer.png', full_page=True)
    mg.click('.transfer-offer button:has-text("Przyjmij kampanię")')
    mg.wait_for_selector('input[name=name]')
    expect(mg.locator('input[name=name]')).to_have_value('Kampania Przejęcia')
    assert mg.locator('.transfer-offer').count() == 0
    mg.click('.page-tabs [data-tab=people]'); mg.wait_for_selector('.people-list')
    expect(mg.locator('.people-list li[data-member-name="Gracz Zakładający"]')).to_have_count(1)
    mg.screenshot(path=OUT + '/84-handover-new-owner.png', full_page=True)
    # the system came along as a copy of their own, and the sessions are theirs
    systems = [s['name'] for s in call(mg, 'GET', '/api/systems')['body']['systems']]
    assert 'System Przejęcia' in systems, systems
    assert all(call(mg, 'GET', f'/api/sessions/{s}')['body']['session']['mine'] for s in sessions)

    # the old owner: a read-only page, a player's role, the sessions still theirs to see; and told about it
    own.goto(BASE + f'/campaigns/{cid}')
    own.wait_for_selector('#h-my-character')
    assert own.locator('input[name=name]').count() == 0, 'the old owner no longer edits the campaign'
    own.goto(BASE + '/notifications')
    expect(own.locator('.notif-list li').first).to_contain_text('ma nowego właściciela')
    assert call(own, 'GET', f'/api/sessions/{sessions[0]}')['body']['session']['mine'] is False
    assert call(own, 'GET', '/api/stats?year=2031')['body']['totals']['played'] == 1
    own.set_viewport_size({'width': 390, 'height': 800})
    own.goto(BASE + f'/campaigns/{cid}?tab=people'); own.wait_for_selector('.people-list')
    assert own.evaluate('()=>document.documentElement.scrollWidth<=window.innerWidth'), 'the page scrolls sideways on a phone'
    mg.set_viewport_size({'width': 390, 'height': 800})
    mg.goto(BASE + f'/campaigns/{cid}?tab=people'); mg.wait_for_selector('.people-list')
    assert mg.evaluate('()=>document.documentElement.scrollWidth<=window.innerWidth'), 'the owner\'s page scrolls sideways on a phone'
    mg.screenshot(path=OUT + '/85-handover-phone.png', full_page=True)

    # a game master (Gracz Zwykły) still writes announcements after the hand-over; a player is turned back
    pl.goto(BASE + f'/campaigns/{cid}?tab=announcements'); pl.wait_for_selector('textarea[name=announcement]')
    call(mg, 'PUT', f'/api/campaigns/{cid}/members/{[m for m in call(mg, "GET", f"/api/campaigns/{cid}")["body"]["campaign"]["members"] if m["name"] == "Gracz Zwykły"][0]["id"]}/role', {'role': 'player'})
    pl.reload(); pl.wait_for_selector('.announce-list')
    assert pl.locator('textarea[name=announcement]').count() == 0, 'a player has no form'

    assert errors == [], errors
    browser.close()
print('handover ok')
