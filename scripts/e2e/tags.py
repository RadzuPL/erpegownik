# Tags and quick filters of *My sheets*: tags given on a sheet's row (chips to tap and a field for a new one), the bar of tag chips
# that filters the list (several tags narrow it), the system and campaign filters, "No tag", the filters remembered after a reload,
# renaming and deleting a tag, and the same on a phone width. New account only.
from playwright.sync_api import sync_playwright, expect
import os
BASE = os.environ.get('CHRONO_URL', 'http://127.0.0.1:8099')
OUT = '/tmp/chronomancer-shots'
PW = 'tymczasowe-haslo-tagi'
errors = []


def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)


def call(page, method, path, body=None):
    return page.evaluate(
        """async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",
        [method, path, body],
    )


def names(page):
    return sorted(page.locator('.cards .card-main strong').all_inner_texts())


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHRONO_CHROME') or None)
    state = OUT + '/admin-state.json'
    adm = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', **({'storage_state': state} if os.path.exists(state) else {})).new_page(); watch(adm)
    adm.goto(BASE + '/')
    adm.wait_for_selector('.nav, input[name=email]')
    if adm.locator('.nav').count() == 0:
        adm.fill('input[name=email]', os.environ['CHRONO_EMAIL']); adm.fill('input[name=password]', os.environ['CHRONO_PASSWORD'])
        adm.click('button[type=submit]')
    adm.wait_for_selector('.nav')
    r = call(adm, 'POST', '/api/admin/users', {'email': 'tagi@example.test', 'password': PW, 'role': 'user', 'locale': 'pl'})
    assert r['status'] in (201, 409), r

    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL')
    p = ctx.new_page(); watch(p)
    p.goto(BASE + '/login'); p.fill('input[name=email]', 'tagi@example.test'); p.fill('input[name=password]', PW); p.click('button[type=submit]'); p.wait_for_selector('.nav')

    # four sheets in two systems, one of them in a campaign
    ids = {}
    for name, tpl in [('Harvey', 'coc7-modern'), ('Zofia', 'coc7-modern'), ('Gerda', 'vaesen-character'), ('Bartek', 'vaesen-character')]:
        cid = call(p, 'POST', '/api/characters', {'templateId': tpl})['body']['character']['id']
        assert call(p, 'PUT', '/api/characters/' + cid, {'values': {'name': name}})['status'] == 200
        ids[name] = cid
    camp = call(p, 'POST', '/api/campaigns', {'name': 'Kampania Wrocław', 'myRole': 'player', 'people': []})['body']['campaign']['id']
    assert call(p, 'PUT', f'/api/campaigns/{camp}/character', {'characterId': ids['Zofia']})['status'] == 200

    p.goto(BASE + '/cards'); p.wait_for_selector('.card-item')
    assert names(p) == ['Bartek', 'Gerda', 'Harvey', 'Zofia']
    expect(p.locator('.tag-bar .tag-chip')).to_have_count(0)   # no tags yet, so not even "No tag"

    def row(name):
        return p.locator('.card-item', has=p.locator(f'.card-main strong:text-is("{name}")'))

    # tags are given on the row: a new one through the field, an existing one by a tap
    row('Harvey').locator('[data-action=tags]').click()
    ed = p.locator('.tag-editor')
    ed.locator('input[name=new-tag]').fill('Aktywne'); ed.locator('input[name=new-tag]').press('Enter')
    expect(ed.locator('.tag-chip.on[data-tag="Aktywne"]')).to_be_visible()
    ed.locator('input[name=new-tag]').fill('NPC'); ed.locator('button[type=submit]').click()
    expect(ed.locator('.tag-chip.on')).to_have_count(2)
    expect(row('Harvey').locator('.tag-label')).to_have_count(2)
    row('Zofia').locator('[data-action=tags]').click()
    expect(p.locator('.tag-editor')).to_have_count(1)                     # one open at a time
    p.locator('.tag-editor .tag-chip[data-tag="Aktywne"]').click()
    expect(p.locator('.tag-editor .tag-chip.on[data-tag="Aktywne"]')).to_be_visible()
    row('Gerda').locator('[data-action=tags]').click()
    p.locator('.tag-editor .tag-chip[data-tag="Aktywne"]').click()
    expect(p.locator('.tag-editor .tag-chip.on[data-tag="Aktywne"]')).to_be_visible()
    row('Gerda').locator('[data-action=tags]').click()
    expect(p.locator('.tag-editor')).to_have_count(0)
    p.screenshot(path=OUT + '/tags-list.png', full_page=True)

    # the chips filter: one tag, then two (both must be on the sheet), then "No tag"
    expect(p.locator('[data-filter-tag="Aktywne"] .tag-n')).to_have_text('3')
    p.click('[data-filter-tag="Aktywne"]')
    assert names(p) == ['Gerda', 'Harvey', 'Zofia'], names(p)
    expect(p.locator('.tag-bar-end [role=status]')).to_have_text('Widać 3 z 4')
    p.click('[data-filter-tag="NPC"]')
    assert names(p) == ['Harvey'], names(p)
    p.click('[data-filter-tag=""]')
    assert names(p) == ['Bartek'], names(p)
    expect(p.locator('.tag-bar .tag-chip.on')).to_have_count(1)
    p.click('[data-filter-tag=""]')

    # system and campaign next to the tags; all of them remembered after a reload (the search is not)
    p.click('[data-filter-tag="Aktywne"]')
    p.select_option('select[name=card-system]', value='vaesen')
    assert names(p) == ['Gerda'], names(p)
    p.select_option('select[name=card-system]', value='')
    p.select_option('select[name=card-campaign]', label='Kampania Wrocław')
    assert names(p) == ['Zofia'], names(p)
    p.fill('input[name=card-search]', 'zzz')
    expect(p.locator('text=Żadna karta nie pasuje do filtrów.')).to_be_visible()
    p.reload(); p.wait_for_selector('.card-item')
    expect(p.locator('select[name=card-campaign]')).to_have_value(camp)
    expect(p.locator('[data-filter-tag="Aktywne"]')).to_have_attribute('aria-pressed', 'true')
    expect(p.locator('input[name=card-search]')).to_have_value('')
    assert names(p) == ['Zofia'], names(p)
    p.select_option('select[name=card-campaign]', value='-')
    assert names(p) == ['Gerda', 'Harvey'], names(p)
    p.click('[data-action=clear-filters]')
    assert names(p) == ['Bartek', 'Gerda', 'Harvey', 'Zofia']

    # a sheet whose tags are open stays in view while a tap takes it out of the filter
    p.click('[data-filter-tag="NPC"]')
    row('Harvey').locator('[data-action=tags]').click()
    p.locator('.tag-editor .tag-chip[data-tag="NPC"]').click()
    expect(p.locator('.tag-editor .tag-chip.on')).to_have_count(1)
    assert names(p) == ['Harvey'], names(p)
    row('Harvey').locator('[data-action=tags]').click()
    expect(p.locator('.card-item')).to_have_count(0)
    p.click('[data-action=clear-filters]')

    # managing: rename keeps the sheets, delete takes the tag off; a remembered tag that is gone does not hide the list
    p.click('[data-filter-tag="NPC"]')
    p.click('[data-action=manage-tags]')
    p.screenshot(path=OUT + '/tags-manage.png', full_page=True)
    inp = p.locator('[data-tag-row="Aktywne"] input[name=tag-name]')
    inp.fill('W grze'); inp.press('Enter')
    expect(p.locator('[data-filter-tag="W grze"]')).to_be_visible()
    npc = p.locator('[data-tag-row="NPC"] [data-action=delete-tag]')
    npc.click(); expect(npc).to_have_text('Usunąć z kart?'); npc.click()
    expect(p.locator('[data-filter-tag="NPC"]')).to_have_count(0)
    assert names(p) == ['Bartek', 'Gerda', 'Harvey', 'Zofia'], names(p)
    expect(p.locator('.tag-label', has_text='W grze')).to_have_count(3)

    # dark and light, then a phone
    p.evaluate("document.documentElement.dataset.theme='dark'")
    p.locator('.card-item').first.locator('[data-action=tags]').click()
    p.screenshot(path=OUT + '/tags-dark.png', full_page=True)
    p.locator('.card-item').first.locator('[data-action=tags]').click()
    p.evaluate("document.documentElement.dataset.theme='light'")
    p.click('[data-filter-tag="W grze"]')
    p.screenshot(path=OUT + '/tags-light.png', full_page=True)

    ph = browser.new_context(viewport={'width': 390, 'height': 844}, locale='pl-PL', storage_state=ctx.storage_state(), is_mobile=True, has_touch=True).new_page(); watch(ph)
    ph.goto(BASE + '/cards'); ph.wait_for_selector('.card-item')
    expect(ph.locator('[data-filter-tag="W grze"]')).to_have_attribute('aria-pressed', 'true')   # remembered in this browser too
    ph.locator('[data-action=clear-filters]').tap()
    ph.locator('.card-item', has=ph.locator('.card-main strong:text-is("Bartek")')).locator('[data-action=tags]').tap()
    ph.locator('.tag-editor .tag-chip[data-tag="W grze"]').tap()
    expect(ph.locator('.tag-editor .tag-chip.on[data-tag="W grze"]')).to_be_visible()
    box = ph.locator('.tag-editor .tag-chip[data-tag="W grze"]').bounding_box()
    assert box['height'] >= 38, box   # a finger-sized target
    assert ph.evaluate('document.documentElement.scrollWidth') <= 390, 'the list scrolls sideways on a phone'
    ph.screenshot(path=OUT + '/tags-phone.png', full_page=True)

    browser.close()

assert not errors, errors
print('tags: ok')
