# The administrator's pages: one width for all of them, one tab bar on each (the cards page included), no per-user Discord
# switch, and the Settings page with its six tiles (version and update, uptime, bot, processor, memory, statistics).
from playwright.sync_api import sync_playwright, expect
import os
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
PAGES=[('users','/admin/users'),('cards','/admin/cards'),('news','/admin/news'),('settings','/admin/settings')]

with sync_playwright() as pw:
    b=pw.chromium.launch()
    # the sign-in of one account is limited (10 in 15 minutes) and the suites share the administrator: take the session of news.py when it
    # left one, and sign in only when this suite runs alone
    STATE=SHOTS+'/admin-state.json'
    ctx=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL', storage_state=STATE if os.path.exists(STATE) else None); adm=ctx.new_page(); watch(adm)
    if not os.path.exists(STATE):
        adm.goto(BASE+'/login'); adm.fill('input[name=email]',EMAIL); adm.fill('input[name=password]',PW); adm.click('button[type=submit]'); adm.wait_for_selector('.nav')
    else:
        adm.goto(BASE+'/'); adm.wait_for_selector('.nav')
    state=ctx.storage_state()

    # --- every admin page has the tab bar and the same width ---
    widths=set()
    for name,path in PAGES:
        adm.goto(BASE+path); adm.wait_for_selector('nav.subnav')
        expect(adm.locator('nav.subnav a')).to_have_count(4)
        expect(adm.locator('nav.subnav a[aria-current=page], nav.subnav a.active')).to_have_count(1)
        w=adm.evaluate("()=>Math.round(document.querySelector('.page').getBoundingClientRect().width)")
        widths.add(w)
        adm.screenshot(path=f'{SHOTS}/80-admin-{name}.png', full_page=True)
    assert len(widths)==1, f'the admin pages differ in width: {widths}'

    # --- no Discord switch left on the users page, with or without the dice bot ---
    adm.goto(BASE+'/admin/users'); adm.wait_for_selector('tr[data-email]')
    expect(adm.locator('[data-discord]')).to_have_count(0)
    expect(adm.locator('input[name=new-discord]')).to_have_count(0)
    expect(adm.locator('button:has-text("Zezwól na Discord")')).to_have_count(0)

    # --- the Settings page ---
    adm.goto(BASE+'/admin/settings'); adm.wait_for_selector('[data-tile=stats]')
    for tile in ['version','uptime','bot','cpu','mem','stats']: expect(adm.locator(f'[data-tile={tile}]')).to_have_count(1)
    expect(adm.locator('.settings-tiles .tile')).to_have_count(6)
    expect(adm.locator('[data-tile=version] .value')).to_have_text('dev')
    expect(adm.locator('[data-tile=version] [data-update]')).to_have_attribute('data-update','dev')   # a build without a release number never asks
    expect(adm.locator('[data-tile=version] button')).to_have_count(0)
    expect(adm.locator('[data-tile=uptime] .sub').first).to_contain_text('od ')
    expect(adm.locator('[data-tile=stats] dt')).to_have_count(11)
    expect(adm.locator('[data-tile=stats]')).to_contain_text('Konta aktywne')
    # three tiles to a row on a wide screen
    tops=adm.evaluate("()=>[...document.querySelectorAll('.settings-tiles .tile')].map(e=>Math.round(e.getBoundingClientRect().top))")
    assert tops[0]==tops[1]==tops[2] and tops[3]==tops[4]==tops[5] and tops[3]>tops[0], tops
    adm.screenshot(path=SHOTS+'/81-admin-settings-wide.png', full_page=True)

    # --- the same in the light theme and on a phone ---
    for label,vp,theme in [('light',{'width':1280,'height':900},'light'),('phone',{'width':390,'height':800},'dark')]:
        c=b.new_context(viewport=vp, locale='pl-PL', storage_state=state); p=c.new_page(); watch(p)
        p.goto(BASE+'/admin/settings'); p.wait_for_selector('[data-tile=stats]')
        if theme=='light': p.evaluate("()=>document.documentElement.setAttribute('data-theme','light')")
        assert p.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"), label+': sideways scroll'
        p.screenshot(path=f'{SHOTS}/82-admin-settings-{label}.png', full_page=True)
        for name,path in PAGES:
            p.goto(BASE+path); p.wait_for_selector('nav.subnav')
            assert p.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"), f'{label} {name}: sideways scroll'
        c.close()
    b.close()
assert not errs, errs
print('admin pages ok')
