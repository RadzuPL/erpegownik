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
    for email in ('mg-vaesen@example.test', 'gracz-vaesen@example.test', 'gracz2-vaesen@example.test'):
        r = call(adm, 'POST', '/api/admin/users', {'email': email, 'password': PW, 'role': 'user', 'locale': 'pl'})
        assert r['status'] in (201, 409), r

    mg_ctx, mg = login(browser, 'mg-vaesen@example.test', 'Mistrz Vaesen')
    pl_ctx, pl = login(browser, 'gracz-vaesen@example.test', 'Gracz Vaesen')
    p2_ctx, p2 = login(browser, 'gracz2-vaesen@example.test', 'Gracz Drugi')

    # ---- the campaign: the game master owns it, the player joins by the link
    cid = call(mg, 'POST', '/api/campaigns', {'name': 'Kampania Vaesen E2E', 'myRole': 'gm', 'people': []})['body']['campaign']['id']
    token = call(mg, 'POST', f'/api/campaigns/{cid}/invite', {})['body']['invite']['token']
    assert call(pl, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True
    assert call(p2, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True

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


    # ---- Resources are rolled as that many dice, and nothing can be done about the roll afterwards (p. 22)
    assert call(pl, 'PUT', f'/api/characters/{ch}', {'values': {'name': 'Elsa Test', 'physique': 4, 'logic': 3, 'empathy': 2, 'resources': 3}})['status'] == 200
    pl.goto(BASE + f'/c/{ch}#abilities'); pl.reload(); pl.wait_for_selector('form.yz')   # the same document: a reload brings the values the API saved
    before = pl.locator('.rolllog li.roll').count()
    dice(pl, 1, 2, 3)
    pl.locator('[data-tip=resources] .rollbtn').click(); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 1)
    last = pl.locator('.rolllog li.roll').nth(0)
    assert last.locator('[data-yz=push]').count() == 0 and last.locator('[data-yz=luck]').count() == 0, 'a Resources roll cannot be pushed'
    expect(last).to_contain_text('Zasobność')
    pl.screenshot(path=OUT + '/vaesen-resources-roll.png', full_page=True)

    # ---- the questions after a Mystery open in a window over the page: Cancel changes nothing, two yes and Accept add two points (3 + 2)
    pl.goto(BASE + f'/c/{ch}#abilities'); pl.reload(); pl.wait_for_selector('button[name=adv-open]')
    pl.fill('input[name=xp]', '3')
    pl.click('button[name=adv-open]'); expect(pl.locator('[data-advancement]')).to_be_visible()
    expect(pl.locator('[data-advancement] input[type=checkbox]')).to_have_count(8)
    pl.locator('input[name=adv-took_part]').click(); pl.locator('input[name=adv-learned]').click()
    expect(pl.locator('[data-adv-points]')).to_have_attribute('data-adv-points', '2')
    pl.screenshot(path=OUT + '/vaesen-advancement.png')
    pl.click('button[name=adv-cancel]'); expect(pl.locator('[data-advancement]')).to_have_count(0)
    expect(pl.locator('input[name=xp]')).to_have_value('3')
    pl.click('button[name=adv-open]'); expect(pl.locator('[data-adv-points]')).to_have_attribute('data-adv-points', '0')
    pl.keyboard.press('Escape'); expect(pl.locator('[data-advancement]')).to_have_count(0)
    pl.click('button[name=adv-open]')
    pl.locator('input[name=adv-confronted]').click(); pl.locator('input[name=adv-remarkable]').click()
    pl.click('button[name=adv-accept]'); expect(pl.locator('[data-advancement]')).to_have_count(0)
    expect(pl.locator('input[name=xp]')).to_have_value('5')
    pl.wait_for_timeout(1800)
    v = call(pl, 'GET', f'/api/characters/{ch}')['body']['character']['values']
    assert v.get('xp') == 5 and not any(k.startswith('adv') for k in v), v
    # the backstory has a tab of its own
    pl.locator('.sec-nav button', has_text='Historia').click(); pl.fill('textarea[name=backstory]', 'Urodzona w Uppsali.')
    pl.wait_for_timeout(1800)
    assert call(pl, 'GET', f'/api/characters/{ch}')['body']['character']['values'].get('backstory') == 'Urodzona w Uppsali.'

    # ---- the cards of the campaign: the player pins the sheet, the game master opens it from the session and the browser's Back returns to the session
    assert call(pl, 'PUT', f'/api/campaigns/{cid}/character', {'characterId': ch})['status'] == 200
    sid = call(mg, 'POST', '/api/sessions', {'date': '2031-05-01', 'time': '18:00', 'status': 'planned', 'title': 'Sesja Vaesen E2E', 'campaignId': cid})['body']['session']['id']
    mg.goto(BASE + f'/sessions/{sid}?tab=people'); mg.wait_for_selector('.people-list')
    mg.locator('.people-list a', has_text='Elsa Test').first.click(); mg.wait_for_selector('.sheet')
    # the sheet has no Back button of its own (the design system): the browser's Back returns to the session
    mg.go_back()
    mg.wait_for_url(f'**/sessions/{sid}?tab=people'); mg.wait_for_selector('.people-list')

    # ---- a fellow player reads the basics of the card (the identity and the talents) and nothing else
    seen = call(p2, 'GET', f'/api/characters/{ch}')
    assert seen['status'] == 200 and seen['body']['character']['access'] == 'member', seen
    assert set(seen['body']['character']['values']) <= {'name', 'player', 'age_group', 'archetype', 'talents'}, seen['body']['character']['values']
    assert call(p2, 'PUT', f'/api/characters/{ch}', {'values': {'name': 'Zmiana'}})['status'] == 404
    p2.goto(BASE + f'/c/{ch}'); p2.wait_for_selector('.sheet')
    tabs2 = p2.locator('.sec-nav button').all_inner_texts()
    assert tabs2 == ['Postać'], tabs2
    assert p2.locator('[data-tip=physique]').count() == 0, 'no Attributes for a fellow player'
    p2.screenshot(path=OUT + '/vaesen-basics.png', full_page=True)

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
    # a member answers the questions of the headquarters: development points (p. 87)
    pl.click('button[name=adv-open]'); expect(pl.locator('[data-advancement] input[type=checkbox]')).to_have_count(7)
    pl.locator('input[name=adv-hq_scene]').click(); pl.locator('input[name=adv-contacts]').click()
    pl.screenshot(path=OUT + '/vaesen-hq-advancement.png')
    pl.click('button[name=adv-accept]'); expect(pl.locator('input[name=points]')).to_have_value('2')
    expect(pl.locator('.save.saved')).to_be_visible(timeout=8000)
    assert call(mg, 'GET', f'/api/characters/{copy[0]["id"]}')['body']['character']['values']['points'] == 2
    # a phone
    pl.set_viewport_size({'width': 390, 'height': 800}); pl.screenshot(path=OUT + '/vaesen-shared-phone.png', full_page=True)

    # ---- the headquarters is on the page of the session as well, so that the game master can set it from there
    mg.goto(BASE + f'/sessions/{sid}?tab=people'); mg.wait_for_selector('[data-panel=shared-cards]')
    expect(mg.locator('li[data-shared-kind=headquarters]')).to_be_visible()
    mg.screenshot(path=OUT + '/vaesen-session-people.png', full_page=True)

    # ---- the game master takes it out: nobody but the owner opens it any more
    mg.goto(BASE + f'/campaigns/{cid}?tab=people'); mg.wait_for_selector('li[data-shared-kind=headquarters]')
    mg.locator('li[data-shared-kind=headquarters] .row-menu-btn').click()
    mg.locator('[data-action=unset]').click(); mg.locator('[data-action=unset]').click()
    expect(mg.locator('li[data-shared-kind=headquarters]')).to_have_count(0)
    assert call(pl, 'GET', f'/api/characters/{copy[0]["id"]}')['status'] == 404

    # ---- a campaign of the game system Vaesen: the game master makes the Headquarters from the page of a session, with nothing of their own to offer
    sysid = call(mg, 'POST', '/api/systems', {'name': 'Vaesen. Mityczne istoty'})['body']['system']['id']
    cid2 = call(mg, 'POST', '/api/campaigns', {'name': 'Kampania Vaesen z systemem', 'myRole': 'gm', 'people': [], 'systemId': sysid})['body']['campaign']['id']
    sid2 = call(mg, 'POST', '/api/sessions', {'date': '2031-06-01', 'time': '18:00', 'status': 'planned', 'title': 'Druga sesja', 'campaignId': cid2})['body']['session']['id']
    mg.goto(BASE + f'/sessions/{sid2}?tab=people'); mg.wait_for_selector('[data-panel=shared-cards]')
    assert mg.locator('[data-shared-create=headquarters]').count() == 1, 'the game master can make a Headquarters here'
    mg.fill('input[name=shared-new-name]', 'Zamek Gyllencreutz'); mg.click('button[name=shared-create]')
    expect(mg.locator('li[data-shared-kind=headquarters]')).to_be_visible(timeout=8000)
    assert mg.locator('[data-shared-create]').count() == 0, 'one Headquarters per campaign'
    mg.screenshot(path=OUT + '/vaesen-session-create.png', full_page=True)
    assert call(pl, 'GET', f'/api/campaigns/{cid}/shared')['body']['creatable'] == [], 'a player makes nothing here'

    # ---- the owner of a shared card is told that others change it
    mg.click('[data-shared-open=headquarters] a'); mg.wait_for_selector('.sheet')
    expect(mg.locator('[data-shared-owner]')).to_contain_text('Kampania Vaesen z systemem')

    # ---- the table of Resources, the armour roll, the cover roll and the standard of living when bartering (pp. 73-74)
    assert call(pl, 'PUT', f'/api/characters/{ch}', {'values': {'name': 'Elsa Test', 'physique': 4, 'logic': 3, 'empathy': 2, 'resources': 5, 'manipulation': 1, 'armor_points': 4, 'armor_penalty': -2, 'cover': 3}})['status'] == 200
    pl.set_viewport_size({'width': 1280, 'height': 900})
    pl.goto(BASE + f'/c/{ch}#abilities'); pl.reload(); pl.wait_for_selector('form.yz')
    expect(pl.locator('[data-tip=living_mod]')).to_contain_text('1')      # Resources 5: +1 die, Capital 3
    expect(pl.locator('[data-tip=capital]')).to_contain_text('3')
    before = pl.locator('.rolllog li.roll').count()
    pl.goto(BASE + f'/c/{ch}#gear'); pl.reload(); pl.wait_for_selector('form.yz')
    dice(pl, 6, 2, 3, 6, 1, 2, 3)
    pl.locator('[data-tip=armor_points] .rollbtn').click(); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 1)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('4k6')
    pl.locator('[data-tip=cover] .rollbtn').click(); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 2)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('3k6')
    pl.select_option('select[name=yz-attribute]', 'empathy'); pl.select_option('select[name=yz-skill]', 'manipulation')
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(3)')      # Empathy 2 + Manipulation 1
    pl.click('button[name=yz-trade]'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(4)')   # + the modifier of the standard of living
    pl.select_option('select[name=yz-skill]', 'agility'); pl.select_option('select[name=yz-attribute]', 'physique')
    expect(pl.locator('button[name=yz-trade]')).to_have_count(0)
    pl.screenshot(path=OUT + '/vaesen-gear.png', full_page=True)


    # ---- bartering is one click on the modifier: Empathy + Manipulation + the modifier, as the player's side of an opposed test (p. 73)
    pl.goto(BASE + f'/c/{ch}#abilities'); pl.reload(); pl.wait_for_selector('form.yz')
    expect(pl.locator('[data-tip=living_standard]')).to_contain_text('Dobrobyt')     # Resources 5 (p. 73)
    pl.click('button[name=living_mod-opposed]')
    expect(pl.locator('select[name=yz-skill]')).to_have_value('manipulation')
    expect(pl.locator('button[name=yz-trade]')).to_have_attribute('aria-pressed', 'true')
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(4)')
    dice(pl, 6, 1, 1, 1)
    before = pl.locator('.rolllog li.roll').count()
    pl.click('form.yz button[type=submit]'); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 1)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('test przeciwstawny')

    # ---- round 5: Advantages, Gifts and Flaws, weapons with a skill, spending experience, the regeneration roll
    full = {'name': 'Elsa Test', 'physique': 3, 'precision': 2, 'logic': 3, 'empathy': 2, 'learning': 1, 'medicine': 1, 'ranged_combat': 2, 'xp': 7,
            'advantages': [{'adv_name': 'Znam bibliotekarza', 'adv_skill': 'learning'}, {'adv_name': 'Anioł mnie pobłogosławił', 'adv_skill': 'insight'}],
            'gifts': [{'_id': 'g1', 'gift_name': 'Uzdrowiciel', 'gift_kind': 'physical', 'gift_skill': 'medicine', 'gift_mod': 3}],
            'flaws': [{'_id': 'f1', 'flaw_name': 'Kuternoga', 'flaw_kind': 'physical', 'flaw_skill': 'agility', 'flaw_mod': -1},
                      {'_id': 'f2', 'flaw_name': 'Gangrena', 'flaw_kind': 'physical'}],
            'weapons': [{'weapon': 'Rewolwer', 'weapon_skill': 'ranged_combat', 'damage': '2', 'range': '0-1', 'weapon_mod': 1}]}
    assert call(pl, 'PUT', f'/api/characters/{ch}', {'values': full})['status'] == 200
    pl.goto(BASE + f'/c/{ch}#character'); pl.reload(); pl.wait_for_selector('form.yz')
    # an Advantage is offered for its own skill only, adds two dice, and is ticked used by the roll (pp. 42-43)
    pl.select_option('select[name=yz-attribute]', 'logic'); pl.select_option('select[name=yz-skill]', 'learning')
    opts = pl.locator('select[name=yz-advantage] option').all_inner_texts()
    assert opts == ['—', 'Znam bibliotekarza (+2)'], opts
    pl.select_option('select[name=yz-advantage]', '0'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(6)')   # 3 + 1 + 2
    before = pl.locator('.rolllog li.roll').count()
    pl.click('form.yz button[type=submit]'); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 1)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('Przewaga: Znam bibliotekarza')
    expect(pl.locator('input[name=advantages_0_adv_used]')).to_be_checked(timeout=8000)
    expect(pl.locator('select[name=yz-advantage]')).to_have_count(0)                    # nothing left for Learning
    # a Gift of the chosen skill is a chip with its dice (pp. 66-67)
    pl.select_option('select[name=yz-attribute]', 'precision'); pl.select_option('select[name=yz-skill]', 'medicine')
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(3)')
    pl.click('button[name=yz-gifts-0]'); expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(6)')
    pl.click('button[name=yz-gifts-0]')
    pl.screenshot(path=OUT + '/vaesen-round5-character.png', full_page=True)

    # the regeneration roll on Physique + Precision (the card is in a campaign: the server rolls, so the test follows the successes it got):
    # a success removes Gangrene, a second keeps the Gift; what is not picked: the Flaws stay for good, the Gift is lost (p. 88)
    pl.click('button[name=regen-open]'); expect(pl.locator('[data-dialog=regen]')).to_be_visible()
    expect(pl.locator('[data-dialog=regen] [data-regen]')).to_have_count(1)                # nothing mental to settle
    expect(pl.locator('[data-dialog=regen]')).to_contain_text('Kości: 5')
    expect(pl.locator('button[name=regen-accept]')).to_be_disabled()
    before = pl.locator('.rolllog li.roll').count()
    pl.click('button[name=regen-roll-physical]'); expect(pl.locator('.regen-got')).to_be_visible(timeout=8000)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('Regeneracja fizyczna')
    n = int(pl.locator('.regen-got').get_attribute('data-successes'))
    if n >= 1: pl.check('input[name=regen-flaw-f2]')
    if n >= 2: pl.check('input[name=regen-gift-g1]')
    if n <= 2: expect(pl.locator('input[name=regen-flaw-f1]')).to_be_disabled()      # no success left for it
    pl.screenshot(path=OUT + '/vaesen-regeneration.png', full_page=True)
    pl.click('button[name=regen-accept]'); expect(pl.locator('[data-dialog=regen]')).to_have_count(0)
    expect(pl.locator('.rolllog li.roll')).to_have_count(before + 2)                     # the roll and what it settled
    expect(pl.locator('.rolllog li.note').nth(0)).to_contain_text('Rzut na regenerację')
    pl.wait_for_timeout(1800)
    v = call(pl, 'GET', f'/api/characters/{ch}')['body']['character']['values']
    flaws = [(r['flaw_name'], r.get('flaw_permanent')) for r in v['flaws']]
    assert flaws == ([('Kuternoga', 1)] if n >= 1 else [('Kuternoga', 1), ('Gangrena', 1)]), (n, flaws)
    assert [(r['gift_name'], r.get('gift_permanent')) for r in v.get('gifts', [])] == ([('Uzdrowiciel', 1)] if n >= 2 else []), (n, v.get('gifts'))

    # a weapon's die picks its attack into the bar: its skill and its modifier; the combat actions open in a window (pp. 58-61)
    pl.goto(BASE + f'/c/{ch}#gear'); pl.reload(); pl.wait_for_selector('form.yz')
    pl.click('button[name=weapons_0_attack]')
    expect(pl.locator('select[name=yz-action]')).to_have_value('attack:0')
    expect(pl.locator('select[name=yz-skill]')).to_have_value('ranged_combat')
    expect(pl.locator('form.yz button[type=submit]')).to_contain_text('(5)')            # Precision 2 + Ranged 2 + revolver 1
    dice(pl, 6, 1, 1, 1, 1)
    before = pl.locator('.rolllog li.roll').count()
    pl.click('form.yz button[type=submit]'); expect(pl.locator('.rolllog li.roll')).to_have_count(before + 1)
    expect(pl.locator('.rolllog li.roll').nth(0)).to_contain_text('Atak: Rewolwer')
    pl.select_option('select[name=yz-action]', 'dodge'); expect(pl.locator('select[name=yz-skill]')).to_have_value('agility')
    pl.click('button[name=combat-open]'); expect(pl.locator('[data-dialog=combat]')).to_be_visible()
    expect(pl.locator('[data-combat=slow] tbody tr')).to_have_count(11); expect(pl.locator('[data-combat=fast] tbody tr')).to_have_count(15)
    pl.screenshot(path=OUT + '/vaesen-combat.png', full_page=True)
    pl.keyboard.press('Escape'); expect(pl.locator('[data-dialog=combat]')).to_have_count(0)

    # spending experience: 5 points raise a skill, 5 points buy a talent with a pasted description (p. 25); the log says so
    pl.goto(BASE + f'/c/{ch}#abilities'); pl.reload(); pl.wait_for_selector('button[name=spend-skill]')
    pl.click('button[name=spend-skill]'); pl.select_option('select[name=spend-which]', 'medicine')
    pl.screenshot(path=OUT + '/vaesen-spend-skill.png', full_page=True)
    pl.click('button[name=spend-accept]')
    expect(pl.locator('input[name=xp]')).to_have_value('2'); expect(pl.locator('input[name=medicine]')).to_have_value('2')
    expect(pl.locator('.rolllog li.note').nth(0)).to_contain_text('Rozwój: Medycyna')
    expect(pl.locator('button[name=spend-skill]')).to_have_count(0)                     # 2 points are not enough
    pl.fill('input[name=xp]', '5'); pl.click('button[name=spend-talent]')
    expect(pl.locator('button[name=spend-accept]')).to_be_disabled()                    # a talent needs a name
    pl.fill('input[name=spend-name]', 'Medium'); pl.fill('textarea[name=spend-desc]', 'Opis z podręcznika')
    pl.screenshot(path=OUT + '/vaesen-spend-talent.png', full_page=True)
    pl.click('button[name=spend-accept]'); expect(pl.locator('input[name=xp]')).to_have_value('0')
    pl.wait_for_timeout(1800)
    v = call(pl, 'GET', f'/api/characters/{ch}')['body']['character']['values']
    assert v['medicine'] == 2 and v['xp'] == 0, v
    assert v['talents'][-1]['talent_name'] == 'Medium' and v['talents'][-1]['talent_desc'] == 'Opis z podręcznika', v['talents']

    # ---- the creation wizard: a priest, young, 15 points for the Attributes, 10 for the skills and the Resources
    w = p2
    w.goto(BASE + '/cards/new'); w.wait_for_selector('select[name=system]')
    w.select_option('select[name=system]', label='Vaesen. Mityczne istoty'); w.select_option('select[name=variant]', label='Vaesen: Karta postaci')
    expect(w.locator('button[name=wizard]')).to_be_enabled(timeout=8000)
    w.click('button[name=wizard]'); w.wait_for_selector('.wizard [data-step=archetype]')
    assert w.locator('.wiz-type').count() == 10, 'ten archetypes in the book'
    expect(w.locator('button[name=wiz-next]')).to_be_disabled()
    w.click('.wiz-type[data-type=priest]'); w.screenshot(path=OUT + '/vaesen-wizard-archetype.png', full_page=True)
    assert w.locator('[data-wiz-summary]').count() == 0, 'nothing is chosen yet on the first step'
    w.click('button[name=wiz-next]'); w.wait_for_selector('[data-step=attributes]')
    summ = w.locator('[data-wiz-summary]'); expect(summ).to_contain_text('Archetyp'); expect(summ).to_contain_text('Ksiądz')
    assert w.locator('[data-step=attributes] .wiz-left').get_attribute('data-left') == '7', '15 points, 8 already given (two in each)'
    def more(name, times):
        for _ in range(times): w.click(f'button[aria-label="Więcej: {name}"]')
    more('Empatia', 3); more('Krzepa', 2); more('Koordynacja', 2)
    assert w.locator('[data-step=attributes] .wiz-left').get_attribute('data-left') == '0'
    expect(w.locator('button[aria-label="Więcej: Logika"]')).to_be_disabled()        # nothing left to give
    w.click('button[aria-label="Mniej: Koordynacja"]'); expect(w.locator('button[name=wiz-next]')).to_be_disabled()   # a point is unspent
    w.click('button[aria-label="Więcej: Koordynacja"]')
    w.screenshot(path=OUT + '/vaesen-wizard-attributes.png', full_page=True)
    w.click('button[name=wiz-next]'); w.wait_for_selector('[data-step=skills]')
    expect(summ).to_contain_text('Młoda'); expect(summ).to_contain_text('Empatia 5'); expect(summ).to_contain_text('Krzepa 4')
    assert w.locator('[data-step=skills] .wiz-left').get_attribute('data-left') == '10'
    more('Przenikliwość', 3); more('Czujność', 2); more('Uczoność', 2); more('Śledztwo', 2)
    expect(w.locator('button[aria-label="Więcej: Gibkość"]')).to_be_enabled()
    w.click('button[aria-label="Więcej: Zasobność"]')                                  # 4 -> 5, one point of the ten
    assert w.locator('[data-step=skills] .wiz-left').get_attribute('data-left') == '0'
    expect(w.locator('button[aria-label="Więcej: Zasobność"]')).to_be_disabled()
    w.screenshot(path=OUT + '/vaesen-wizard-skills.png', full_page=True)
    w.click('button[name=wiz-next]'); w.wait_for_selector('[data-step=story]')
    expect(summ).to_contain_text('Przenikliwość 3'); expect(summ.locator('div', has_text='Zasobność').locator('dd')).to_have_text('5'); expect(summ).to_contain_text('Empatia 5')
    w.screenshot(path=OUT + '/vaesen-wizard-summary.png', full_page=True)
    expect(w.locator('button[name=wiz-create]')).to_be_disabled()                       # a talent has to be picked
    expect(w.locator('.wiz-radio .wiz-desc').first).to_be_visible(); w.screenshot(path=OUT + '/vaesen-wizard-talents.png', full_page=True)
    w.fill('input[name=wiz-name]', 'Anders "Wielebny" Ek'); w.locator('input[name=wiz-talent]').first.check()
    w.fill('[name=wiz-motivation]', 'Chcę ocalić parafię')
    w.screenshot(path=OUT + '/vaesen-wizard-story.png', full_page=True)
    w.click('button[name=wiz-create]'); w.wait_for_url('**/c/*'); w.wait_for_selector('.sheet')
    made = w.url.rsplit('/', 1)[1]
    got = call(w, 'GET', f'/api/characters/{made}')['body']['character']['values']
    assert got['empathy'] == 5 and got['physique'] == 4 and got['precision'] == 4 and got['logic'] == 2, got
    assert got['insight'] == 3 and got['vigilance'] == 2 and got['learning'] == 2 and got['investigation'] == 2 and got['resources'] == 5, got
    assert got['archetype'] == 'Ksiądz' and got['age_group'].startswith('Młoda'), got
    assert got['talents'][0]['talent_name'] == 'Spowiednik' and got['talents'][0]['talent_desc'], got['talents']   # a row of the table, with its description
    assert got['name'] == 'Anders "Wielebny" Ek' and got['motivation'] == 'Chcę ocalić parafię', got
    w.screenshot(path=OUT + '/vaesen-wizard-result.png', full_page=True)
    w.set_viewport_size({'width': 390, 'height': 800}); w.goto(BASE + '/cards/new'); w.wait_for_selector('select[name=system]')
    w.select_option('select[name=system]', label='Vaesen. Mityczne istoty'); w.select_option('select[name=variant]', label='Vaesen: Karta postaci')
    expect(w.locator('button[name=wizard]')).to_be_enabled(timeout=8000); w.click('button[name=wizard]'); w.wait_for_selector('.wiz-type')
    assert w.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the wizard does not scroll sideways on a phone'
    w.screenshot(path=OUT + '/vaesen-wizard-phone.png', full_page=True)

    browser.close()

real = [e for e in errors if 'Failed to load resource' not in e]
assert not real, real
print('vaesen.py: ok')
