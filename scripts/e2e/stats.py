# The statistics page with "All years" (see scripts/e2e/run.sh). Runs after shots.py (seeds 2026) and news.py (saves the administrator's session); this adds 2025.
import os
import re
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
EMAIL = os.environ['CHRONO_EMAIL']
PW = os.environ['CHRONO_PASSWORD']
OUT = '/tmp/chronomancer-shots'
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
    # the session saved by news.py: the administrator's login is limited (10 per 15 minutes for all suites together)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.goto(BASE + '/')
    page.wait_for_selector('.nav')

    # 2025: three one-shots run by a game master typed in by name
    fate = next(s['id'] for s in call(page, 'GET', '/api/systems')['body']['systems'] if s['name'] == 'Fate')
    for d in ['2025-03-08', '2025-03-22', '2025-10-04']:
        r = call(page, 'POST', '/api/sessions', {'date': d, 'status': 'played', 'systemId': fate, 'title': f'Fate {d}', 'durationMin': 240, 'myRole': 'player', 'people': [{'name': 'Wojtek', 'role': 'gm'}]})
        assert r['status'] == 201, r

    page.goto(BASE + '/stats')
    page.wait_for_selector('.tiles')
    year_select = page.locator('select[name=year]')
    # the current year first, "All years" is the first choice and the years follow
    assert year_select.input_value() == '2026', year_select.input_value()
    assert year_select.locator('option').first.get_attribute('value') == 'all'
    expect(page.locator('#h-year')).to_have_count(0)  # no yearly chart inside one year
    expect(page.locator('.tile', has_text='Sesji na kampanię w tym roku')).to_have_count(1)
    expect(page.locator('#h-camps')).to_have_text('Kampanie z odbytymi sesjami w tym roku')
    expect(page.locator('table.data th', has_text='Sesji w roku')).to_have_count(1)

    year_select.select_option('all')
    expect(year_select).to_have_value('all')
    expect(page.locator('#h-year')).to_have_text('Sesje w latach')
    expect(page.locator('section[aria-labelledby=h-year] .cols .col')).to_have_count(2)  # 2025 and 2026
    expect(page.locator('section[aria-labelledby=h-year] .col-labels')).to_contain_text('2025')
    expect(page.locator('section[aria-labelledby=h-year] .col-labels')).to_contain_text('2026')
    expect(page.locator('.facts')).to_contain_text('Pierwsza sesja:')
    expect(page.locator('.facts')).to_contain_text('2025')
    expect(page.locator('.tile', has_text='Sesji na kampanię w tym roku')).to_have_count(0)
    expect(page.locator('.tile', has_text='Średnia długość kampanii')).to_have_count(1)
    expect(page.locator('.tile', has_text='Średnia długość sesji')).to_have_count(1)
    expect(page.locator('.tile', has_text='Najbardziej zajęty miesiąc')).to_have_count(1)
    expect(page.locator('#h-camps')).to_have_text('Kampanie z odbytymi sesjami')
    expect(page.locator('table.data th', has_text='Sesji w roku')).to_have_count(0)
    expect(page.locator('table.data th', has_text='Sesji łącznie')).to_have_count(1)
    expect(page.locator('#h-gms')).to_have_text('Najczęściej prowadzą dla Ciebie')
    expect(page.locator('section[aria-labelledby=h-gms] .hbar-label')).to_have_text(['Wojtek'])
    page.hover('section[aria-labelledby=h-year] .cols .col:nth-child(1)')
    page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/30-stats-all.png', full_page=True)

    # the pie of game systems: a slice for each bar, in the same colour; pointing at a slice names it and dims the rest
    pie = page.locator('section[aria-labelledby=h-system] .pie')
    bars = page.locator('section[aria-labelledby=h-system] .hbars li')
    n = bars.count()
    assert 2 <= n <= 6, n
    expect(pie.locator('path')).to_have_count(n)
    for i in range(n):
        assert pie.locator('path').nth(i).evaluate('e => getComputedStyle(e).fill') == bars.nth(i).locator('.hbar-fill').evaluate('e => getComputedStyle(e).backgroundColor')
    bars.nth(1).hover()
    expect(pie.locator('path.dim')).to_have_count(n - 1)
    box = pie.bounding_box()
    page.mouse.move(box['x'] + box['width'] * 0.6, box['y'] + box['height'] * 0.2)  # just right of the top: the first slice
    expect(pie).to_have_attribute('data-tip', re.compile(re.escape(bars.first.locator('.hbar-label').inner_text()) + r': \d+ \(\d+.?%\)'))
    page.screenshot(path=f'{OUT}/30b-stats-pie.png')

    # back to one year, and to the year that only has the one-shots: one system is no split, so no pie
    year_select.select_option('2025')
    expect(year_select).to_have_value('2025')
    expect(page.locator('.tile', has_text='Sesji na kampanię w tym roku')).to_have_count(1)
    expect(page.locator('#h-year')).to_have_count(0)
    expect(page.locator('.facts')).to_contain_text('Pierwsza sesja roku:')
    expect(page.locator('section[aria-labelledby=h-system] .hbars li')).to_have_count(1)
    expect(page.locator('.pie')).to_have_count(0)

    # a phone
    page.set_viewport_size({'width': 390, 'height': 800})
    year_select.select_option('all')
    expect(page.locator('#h-year')).to_have_count(1)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'the page scrolls sideways on a phone'
    page.screenshot(path=f'{OUT}/31-stats-all-phone.png', full_page=True)

    # English
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto(BASE + '/stats')
    page.evaluate("localStorage.setItem('erpegownik.lang','en')")
    page.reload()
    page.wait_for_selector('.tiles')
    expect(page.locator('select[name=year] option').first).to_have_text('All years')

    # 2024: eight systems, so the seventh and the eighth share the grey slice
    for i in range(8):
        sid = call(page, 'POST', '/api/systems', {'name': f'System {i + 1}'})['body']['system']['id']
        for d in range(9 - i):
            r = call(page, 'POST', '/api/sessions', {'date': f'2024-{i + 1:02d}-{d + 1:02d}', 'status': 'played', 'systemId': sid, 'title': '', 'myRole': 'player'})
            assert r['status'] == 201, r
    for theme in ['light', 'dark']:
        page.goto(BASE + '/stats')
        page.evaluate("t => localStorage.setItem('erpegownik.theme', t)", theme)
        page.reload()
        page.locator('select[name=year]').select_option('2024')
        expect(page.locator('.pie path')).to_have_count(7)
        expect(page.locator('.hbar-fill.pie-rest')).to_have_count(2)
        expect(page.locator('.pie-note')).to_have_text('Other (systems: 2): 5 (11%)')
        page.locator('section[aria-labelledby=h-system]').screenshot(path=f'{OUT}/32-stats-pie-{theme}.png')
    page.set_viewport_size({'width': 390, 'height': 800})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'the page scrolls sideways on a phone'
    page.locator('section[aria-labelledby=h-system]').screenshot(path=f'{OUT}/32-stats-pie-phone.png')

    browser.close()

bad = [e for e in errors if 'status of 4' not in e]
assert not bad, bad
print('stats ok')
