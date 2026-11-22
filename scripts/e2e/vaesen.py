# Vaesen in Chromium: the character sheet (the roll bar with Conditions of two kinds: the physical ones count for Physique and Precision,
# the mental ones for Logic and Empathy; a push ticks one of the kind of the rolled Attribute), and the shared headquarters card of a campaign
# (a player makes one and sends a copy to the game master, who sets it for everybody; a member opens it, edits it, and has no notes or
# settings tab on it; the game master takes it out again). New accounts only, made by the administrator whose session news.py saved.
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


def dice(p, *faces):
    """The dice of this page load, in the order they are drawn, all of them before the first roll (see the note in loop.py)."""
    p.evaluate("(w)=>{ window.__queue = w; }", [f - 1 for f in faces])


def login(browser, email, name):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    page = ctx.new_page(); watch(page)
    page.add_init_script("""(() => { const real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && window.__queue && window.__queue.length) { const c = window.__queue.splice(0, a.length); real(a); c.forEach((w,i)=>{ a[i]=w; }); return a; } return real(a); }; })();""")
    page.goto(BASE + '/login'); page.fill('input[name=email]', email); page.fill('input[name=password]', PW)
    page.click('button[type=submit]'); page.wait_for_selector('.nav')
    assert call(page, 'PATCH', '/api/auth/me', {'displayName': name})['status'] == 200
    return ctx, page


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    for email in ('mg-vaesen@example.test', 'gracz-vaesen@example.test'):
        r = call(adm, 'POST', '/api/admin/users', {'email': email, 'password': PW, 'role': 'user', 'locale': 'pl'})
        assert r['status'] in (201, 409), r

    mg_ctx, mg = login(browser, 'mg-vaesen@example.test', 'Mistrz Vaesen')
    pl_ctx, pl = login(browser, 'gracz-vaesen@example.test', 'Gracz Vaesen')

    # ---- the campaign: the game master owns it, the player joins by the link
    cid = call(mg, 'POST', '/api/campaigns', {'name': 'Kampania Vaesen E2E', 'myRole': 'gm', 'people': []})['body']['campaign']['id']
    token = call(mg, 'POST', f'/api/campaigns/{cid}/invite', {})['body']['invite']['token']
    assert call(pl, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True

    # ---- the character sheet: Conditions of two kinds in the roll bar
    ch = call(pl, 'POST', '/api/characters', {'templateId': 'vaesen-character'})['body']['character']['id']
    assert call(pl, 'PUT', f'/api/characters/{ch}', {'values': {'name': 'Elsa Test', 'physique': 4, 'logic': 3, 'empathy': 2}})['status'] == 200
    pl.goto(BASE + f'/c/{ch}'); pl.wait_for_selector('form.yz')
    entries = pl.locator('.rolllog li.roll')
    # a roll of Physique that fails, pushed: the physical Condition is the one to tick, never a mental one
    dice(pl, 1, 2, 3, 4, 6, 1, 1, 1)
    pl.select_option('select[name=yz-attribute]', 'physique'); pl.select_option('select[name=yz-skill]', '')
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(4)')
    pl.click('form.yz button[type=submit]'); expect(entries).to_have_count(1)
    entries.nth(0).locator('[data-yz=push]').click()
    offered = pl.locator('.roll-ask [data-condition]').evaluate_all('els => els.map(e => e.getAttribute("data-condition"))')
    assert offered == ['cond_exhausted', 'cond_battered', 'cond_wounded'], offered
    pl.screenshot(path=OUT + '/vaesen-push.png', full_page=True)
    pl.locator('[data-condition=cond_battered]').click(); expect(entries).to_have_count(2, timeout=8000)
    # the ticked Condition takes a die from the next roll of a physical Attribute, and none from a mental one
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(3)')
    pl.select_option('select[name=yz-attribute]', 'logic'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(3)')
    pl.select_option('select[name=yz-attribute]', 'precision'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(1)')
    pl.select_option('select[name=yz-attribute]', 'physique'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(3)')
    pl.wait_for_timeout(1800)   # the autosave waits 0.8 s
    stored = call(pl, 'GET', f'/api/characters/{ch}')['body']['character']['values']
    assert stored.get('cond_battered') is True and 'cond_angry' not in stored, stored
    pl.screenshot(path=OUT + '/vaesen-sheet.png', full_page=True)

    # ---- the headquarters: made by the player, a copy sent to the game master, set by the game master
    hq = call(pl, 'POST', '/api/characters', {'templateId': 'vaesen-headquarters'})['body']['character']['id']
    assert call(pl, 'PUT', f'/api/characters/{hq}', {'values': {'name': 'Dwór pod Lasem'}})['status'] == 200
    pl.goto(BASE + f'/campaigns/{cid}?tab=people'); pl.wait_for_selector('[data-panel=shared-cards]')
    assert pl.locator('[data-panel=shared-cards] button[name=shared-set]').count() == 0, 'a player cannot set it'
    pl.select_option('select[name=shared-card]', hq)
    pl.click('button[name=shared-send]'); expect(pl.locator('[data-panel=shared-cards] .msg.ok')).to_be_visible()
    pl.screenshot(path=OUT + '/vaesen-shared-player.png', full_page=True)

    mine = call(mg, 'GET', '/api/characters')['body']['characters']
    copy = [c for c in mine if c['templateId'] == 'vaesen-headquarters']
    assert len(copy) == 1, mine
    mg.goto(BASE + f'/campaigns/{cid}?tab=people'); mg.wait_for_selector('[data-panel=shared-cards]')
    mg.select_option('select[name=shared-card]', copy[0]['id'])
    mg.click('button[name=shared-set]'); expect(mg.locator('li[data-shared-kind=headquarters]')).to_be_visible()
    mg.screenshot(path=OUT + '/vaesen-shared-gm.png', full_page=True)

    # ---- the player opens it, changes it, and has neither notes nor settings on it
    pl.goto(BASE + f'/campaigns/{cid}?tab=people'); pl.wait_for_selector('li[data-shared-kind=headquarters]')
    pl.click('[data-shared-open=headquarters] a'); pl.wait_for_selector('.sheet')
    tabs = pl.locator('.sec-nav button').all_inner_texts()
    assert not any(x in ('Notatki', 'Ustawienia') for x in tabs), tabs
    pl.fill('input[name=name]', 'Dwór pod Lasem (gotowy)')
    expect(pl.locator('.save.saved')).to_be_visible(timeout=8000)
    assert call(mg, 'GET', f'/api/characters/{copy[0]["id"]}')['body']['character']['values']['name'] == 'Dwór pod Lasem (gotowy)'
    pl.screenshot(path=OUT + '/vaesen-shared-edit.png', full_page=True)
    # a phone
    pl.set_viewport_size({'width': 390, 'height': 800}); pl.screenshot(path=OUT + '/vaesen-shared-phone.png', full_page=True)

    # ---- the game master takes it out: nobody but the owner opens it any more
    mg.goto(BASE + f'/campaigns/{cid}?tab=people'); mg.wait_for_selector('li[data-shared-kind=headquarters]')
    mg.locator('li[data-shared-kind=headquarters] .row-menu-btn').click()
    mg.locator('[data-action=unset]').click(); mg.locator('[data-action=unset]').click()
    expect(mg.locator('li[data-shared-kind=headquarters]')).to_have_count(0)
    assert call(pl, 'GET', f'/api/characters/{copy[0]["id"]}')['status'] == 404

    browser.close()

real = [e for e in errors if 'Failed to load resource' not in e]
assert not real, real
print('vaesen.py: ok')
