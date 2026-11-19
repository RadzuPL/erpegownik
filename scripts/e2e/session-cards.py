# Characters in a session: a friend invited to a planned session accepts, brings a sheet of their own on the page of the session, the
# organiser sees who is there and opens the sheet (read only), makes the friend a game master of the session and a player again.
# Runs after news.py, which saves the administrator's session (the login of one account is limited, see run.sh).
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-4'
errors = []



def menu(row, action):
    """Open the "⋯" menu of a row and choose an action; returns the menu item (a dangerous one needs a second click)."""
    row.locator('.row-menu-btn').click()
    return row.locator(f'.menu [data-action={action}]')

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
    r = call(adm, 'PATCH', '/api/auth/me', {'displayName': 'Prowadzący E2E'}); assert r['status'] == 200, r
    r = call(adm, 'POST', '/api/admin/users', {'email': 'gosc-sesji@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'}); assert r['status'] in (201, 409), r

    guest_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    guest = guest_ctx.new_page(); watch(guest)
    guest.goto(BASE + '/login'); guest.fill('input[name=email]', 'gosc-sesji@example.test'); guest.fill('input[name=password]', PW)
    guest.click('button[type=submit]'); guest.wait_for_selector('.nav')
    assert call(guest, 'PATCH', '/api/auth/me', {'displayName': 'Gość Sesji', 'searchable': True})['status'] == 200
    guest_id = call(guest, 'GET', '/api/auth/me')['body']['user']['id']
    assert call(adm, 'POST', '/api/friends/requests', {'userId': guest_id})['status'] == 201
    fid = call(guest, 'GET', '/api/friends')['body']['incoming'][0]['friendshipId']
    assert call(guest, 'POST', f'/api/friends/{fid}/accept', {})['status'] == 200

    # a planned one-shot; the organiser invites the friend, the friend accepts
    sid = call(adm, 'POST', '/api/sessions', {'date': '2031-07-01', 'time': '18:00', 'status': 'planned', 'title': 'Sesja kart E2E', 'myRole': 'gm'})['body']['session']['id']
    assert call(adm, 'POST', f'/api/sessions/{sid}/invitations', {'userId': guest_id})['status'] == 201
    inv = call(guest, 'GET', '/api/invitations')['body']['invitations'][0]['id']
    assert call(guest, 'POST', f'/api/invitations/{inv}/accept', {})['status'] == 200
    card = call(guest, 'POST', '/api/characters', {'templateId': 'coc7-modern'})['body']['character']['id']
    assert call(guest, 'PUT', f'/api/characters/{card}', {'values': {'name': 'Harvey E2E', 'player': 'Gość Sesji'}})['status'] == 200

    # the friend: the session is on their list, with a panel for the characters, and a picker that works
    guest.goto(BASE + f'/sessions/{sid}')
    # a session is on tabs: it opens on the details, the people are one click away (and one link: ?tab=people)
    guest.wait_for_selector('.page-tabs')
    expect(guest.locator('.page-tabs [aria-selected=true]')).to_have_text('Szczegóły')
    assert guest.locator('#h-sess-cards').count() == 0, 'the characters are not on the details tab'
    guest.click('.page-tabs [data-tab=people]'); guest.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    panel = guest.locator('section[aria-labelledby=h-sess-cards]')
    expect(panel.locator('.people-list li')).to_have_count(2)
    expect(panel.locator('.people-list li').nth(0)).to_contain_text('Prowadzący E2E')
    expect(panel.locator('.people-list li').nth(0)).to_contain_text('MG')
    expect(panel).to_contain_text('jeszcze nie wybrano postaci')
    guest.screenshot(path=OUT + '/70-session-cards-guest-empty.png', full_page=True)
    panel.locator('select[name=session-character]').select_option(label='Harvey E2E')
    expect(panel.locator('select[name=session-character]')).to_have_value(card)
    guest.reload(); guest.wait_for_selector('.page-tabs'); guest.click('.page-tabs [data-tab=people]'); guest.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    expect(guest.locator('select[name=session-character]')).to_have_value(card)
    guest.screenshot(path=OUT + '/71-session-cards-guest.png', full_page=True)
    # a phone: nothing scrolls sideways
    guest.set_viewport_size({'width': 390, 'height': 800}); guest.goto(BASE + f'/sessions/{sid}?tab=people'); guest.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    assert guest.evaluate('()=>document.documentElement.scrollWidth<=window.innerWidth'), 'the panel scrolls sideways on a phone'
    guest.screenshot(path=OUT + '/72-session-cards-phone.png', full_page=True)

    # the organiser sees who accepted and where the sheet is, and opens it
    adm.goto(BASE + f'/sessions/{sid}')
    adm.wait_for_selector('.page-tabs'); assert adm.locator('.page-tabs [data-tab]').count() == 4, 'details, people, sign-ups, announcements'
    adm.click('.page-tabs [data-tab=people]'); adm.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    apanel = adm.locator('section[aria-labelledby=h-sess-cards]')
    row = apanel.locator('.people-list li', has_text='Gość Sesji')
    expect(row).to_have_count(1)
    adm.screenshot(path=OUT + '/73-session-cards-organiser.png', full_page=True)
    row.locator('a', has_text='Harvey E2E').click(); adm.wait_for_url('**/c/*'); adm.wait_for_selector('.sheet')
    assert adm.url.endswith('/c/' + card), adm.url

    # a game master of the session by the organiser's word: the friend then opens the sheets of the others (here: the organiser's own)
    adm.goto(BASE + f'/sessions/{sid}?tab=people'); adm.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    row = adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji')
    menu(row, 'role-gm').click()
    expect(adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji').locator('.badge.gm')).to_have_count(1)
    guest.set_viewport_size({'width': 1280, 'height': 900}); guest.goto(BASE + f'/sessions/{sid}?tab=people'); guest.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    expect(guest.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji')).to_contain_text('MG')
    menu(adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji'), 'role-player').click()
    expect(adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji').locator('.badge.gm')).to_have_count(0)

    # the bell of the organiser says who accepted and opens the people tab
    adm.goto(BASE + '/notifications'); adm.wait_for_selector('.notif-list li')
    href = adm.locator('.notif-list li', has_text='przyjmuje zaproszenie').first.locator('a').get_attribute('href')
    assert href.endswith(f'/sessions/{sid}?tab=people'), href

    # an organiser who edits and walks away is asked first, and the save button is in view without scrolling
    adm.goto(BASE + f'/sessions/{sid}'); adm.wait_for_selector('input[name=title]')
    expect(adm.locator('.save-state.dirty')).to_have_count(0)
    adm.fill('input[name=title]', 'Zmieniony tytuł')
    expect(adm.locator('.save-state.dirty')).to_have_text('Niezapisane zmiany')
    box = adm.locator('.save-bar').bounding_box(); assert box['y'] + box['height'] <= 901, box
    asked = []
    adm.once('dialog', lambda d: (asked.append(d.message), d.dismiss()))
    adm.locator('.top a', has_text='Start').first.click(); adm.wait_for_timeout(300)
    assert asked and 'niezapisane' in asked[0].lower(), asked
    assert f'/sessions/{sid}' in adm.url, adm.url
    # a tab is not a way out: what was typed is still there on the other tab and back
    adm.click('.page-tabs [data-tab=people]'); adm.click('.page-tabs [data-tab=details]')
    expect(adm.locator('input[name=title]')).to_have_value('Zmieniony tytuł')
    adm.once('dialog', lambda d: d.accept())
    adm.locator('.top a', has_text='Start').first.click(); adm.wait_for_url(BASE + '/')

    # two limits: the players of the session and the places for the sign-up link; the second cannot be the larger
    adm.goto(BASE + f'/sessions/{sid}'); adm.wait_for_selector('input[name=capacity]')
    adm.fill('input[name=capacity]', '4'); adm.fill('input[name=signupCapacity]', '5')
    adm.click('.save-bar button.primary'); expect(adm.locator('.save-bar .msg.error')).to_contain_text('nie może być większy')
    adm.fill('input[name=signupCapacity]', '2'); adm.click('.save-bar button.primary'); expect(adm.locator('.save-bar .save-state')).to_have_text('Zapisano.')
    adm.goto(BASE + f'/sessions/{sid}?tab=signups'); adm.wait_for_selector('section[aria-labelledby=h-signup]')
    adm.click('button:has-text("Otwórz zapisy")'); adm.wait_for_selector('.limit-counters')
    expect(adm.locator('.limit-counters .signup-count')).to_contain_text('Zajęte miejsca: 0 z 2')
    expect(adm.locator('.limit-counters .session-count')).to_contain_text('Graczy na sesji: 1 z 4')
    adm.screenshot(path=OUT + '/74-session-signup-counters.png', full_page=True)

    # taking somebody out of the session: the friend loses the session, the organiser can invite again
    adm.goto(BASE + f'/sessions/{sid}?tab=people'); adm.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    row = adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji')
    menu(row, 'remove').click(); row.locator('.menu [data-action=remove]').click()
    expect(adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji')).to_have_count(0)
    assert call(guest, 'GET', f'/api/sessions/{sid}')['status'] == 404
    adm.screenshot(path=OUT + '/75-session-participant-removed.png', full_page=True)

    # a member of a campaign who was away from a session that took place: the organiser marks it, it drops out of their statistics
    cid = call(adm, 'POST', '/api/campaigns', {'name': 'Kampania nieobecności E2E', 'myRole': 'gm', 'people': []})['body']['campaign']['id']
    tok = call(adm, 'POST', f'/api/campaigns/{cid}/invite')['body']['invite']['token']
    assert call(guest, 'POST', f'/api/invites/{tok}/accept', {})['body']['joined'] is True
    away = call(adm, 'POST', '/api/sessions', {'campaignId': cid, 'date': '2026-03-07', 'time': '18:00', 'status': 'played', 'durationMin': 180})['body']['session']['id']
    call(adm, 'POST', '/api/sessions', {'campaignId': cid, 'date': '2026-03-14', 'time': '18:00', 'status': 'played', 'durationMin': 120})
    before = call(guest, 'GET', '/api/stats?year=2026')['body']['totals']['played']
    adm.goto(BASE + f'/sessions/{away}?tab=people'); adm.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    row = adm.locator('section[aria-labelledby=h-sess-cards] .people-list li', has_text='Gość Sesji')
    row.locator('.row-menu-btn').click()
    assert row.locator('.menu [data-action=remove]').count() == 0, 'a member of the campaign cannot be removed from one session'
    row.locator('.menu [data-action=absent]').click()
    expect(row.locator('.badge.absent')).to_have_text('nieobecny')
    row.locator('.row-menu-btn').click(); expect(row.locator('.menu [data-action=present]')).to_have_text('Przywróć obecność'); row.locator('.row-menu-btn').click()
    assert call(guest, 'GET', '/api/stats?year=2026')['body']['totals']['played'] == before - 1
    guest.goto(BASE + f'/sessions/{away}'); guest.wait_for_selector('.session-badges .badge.absent')
    guest.goto(BASE + f'/sessions/{away}?tab=people'); guest.wait_for_selector('section[aria-labelledby=h-sess-cards]')
    mine = guest.locator('section[aria-labelledby=h-sess-cards] .people-list li[data-absent="1"]')
    mine.locator('.row-menu-btn').click(); expect(mine.locator('.menu [data-action=present]')).to_have_text('Cofnij nieobecność')
    adm.screenshot(path=OUT + '/76-session-member-absent.png', full_page=True)
    mine.locator('.menu [data-action=present]').click()
    expect(guest.locator('section[aria-labelledby=h-sess-cards] .people-list li[data-absent="1"]')).to_have_count(0)
    assert call(guest, 'GET', '/api/stats?year=2026')['body']['totals']['played'] == before

    # somebody who has nothing to do with the session sees no panel at all
    assert call(adm, 'GET', f'/api/sessions/{sid}/cards')['status'] == 200
    anon = browser.new_context(locale='pl-PL').new_page(); anon.goto(BASE + '/')
    assert call(anon, 'GET', f'/api/sessions/{sid}/cards')['status'] in (401, 404)

    assert errors == [], errors
    print('session cards ok')
    browser.close()
