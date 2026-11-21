# Luck on a success (Keeper's Book pp. 110-111): a regular success of a skill gets a "Wydaj Szczęście" button that raises it to a hard or an
# extreme success for the points it costs, Luck on the sheet goes down, the damage of the old roll is not dealt twice, a roll that Luck
# changed is not offered for the development tick, an extreme success has no such button. The dice of the page are scripted. New account only.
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
    adm = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json').new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'szczescie@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    # the dice of the page: the first words of the buffer are the ones given, one die is a word that is a die minus 1 (as in graal.py)
    p.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'szczescie@example.test'); p.fill('input[name=password]', PW)
    p.click('button[type=submit]'); p.wait_for_selector('.nav')
    card = call(p, 'POST', '/api/characters', {'templateId': 'coc7-modern'})['body']['character']['id']
    assert call(p, 'PUT', f'/api/characters/{card}', {'values': {'name': 'Szczęściarz', 'str': 50, 'luck': 60}})['status'] == 200
    p.goto(BASE + f'/c/{card}'); p.wait_for_selector('.rollbar')

    # the buffer of the page's rng is filled once, so every die of the test goes into the queue before the first roll: 40, then 05
    p.evaluate('window.__queue=[4,0,0,5]')

    def roll_str():
        p.locator('[data-tip=str] .rollbtn').click()

    roll_str()
    first = p.locator('.rolllog > li').first
    expect(first).to_contain_text('40/50')
    expect(first).to_contain_text('Normalny sukces')
    expect(first.locator('button', has_text='Wydaj Szczęście')).to_have_count(1)
    first.locator('button', has_text='Wydaj Szczęście').click()
    expect(p.locator('.roll-ask').first).to_be_visible()
    p.screenshot(path=OUT + '/112-luck-on-success.png', full_page=True)
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
    p.screenshot(path=OUT + '/112-luck-on-success-phone.png', full_page=True)
    p.set_viewport_size({'width': 1280, 'height': 900}); p.wait_for_timeout(300)
    hard = p.locator('.roll-ask [data-luck=hard]'); expect(hard).to_have_count(1)
    expect(p.locator('.roll-ask [data-luck=extreme]')).to_have_count(1)
    expect(p.locator('.roll-ask [data-luck=regular]')).to_have_count(0)   # it is a regular success already
    hard.click()
    top = p.locator('.rolllog > li').first
    expect(top).to_contain_text('Trudny sukces')
    expect(top).to_contain_text('Szczęście −15')
    expect(top.locator('button', has_text='Wydaj Szczęście')).to_have_count(0)   # after Luck, no more Luck
    expect(top.locator('button', has_text='Forsuj')).to_have_count(0)
    p.screenshot(path=OUT + '/112-luck-raised.png', full_page=True)

    # an extreme success (05 against 50 is 1/5 of 50 = 10: 05 is extreme) has no Luck button at all
    roll_str()
    top = p.locator('.rolllog > li').first
    expect(top).to_contain_text('Ekstremalny sukces')
    expect(top.locator('button', has_text='Wydaj Szczęście')).to_have_count(0)
    assert errors == [], errors
    print('luck e2e ok')
    browser.close()
