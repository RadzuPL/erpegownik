# The start page of a visitor (description of the app on the left, sign-in box on the right, news under it) and the news:
# written by the administrator (add, edit, delete), read by visitors and members, filtered by language.
from playwright.sync_api import sync_playwright, expect
import os, sys
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def top(page, sel): return page.evaluate("s=>document.querySelector(s).getBoundingClientRect().top", sel)

with sync_playwright() as pw:
    b=pw.chromium.launch()
    # --- a visitor on the start page: no redirect, one sign-in form, the features, no news box while there is no news ---
    v=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(v)
    v.goto(BASE+'/'); v.wait_for_selector('.landing')
    assert v.url.rstrip('/')==BASE, v.url
    expect(v.locator('h1')).to_have_text('Czym jest Erpegownik?')
    expect(v.locator('input[name=email]')).to_have_count(1); expect(v.locator('button[type=submit]')).to_have_count(1)
    expect(v.locator('.feature')).to_have_count(9)             # ten tiles, minus the Discord one: this server has no dice bot
    expect(v.locator('.feature-art img')).to_have_count(9)
    last=v.locator('.feature-art img').last; last.scroll_into_view_if_needed(); expect(last).to_have_js_property('complete', True)
    assert last.evaluate('e=>e.naturalWidth')==1100, 'the pictures of the tiles are served'
    expect(v.locator('.news-box')).to_have_count(0)
    expect(v.locator('.guest-nav a')).to_have_text(['Kości z ekipą','Otwarte sesje'])
    v.click('.feature-link a:has-text("Otwórz pokój z kośćmi")'); v.wait_for_url('**/teamdice')
    # /login shows the same page, so the link a visitor was sent from lands on the same box
    v.goto(BASE+'/login'); v.wait_for_selector('.landing'); expect(v.locator('input[name=email]')).to_have_count(1)

    # --- the administrator writes the news ---
    adm=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(adm)
    adm.goto(BASE+'/login'); adm.fill('input[name=email]',EMAIL); adm.fill('input[name=password]',PW); adm.click('button[type=submit]'); adm.wait_for_selector('.nav')
    assert adm.url.rstrip('/')==BASE, adm.url                  # signing in on the start page leads to the member's own start page
    adm.context.storage_state(path=SHOTS+'/admin-state.json')  # admin.py takes this session instead of logging in again (the login is limited)
    adm.click('.usermenu button.hdr-user'); adm.click('.usermenu .menu a:has-text("Ustawienia administratora")'); adm.wait_for_url('**/admin/users')
    adm.click('nav.subnav a:has-text("Nowości")'); adm.wait_for_url('**/admin/news')
    expect(adm.locator('.news-admin-item')).to_have_count(0)
    def add(title, body, lang, count):
        adm.fill('input[name=news-title]', title); adm.fill('textarea[name=news-body]', body)
        adm.select_option('select[name=news-lang]', lang); adm.click('button:has-text("Opublikuj")')
        # the form empties itself once the item is saved: wait for that before typing the next one
        expect(adm.locator('.news-admin-item')).to_have_count(count); expect(adm.locator('input[name=news-title]').first).to_have_value('')
    add('Pierwsza nowość', 'Linia pierwsza.\nLinia druga <b>bez HTML-a</b>.', 'all', 1)
    add('Tylko po polsku', 'Cześć!', 'pl', 2)
    add('English only', 'Hello!', 'en', 3)
    expect(adm.locator('.news-admin-item strong')).to_have_text(['English only','Tylko po polsku','Pierwsza nowość'])
    adm.screenshot(path=SHOTS+'/70-admin-news.png', full_page=True)
    # edit the first one: the title changes, the place in the list does not
    adm.locator('.news-admin-item', has_text='Pierwsza nowość').locator('button:has-text("Edytuj")').click()
    adm.locator('.news-admin-item input[name=news-title]').fill('Pierwsza nowość (poprawiona)'); adm.locator('.news-admin-item button:has-text("Zapisz")').click()
    expect(adm.locator('.news-admin-item strong')).to_have_text(['English only','Tylko po polsku','Pierwsza nowość (poprawiona)'])
    # an empty title cannot be published
    expect(adm.locator('button:has-text("Opublikuj")')).to_be_disabled()

    # --- a visitor reads it: Polish items and the ones for everybody; the HTML stays text ---
    v.goto(BASE+'/'); v.wait_for_selector('.news-box .news-item')
    expect(v.locator('.news-box .news-item h3')).to_have_text(['Tylko po polsku','Pierwsza nowość (poprawiona)'])
    assert '<b>' in v.inner_text('.news-box'), 'the markup is shown as the text it is'
    assert v.locator('.news-box b').count()==0
    v.screenshot(path=SHOTS+'/71-landing-news.png', full_page=True)
    v.click('.news-box a[href="/news"]'); v.wait_for_url('**/news')
    expect(v.locator('.news-list .news-item')).to_have_count(2)
    v.click('.lang button:has-text("EN")')
    expect(v.locator('.news-list .news-item h3')).to_have_text(['English only','Pierwsza nowość (poprawiona)'])
    v.screenshot(path=SHOTS+'/72-news-page-en.png', full_page=True)

    # --- a member sees it on the start page too, and the administrator deletes ---
    adm.goto(BASE+'/'); adm.wait_for_selector('.news-box'); expect(adm.locator('.news-box .news-item')).to_have_count(2)
    adm.goto(BASE+'/admin/news'); adm.wait_for_selector('.news-admin-item')
    for _ in range(3):
        adm.locator('.news-admin-item').first.locator('button:has-text("Usuń")').click()
        adm.locator('.news-admin-item').first.locator('button:has-text("Na pewno?")').click()
    expect(adm.locator('.news-admin-item')).to_have_count(0)
    v.goto(BASE+'/'); v.wait_for_selector('.landing'); expect(v.locator('.news-box')).to_have_count(0)

    # --- a phone: the introduction, then the sign-in box, then the features ---
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(ph)
    ph.goto(BASE+'/'); ph.wait_for_selector('.landing')
    assert top(ph,'.landing-intro') < top(ph,'.landing-login') < top(ph,'.landing-features')
    assert ph.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth"), 'no sideways scroll on a phone'
    ph.screenshot(path=SHOTS+'/73-landing-phone.png')
    print('news ok; errors:', errs)
    if errs: sys.exit(1)
