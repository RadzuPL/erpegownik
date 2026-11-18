# Seeds a year of sessions through the API and saves screenshots of every page (see scripts/e2e/run.sh).
# The seed dates assume the current year is 2026; the screens that need "today" show the real date.
import json, sys, random
from playwright.sync_api import sync_playwright

import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
EMAIL = os.environ['CHRONO_EMAIL']
PW = os.environ['CHRONO_PASSWORD']
OUT = '/tmp/chronomancer-shots'
random.seed(7)
errors = []

def call(page, method, path, body=None):
    return page.evaluate(
        """async ([m, p, b]) => {
          const r = await fetch(p, {method: m, headers: b ? {'Content-Type': 'application/json'} : {}, body: b ? JSON.stringify(b) : undefined});
          const t = await r.text();
          return {status: r.status, body: t ? JSON.parse(t) : null};
        }""", [method, path, body])

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.goto(BASE + '/')
    page.wait_for_selector('.landing')   # a visitor stays on the start page: the description of the app and the sign-in box
    page.screenshot(path=f'{OUT}/00-login.png')
    page.fill('input[name=email]', EMAIL)
    page.fill('input[name=password]', PW)
    page.click('button[type=submit]')
    page.wait_for_selector('.nav')
    page.screenshot(path=f'{OUT}/01-home-empty.png')

    # --- seed ---
    sysid = {n: call(page, 'POST', '/api/systems', {'name': n})['body']['system']['id'] for n in ['Zew Cthulhu 7e', 'D&D 5e', 'Mag: Wstąpienie', 'Fate']}
    cz = call(page, 'POST', '/api/campaigns', {'name': 'Maski Nyarlathotepa', 'systemId': sysid['Zew Cthulhu 7e'], 'status': 'active', 'myRole': 'gm', 'people': [{'name': 'Ola', 'role': 'player'}, {'name': 'Kuba', 'role': 'player'}, {'name': 'Marta', 'role': 'player'}]})
    assert cz['status'] == 201, cz
    cz = cz['body']['campaign']['id']
    dnd = call(page, 'POST', '/api/campaigns', {'name': 'Zaginiona kopalnia', 'systemId': sysid['D&D 5e'], 'myRole': 'player', 'people': [{'name': 'Wojtek', 'role': 'gm'}, {'name': 'Ola', 'role': 'player'}]})['body']['campaign']['id']
    mage = call(page, 'POST', '/api/campaigns', {'name': 'Zakon Świtu', 'systemId': sysid['Mag: Wstąpienie'], 'myRole': 'gm', 'status': 'paused', 'people': [{'name': 'Kuba', 'role': 'player'}]})['body']['campaign']['id']
    plan = [
        (cz, ['2026-01-10', '2026-01-24', '2026-02-14', '2026-03-14', '2026-03-28', '2026-04-11', '2026-05-09', '2026-06-13', '2026-09-12', '2026-10-10']),
        (dnd, ['2026-02-05', '2026-02-19', '2026-03-05', '2026-04-02', '2026-06-18', '2026-07-02', '2026-08-06']),
        (mage, ['2026-01-17', '2026-05-23', '2026-11-07']),
    ]
    for cid, dates in plan:
        for i, d in enumerate(dates):
            r = call(page, 'POST', '/api/sessions', {'campaignId': cid, 'date': d, 'time': '18:00', 'durationMin': random.choice([180, 240, 270, 300]) if i % 4 else None, 'status': 'played', 'title': f'Sesja {i+1}'})
            assert r['status'] == 201, r
    # one-shots
    call(page, 'POST', '/api/sessions', {'date': '2026-08-22', 'status': 'played', 'systemId': sysid['Fate'], 'title': 'Fate na konwencie', 'durationMin': 240, 'myRole': 'player', 'people': [{'name': 'Ola', 'role': 'player'}]})
    call(page, 'POST', '/api/sessions', {'date': '2026-12-05', 'time': '17:30', 'status': 'planned', 'systemId': sysid['Zew Cthulhu 7e'], 'title': 'Jednorazówka: Dom na wzgórzu', 'myRole': 'gm', 'capacity': 5})
    # overdue and upcoming
    call(page, 'POST', '/api/sessions', {'campaignId': cz, 'date': '2026-11-07', 'time': '19:00', 'status': 'planned', 'title': 'Sesja po terminie'})
    call(page, 'POST', '/api/sessions', {'campaignId': cz, 'date': '2026-11-14', 'time': '18:00', 'status': 'planned', 'title': 'Sesja 11'})
    call(page, 'POST', '/api/sessions', {'campaignId': dnd, 'date': '2026-11-21', 'time': '16:00', 'status': 'planned', 'title': 'Poziom 5'})
    call(page, 'POST', '/api/sessions', {'campaignId': dnd, 'date': '2026-11-21', 'time': '20:00', 'status': 'planned', 'title': 'Dogrywka'})
    call(page, 'POST', '/api/sessions', {'campaignId': dnd, 'date': '2026-11-21', 'time': '22:00', 'status': 'planned', 'title': 'Trzecia tego dnia'})
    call(page, 'POST', '/api/busy', {'date': '2026-11-12'})
    call(page, 'POST', '/api/busy', {'date': '2026-11-18', 'fromTime': '17:00', 'toTime': '21:00'})

    def shot(name, path, wait='.page', full=True):
        page.goto(BASE + path)
        page.wait_for_selector(wait)
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/{name}.png', full_page=full)

    shot('02-home', '/')
    shot('03-sessions', '/sessions')
    shot('04-session-new', '/sessions/new?date=2026-11-20&back=/sessions')
    shot('05-campaigns', '/campaigns')
    shot('06-campaign', f'/campaigns/{cz}')
    shot('06b-campaign-people', f'/campaigns/{cz}?tab=people', wait='#h-camp-members')
    shot('06c-campaign-sessions', f'/campaigns/{cz}?tab=sessions', wait='#h-camp-sessions')
    shot('07-calendar', '/calendar?m=2026-11&d=2026-11-21')
    shot('08-stats', '/stats?x=1')
    page.goto(BASE + '/stats')
    page.wait_for_selector('.tiles')
    # hover a column to see the tooltip
    page.hover('.cols .col:nth-child(3)')
    page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/09-stats-tip.png', full_page=False)
    shot('10-account', '/account')
    shot('11-admin-users', '/admin/users')
    shot('12-admin-settings', '/admin/settings')

    # light theme + mobile
    page.evaluate("localStorage.setItem('erpegownik.theme','light')")
    shot('13-stats-light', '/stats')
    shot('14-calendar-light', '/calendar?m=2026-11&d=2026-11-21')
    page.evaluate("localStorage.setItem('erpegownik.theme','dark')")
    shot('15-stats-dark', '/stats')
    shot('16-calendar-dark', '/calendar?m=2026-11&d=2026-11-21')
    page.evaluate("localStorage.removeItem('erpegownik.theme')")
    m = browser.new_context(viewport={'width': 390, 'height': 800}, storage_state=ctx.storage_state())
    mp = m.new_page()
    mp.on('pageerror', lambda e: errors.append(f'mobile pageerror: {e}'))
    for name, path, sel in [('20-m-home', '/', '.page'), ('21-m-calendar', '/calendar?m=2026-11&d=2026-11-21', '.cal'), ('22-m-stats', '/stats', '.tiles'), ('23-m-session', '/sessions/new', 'form')]:
        mp.goto(BASE + path)
        mp.wait_for_selector(sel)
        mp.wait_for_timeout(300)
        mp.screenshot(path=f'{OUT}/{name}.png', full_page=True)
    browser.close()

real = [e for e in errors if 'Failed to load resource' not in e]
print('console errors:', real)
sys.exit(1 if real else 0)
