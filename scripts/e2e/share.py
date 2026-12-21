# The two links to a sheet (always current, and a snapshot): the owner makes them in the "Udostępnij" panel on "My sheets", a visitor with no
# account opens one (on a computer and on a phone) and sees the real sheet read only, as a GM does, with no notes and no settings; the live one
# follows the sheet, the snapshot stays until refreshed, and turning a link off kills it. New accounts only.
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


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'podglad@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    o = ctx.new_page(); watch(o)
    o.goto(BASE + '/login'); o.fill('input[name=email]', 'podglad@example.test'); o.fill('input[name=password]', PW)
    o.click('button[type=submit]'); o.wait_for_selector('.nav')
    assert call(o, 'PATCH', '/api/auth/me', {'displayName': 'Wlasciciel Podgladu'})['status'] == 200
    card = call(o, 'POST', '/api/characters', {'templateId': 'coc7-modern'})['body']['character']['id']
    values = {'name': 'Harvey Podgladowy', 'str': 55, 'con': 60, 'siz': 65, 'dex': 70, 'pow': 55, 'edu': 80, 'age': 45, 'description': 'Detektyw z Arkham'}
    assert call(o, 'PUT', f'/api/characters/{card}', {'values': values})['status'] == 200
    assert call(o, 'POST', f'/api/characters/{card}/notes', {'title': 'Tajna notatka', 'body': 'Tego nikt nie ma zobaczyc'})['status'] in (200, 201)

    re = __import__('re')
    # ---- the owner makes the links in the one panel on "My sheets"
    o.goto(BASE + '/cards'); o.wait_for_selector('.card-item')
    item = o.locator('.card-item', has_text='Harvey Podgladowy')
    item.get_by_role('button', name='Udostępnij').click()
    panel = item.locator('.share-panel')
    expect(panel).to_be_visible()
    expect(panel.locator('input[name=send-to]')).to_be_visible()   # one field for the recipient
    expect(item.get_by_role('button', name='Wyślij kopię')).to_have_count(0)   # no separate button any more
    o.screenshot(path=OUT + '/100-share-empty.png', full_page=True)
    live_row = panel.locator('.share-link[data-kind=live]'); snap_row = panel.locator('.share-link[data-kind=snapshot]')
    live_row.get_by_role('button', name='Utwórz').click()
    live_input = live_row.locator('.copy-field input')
    expect(live_input).to_have_value(re.compile(r'/v/[A-Za-z0-9_-]{40,}$'))
    live_url = live_input.input_value()
    snap_row.get_by_role('button', name='Utwórz').click()
    snap_input = snap_row.locator('.copy-field input')
    expect(snap_input).to_have_value(re.compile(r'/v/[A-Za-z0-9_-]{40,}$'))
    snap_url = snap_input.input_value()
    assert live_url != snap_url
    expect(snap_row).to_contain_text('Stan z')
    expect(panel.locator('.share-outdated')).to_have_count(0)
    o.screenshot(path=OUT + '/101-share-links.png', full_page=True)
    o.evaluate("localStorage.setItem('erpegownik.theme','dark')"); o.reload(); o.wait_for_selector('.card-item')
    o.locator('.card-item', has_text='Harvey Podgladowy').get_by_role('button', name='Udostępnij').click(); o.wait_for_selector('.share-link .copy-field input')
    o.screenshot(path=OUT + '/101b-share-links-dark.png', full_page=True)
    o.set_viewport_size({'width': 390, 'height': 900})
    assert o.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'the share panel does not scroll sideways on a phone'
    o.screenshot(path=OUT + '/101c-share-links-phone.png', full_page=True)
    o.set_viewport_size({'width': 1280, 'height': 900})
    o.evaluate("localStorage.removeItem('erpegownik.theme')")

    # ---- a visitor with no account: the real sheet, read only, no menu of a member, no notes, no settings, no account name
    v_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    v = v_ctx.new_page(); watch(v)
    v.goto(live_url)
    v.wait_for_selector('.sheet')
    expect(v.locator('.sheet-title strong')).to_have_text('Harvey Podgladowy')
    expect(v.locator('.readonly-note')).to_contain_text('taką, jaka jest teraz')
    expect(v.locator('fieldset#sheet-panel')).to_have_attribute('disabled', '')
    expect(v.locator('fieldset#sheet-panel input').first).to_be_disabled()
    tabs = v.locator('.sec-nav [role=tab]').all_inner_texts()
    assert tabs and 'Notatki' not in tabs and 'Ustawienia' not in tabs, tabs
    assert v.locator('.rollbar, .roll-bar, .rolls').count() == 0, 'a visitor has no dice'
    for hidden in ('Tajna notatka', 'Tego nikt nie ma zobaczyc', 'Wlasciciel Podgladu', 'podglad@example.test'):
        assert hidden not in v.content(), hidden
    expect(v.locator('.nav')).to_have_count(0)
    expect(v.locator('.sheet button:has-text("Wróć"), .sheet a:has-text("Wróć")')).to_have_count(0)
    v.screenshot(path=OUT + '/102-shared-desktop.png', full_page=True)

    # ---- the same on a phone: no sideways scroll
    ph_ctx = browser.new_context(viewport={'width': 390, 'height': 800}, locale='pl-PL')
    ph = ph_ctx.new_page(); watch(ph)
    ph.goto(live_url); ph.wait_for_selector('.sheet')
    assert ph.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'no sideways scroll on a phone'
    ph.screenshot(path=OUT + '/103-shared-phone.png')

    # ---- the snapshot looks the same on a computer, with the date of its state
    s_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    sv = s_ctx.new_page(); watch(sv)
    sv.goto(snap_url); sv.wait_for_selector('.sheet')
    expect(sv.locator('.readonly-note')).to_contain_text('stan z')

    # ---- the sheet changes: the live link follows it at once, the snapshot stays, the owner is told, refreshing moves the snapshot (same link)
    values2 = dict(values, name='Harvey Zmieniony', str=80)
    assert call(o, 'PUT', f'/api/characters/{card}', {'values': values2})['status'] == 200
    v.reload(); v.wait_for_selector('.sheet')
    expect(v.locator('.sheet-title strong')).to_have_text('Harvey Zmieniony')
    sv.reload(); sv.wait_for_selector('.sheet')
    expect(sv.locator('.sheet-title strong')).to_have_text('Harvey Podgladowy')
    o.goto(BASE + '/cards'); o.wait_for_selector('.card-item')
    item = o.locator('.card-item', has_text='Harvey Zmieniony')
    item.get_by_role('button', name='Udostępnij').click()
    panel = item.locator('.share-panel'); snap_row = panel.locator('.share-link[data-kind=snapshot]'); live_row = panel.locator('.share-link[data-kind=live]')
    expect(snap_row.locator('.share-outdated')).to_be_visible()
    expect(live_row.locator('.share-outdated')).to_have_count(0)
    o.screenshot(path=OUT + '/104-share-outdated.png', full_page=True)
    snap_row.get_by_role('button', name='Odśwież').click()
    expect(snap_row.locator('.share-outdated')).to_have_count(0)
    assert snap_row.locator('.copy-field input').input_value() == snap_url
    sv.reload(); sv.wait_for_selector('.sheet')
    expect(sv.locator('.sheet-title strong')).to_have_text('Harvey Zmieniony')

    # ---- turning one off asks twice, then that link is dead and the other still works
    live_row.get_by_role('button', name='Wyłącz').click()
    live_row.get_by_role('button', name='Na pewno?').click()
    expect(live_row.get_by_role('button', name='Utwórz')).to_be_visible()
    v.reload(); v.wait_for_selector('.center')
    expect(v.locator('.center')).to_contain_text('nie działa')
    v.screenshot(path=OUT + '/105-shared-off.png')
    sv.reload(); sv.wait_for_selector('.sheet')

    # ---- the light theme
    v.evaluate("localStorage.setItem('erpegownik.theme','light')")
    v.goto(snap_url); v.wait_for_selector('.sheet')
    v.screenshot(path=OUT + '/106-shared-light.png')

    print('page errors:', errors); assert not errors, errors
    browser.close()
