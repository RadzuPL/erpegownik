# The cookie question and the legal pages: nothing is written to the browser before the visitor answers, "necessary only" keeps
# the preferences in memory, "remember" writes them, withdrawing deletes them, an old answer is asked again; /privacy and /terms
# are readable without signing in and the sign-in box points to them.
import os
os.environ['CHRONO_NO_CONSENT_HOOK'] = '1'          # this suite wants a browser nobody has answered for
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099')
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def keys(page): return sorted(page.evaluate("Object.keys(localStorage)"))

with sync_playwright() as pw:
    b=pw.chromium.launch()
    ctx=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL')
    p=ctx.new_page(); watch(p)
    p.goto(BASE+'/'); p.wait_for_selector('.landing')

    # --- before the answer: the card is there, both answers look alike, and nothing is stored ---
    card=p.locator('section.cookie'); expect(card).to_be_visible()
    no=p.locator('[data-consent=necessary]'); yes=p.locator('[data-consent=all]')
    expect(no).to_have_text('Tylko niezbędne'); expect(yes).to_have_text('Zapamiętuj moje ustawienia')
    bn, by = no.bounding_box(), yes.bounding_box()
    assert abs(bn['height']-by['height'])<1, (bn, by)
    assert no.get_attribute('class')==yes.get_attribute('class')            # neither is pushed
    assert ctx.cookies()==[], ctx.cookies()                                   # a visitor gets no cookie at all
    assert keys(p)==[], keys(p)
    p.screenshot(path=SHOTS+'/consent-card.png')
    # the person can still use the page; what they pick lives in memory only
    p.click('.lang button:has-text("EN")'); assert p.evaluate("document.documentElement.lang")=='en'
    p.click('button[data-theme-mode]'); p.click('button[data-theme-mode]')
    assert keys(p)==[], keys(p)                                               # still nothing written
    expect(p.locator('section.cookie h2')).to_have_text('Cookies and browser storage')
    # the legal links are on the sign-in box and in the footer
    expect(p.locator('.legal-note a')).to_have_count(2)

    # --- "necessary only": the record is the only thing kept; a reload forgets the language ---
    p.click('[data-consent=necessary]'); expect(card).to_have_count(0)
    assert keys(p)==['chronomancer.consent'], keys(p)
    p.reload(); p.wait_for_selector('.landing')
    assert p.evaluate("document.documentElement.lang")=='pl'                  # back to the browser's own language
    expect(card).to_have_count(0)                                             # and not asked again
    # a dice room still works: its ticket is session storage, but the recent rooms are not kept
    p.goto(BASE+'/teamdice/?room=zgoda'); p.wait_for_selector('.td-dice, .td-strip, [class*=td-]')
    p.wait_for_timeout(800)
    assert any(k.startswith('chronomancer.teamdice.token.') for k in p.evaluate("Object.keys(sessionStorage)")), p.evaluate("Object.keys(sessionStorage)")
    assert keys(p)==['chronomancer.consent'], keys(p)

    # --- the footer opens the question again; "remember" writes what is chosen from then on ---
    p.goto(BASE+'/'); p.wait_for_selector('.landing')
    p.click('.foot [data-consent=open]'); expect(card).to_be_visible()
    expect(p.locator('.cookie-more')).to_contain_text('tylko to, co niezbędne')
    p.click('[data-consent=all]'); expect(card).to_have_count(0)
    p.click('.lang button:has-text("EN")'); p.click('button[data-theme-mode]')
    k=keys(p); assert 'chronomancer.lang' in k and 'chronomancer.theme' in k and 'chronomancer.consent' in k, k
    p.reload(); p.wait_for_selector('.landing')
    assert p.evaluate("document.documentElement.lang")=='en'
    # Escape closes the reopened card without changing anything
    p.click('.foot [data-consent=open]'); expect(card).to_be_visible(); p.keyboard.press('Escape'); expect(card).to_have_count(0)
    assert 'chronomancer.lang' in keys(p)

    # --- withdrawing deletes what the settings had written ---
    p.click('.foot [data-consent=open]'); p.click('[data-consent=necessary]')
    assert keys(p)==['chronomancer.consent'], keys(p)

    # --- an answer older than a year is asked again ---
    p.evaluate("localStorage.setItem('chronomancer.consent', JSON.stringify({v:1, level:'all', at:'2020-01-01T00:00:00.000Z'}))")
    p.reload(); p.wait_for_selector('.landing'); expect(card).to_be_visible()

    # --- the privacy policy and the terms: public, in both languages, with the facts of this app in them ---
    pub=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(pub)
    pub.goto(BASE+'/privacy'); pub.wait_for_selector('.legal')
    assert pub.url.rstrip('/')==BASE+'/privacy', pub.url                      # a visitor is not sent to the sign-in
    expect(pub.locator('h1')).to_have_text('Polityka prywatności')
    expect(pub.locator('.legal-toc li')).to_have_count(10)
    text=pub.locator('.legal').inner_text()
    for must in ['chr_session','chr_oauth','30 dni po zamknięciu ankiety','Stawki 2','Zapamiętuj moje ustawienia']: assert must in text, must
    expect(pub.locator('.msg.warn')).to_have_count(1)                         # this test server has no OPERATOR_NAME / CONTACT_EMAIL
    pub.screenshot(path=SHOTS+'/privacy-dark.png', full_page=True)
    pub.click('.legal-toc a >> nth=6'); assert pub.url.endswith('#cookies'), pub.url
    pub.click('.foot-legal a:has-text("Regulamin")'); pub.wait_for_selector('.legal h1:has-text("Regulamin")')
    expect(pub.locator('.legal-toc li')).to_have_count(14)
    assert 'art. 8 ustawy z 18 lipca 2002' in pub.locator('.legal').inner_text()
    pub.click('.lang button:has-text("EN")'); expect(pub.locator('h1')).to_have_text('Terms of service')
    # nobody answered the question in this browser, so the language was not kept across the page load: it is chosen again
    pub.goto(BASE+'/privacy'); pub.wait_for_selector('.legal'); expect(pub.locator('h1')).to_have_text('Polityka prywatności')
    pub.click('.lang button:has-text("EN")'); expect(pub.locator('h1')).to_have_text('Privacy policy')
    pub.evaluate("document.documentElement.setAttribute('data-theme','light')"); pub.screenshot(path=SHOTS+'/privacy-light.png', full_page=True)
    # the sign-in box links to both; the registration page as well
    pub.goto(BASE+'/register'); pub.wait_for_selector('.legal-note'); expect(pub.locator('.legal-note a')).to_have_count(2)
    # a phone
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(ph)
    ph.goto(BASE+'/'); ph.wait_for_selector('section.cookie'); ph.screenshot(path=SHOTS+'/consent-phone.png')
    assert ph.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"), 'sideways scroll on a phone'
    box=ph.locator('section.cookie').bounding_box(); assert box['x']>=0 and box['x']+box['width']<=390.5, box
    ph.goto(BASE+'/terms'); ph.wait_for_selector('.legal'); ph.screenshot(path=SHOTS+'/terms-phone.png', full_page=True)
    assert ph.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"), 'sideways scroll on /terms'
    b.close()
assert not errs, errs
print('consent: ok')
