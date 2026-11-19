# The link to a read-only snapshot of a sheet: the owner makes it on "My sheets", a visitor with no account opens it (on a computer and on a
# phone), sees the sheet as it was and no notes, the owner refreshes the snapshot and finally turns the link off. New accounts only.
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

    # ---- the owner makes the link on "My sheets"
    o.goto(BASE + '/cards'); o.wait_for_selector('.card-item')
    item = o.locator('.card-item', has_text='Harvey Podgladowy')
    item.get_by_role('button', name='Udostępnij').click()
    expect(item.locator('.share-panel')).to_be_visible()
    o.screenshot(path=OUT + '/100-share-empty.png', full_page=True)
    item.get_by_role('button', name='Utwórz link').click()
    link = item.locator('.share-panel .copy-field input')
    expect(link).to_have_value(__import__('re').compile(r'/v/[A-Za-z0-9_-]{40,}$'))
    url = link.input_value()
    expect(item.locator('.share-panel')).to_contain_text('Migawka z')
    expect(item.locator('.share-outdated')).to_have_count(0)
    o.screenshot(path=OUT + '/101-share-link.png', full_page=True)

    # ---- a visitor with no account: the paper, the name, the numbers, no menu, no notes, no account name
    v_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    v = v_ctx.new_page(); watch(v)
    v.goto(url)
    v.wait_for_selector('.p-page')
    expect(v.locator('.p-head h1')).to_have_text('Harvey Podgladowy')
    page_text = v.locator('.print-root').inner_text()
    assert 'Detektyw z Arkham' in page_text or v.locator('.p-page textarea, .p-page input').count() == 0
    for hidden in ('Tajna notatka', 'Tego nikt nie ma zobaczyc', 'Wlasciciel Podgladu', 'podglad@example.test'):
        assert hidden not in v.content(), hidden
    expect(v.locator('.nav')).to_have_count(0)
    expect(v.locator('.p-page input, .p-page textarea, .p-page select')).to_have_count(0)   # nothing to type in
    v.screenshot(path=OUT + '/102-shared-desktop.png', full_page=True)

    # ---- the same on a phone: one column, enlarged
    ph_ctx = browser.new_context(viewport={'width': 390, 'height': 800}, locale='pl-PL')
    ph = ph_ctx.new_page(); watch(ph)
    ph.goto(url); ph.wait_for_selector('.p-page')
    cols = ph.evaluate("getComputedStyle(document.querySelector('.p-cols')).columnCount")
    assert cols == '1', cols
    assert ph.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'no sideways scroll on a phone'
    ph.screenshot(path=OUT + '/103-shared-phone.png')

    # ---- the sheet changes: the visitor still sees the old one, the owner is told, refreshing moves the snapshot (same link)
    values2 = dict(values, name='Harvey Zmieniony', str=80)
    assert call(o, 'PUT', f'/api/characters/{card}', {'values': values2})['status'] == 200
    v.reload(); v.wait_for_selector('.p-page')
    expect(v.locator('.p-head h1')).to_have_text('Harvey Podgladowy')
    o.goto(BASE + '/cards'); o.wait_for_selector('.card-item')
    item = o.locator('.card-item', has_text='Harvey Zmieniony')
    item.get_by_role('button', name='Udostępnij').click()
    expect(item.locator('.share-outdated')).to_be_visible()
    o.screenshot(path=OUT + '/104-share-outdated.png', full_page=True)
    item.get_by_role('button', name='Odśwież migawkę').click()
    expect(item.locator('.share-outdated')).to_have_count(0)
    assert item.locator('.share-panel .copy-field input').input_value() == url
    v.reload(); v.wait_for_selector('.p-page')
    expect(v.locator('.p-head h1')).to_have_text('Harvey Zmieniony')

    # ---- turning it off asks twice, then the link is dead for the visitor
    item.get_by_role('button', name='Wyłącz link').click()
    item.get_by_role('button', name='Na pewno?').click()
    expect(item.get_by_role('button', name='Utwórz link')).to_be_visible()
    v.reload(); v.wait_for_selector('.msg.error')
    expect(v.locator('.msg.error')).to_contain_text('nie działa')
    v.screenshot(path=OUT + '/105-shared-off.png')

    # ---- the light theme and English
    o.goto(BASE + '/cards'); o.wait_for_selector('.card-item')
    item = o.locator('.card-item', has_text='Harvey Zmieniony')
    item.get_by_role('button', name='Udostępnij').click(); item.get_by_role('button', name='Utwórz link').click()
    url2 = item.locator('.share-panel .copy-field input').input_value()
    assert url2 != url
    v.evaluate("localStorage.setItem('erpegownik.theme','light')")
    v.goto(url2); v.wait_for_selector('.p-page')
    v.screenshot(path=OUT + '/106-shared-light.png')

    print('page errors:', errors); assert not errors, errors
    browser.close()
