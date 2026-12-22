# Stage 2 in Chromium: an invitation link, joining as an account, a read-only view of somebody else's campaign,
# a date poll voted by an account and by a guest, closing it, the bell, announcements.
# Needs a fresh instance (run.sh starts one); it writes to the admin's diary.
from playwright.sync_api import sync_playwright, expect
import os, sys, re
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def login(page, email, pw):
    page.goto(BASE+'/login'); page.fill('input[name=email]',email); page.fill('input[name=password]',pw); page.click('button[type=submit]'); page.wait_for_selector('.nav')
def post(page, path, body):
    return page.evaluate("""async([p,b])=>{const r=await fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[path,body])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    org=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(org)
    login(org, EMAIL, PW)
    # the organiser: a campaign with a person typed in by hand, then the invitation link
    r=post(org,'/api/campaigns',{'name':'Grupa testowa','systemId':None,'status':'active','myRole':'gm','people':[{'name':'Kasia','role':'player'}],'description':'Opis dla grupy'})
    cid=r['body']['campaign']['id']
    org.goto(BASE+'/campaigns/'+cid+'?tab=people'); org.wait_for_selector('#h-invite')
    org.click('text=Utwórz link'); org.wait_for_selector('.copy-field input')
    invite=org.input_value('.copy-field input'); assert '/join/' in invite, invite
    path=invite.replace(BASE,'')
    # a second account joins through it (not logged in first: the link must survive the login)
    post(org,'/api/admin/users',{'email':'gracz2@example.test','password':'tymczasowe-haslo-2','role':'user','locale':'pl'})
    pl=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(pl)
    pl.goto(BASE+path); pl.wait_for_selector('main h1'); assert pl.locator('text=Kasia').count()==0   # who invites, never who plays
    pl.click('button:has-text("Mam już konto")'); pl.wait_for_url('**/login')
    pl.fill('input[name=email]','gracz2@example.test'); pl.fill('input[name=password]','tymczasowe-haslo-2'); pl.click('button[type=submit]')
    pl.wait_for_url('**/join/*'); pl.wait_for_selector('text=Czy jesteś kimś z tej listy?')
    pl.screenshot(path=SHOTS+'/join.png')
    pl.check('text=Kasia'); pl.click('text=Dołącz do kampanii'); pl.wait_for_url('**/campaigns/'+cid)
    # read-only view for the member
    pl.wait_for_selector('#h-my-character'); expect(pl.locator('h1')).to_have_text('Grupa testowa')
    assert pl.locator('input[name=name]').count()==0
    assert pl.locator('text=Opuść kampanię').count()>=1
    pl.screenshot(path=SHOTS+'/campaign-member.png', full_page=True)
    # announcement by the organiser -> bell of the member
    org.goto(BASE+'/campaigns/'+cid+'?tab=announcements'); org.wait_for_selector('textarea[name=announcement]')
    org.fill('textarea[name=announcement]','W piątek gramy o 18:00'); org.click('text=Dodaj ogłoszenie'); org.wait_for_selector('.announce-list li')
    # the author corrects a typo: the text changes, a mark says so, and the page stays on the announcements
    org.locator('.announce-list li').first.get_by_role('button', name='Edytuj').click()
    org.fill('textarea[name=announcement-edit]','W piątek gramy o 18:30'); org.locator('.announce-list li').first.get_by_role('button', name='Zapisz').click()
    expect(org.locator('.announce-list li').first).to_contain_text('W piątek gramy o 18:30'); expect(org.locator('.announce-list li').first).to_contain_text('poprawione')
    org.screenshot(path=SHOTS+'/announcements-edited.png', full_page=True)
    pl.goto(BASE+'/'); pl.wait_for_selector('.bell-n'); print('bell:', pl.inner_text('.bell-n'))
    pl.click('a.bell'); pl.wait_for_selector('.notif-list li'); pl.screenshot(path=SHOTS+'/notifications.png')
    # looking at the list reads nothing; opening one reads that one; the button reads the rest
    n_unread = int(pl.inner_text('.bell-n')); assert n_unread >= 2, n_unread
    expect(pl.locator('.notif-list li.unread')).to_have_count(n_unread)
    pl.locator('.notif-list li.unread a').first.click(); pl.wait_for_selector('.page-tabs, .page')
    pl.goto(BASE+'/notifications'); pl.wait_for_selector('.notif-list li')
    expect(pl.locator('.notif-list li.unread')).to_have_count(n_unread - 1)
    pl.click('button:has-text("Oznacz wszystkie jako przeczytane")')
    expect(pl.locator('.bell-n')).to_have_count(0); expect(pl.locator('.notif-list li.unread')).to_have_count(0)
    # the organiser got "joined" too
    org.goto(BASE+'/notifications'); org.wait_for_selector('.notif-list li')
    # a poll of the campaign; the member votes, a guest votes
    org.goto(BASE+'/polls/new?campaign='+cid); org.wait_for_selector('form')
    org.fill('input[name=title]','Kiedy gramy?')
    for i,d in enumerate(['2027-03-05','2027-03-12','2027-03-19']):
        org.fill(f'input[name=date-{i}]',d); org.fill(f'input[name=time-{i}]','18:00')
    org.click('text=Utwórz ankietę'); org.wait_for_url('**/p/*'); poll_url=org.url
    org.wait_for_selector('#h-poll-share')
    pl.goto(poll_url); pl.wait_for_selector('#h-poll-vote')
    pl.click('.vote-list li:nth-child(1) .vote-yes'); pl.click('.vote-list li:nth-child(2) .vote-maybe'); pl.click('.vote-list li:nth-child(3) .vote-no')
    pl.click('text=Zapisz głos'); pl.wait_for_selector('.poll-table tbody tr')
    guest=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(guest)
    guest.goto(poll_url); guest.wait_for_selector('#h-poll-vote')
    assert guest.locator('.nav').count()==0
    guest.fill('input[name=guest-name]','Gość Ola')
    guest.click('.vote-list li:nth-child(1) .vote-yes'); guest.click('.vote-list li:nth-child(2) .vote-yes'); guest.click('.vote-list li:nth-child(3) .vote-yes')
    guest.click('text=Zapisz głos'); guest.wait_for_selector('.poll-table tbody tr:nth-child(2)'); guest.wait_for_selector('text=Osobisty link')
    link=guest.input_value('.copy-field input'); assert '?edit=' in link
    guest.screenshot(path=SHOTS+'/poll-guest-phone.png', full_page=True)
    # the guest changes the vote after a reload (browser remembers) and from a clean browser through the personal link
    guest.reload(); guest.wait_for_selector('.vote-list')
    assert guest.locator('.vote-yes[aria-pressed=true]').count()==3
    other=b.new_context(locale='pl-PL').new_page(); watch(other)
    other.goto(link); other.wait_for_selector('.vote-list'); assert other.locator('.vote-yes[aria-pressed=true]').count()==3
    other.click('.vote-list li:nth-child(3) .vote-no'); other.click('text=Zapisz głos'); other.wait_for_selector('text=Zapisano.')
    # the organiser sees everyone and closes the poll with a session
    org.reload(); org.wait_for_selector('.poll-table tbody tr:nth-child(2)')
    assert org.locator('.poll-table tbody tr').count()==2
    org.screenshot(path=SHOTS+'/poll-organiser.png', full_page=True)
    org.click('text=Zamknij ankietę'); org.wait_for_selector('.msg.ok')
    pl.goto(BASE+'/'); pl.wait_for_selector('.bell-n')
    pl.goto(BASE+'/sessions'); pl.wait_for_selector('.session-row'); expect(pl.locator('.session-row').first).to_contain_text('Grupa testowa')
    pl.click('.session-row a'); pl.wait_for_selector('main h1:has-text("Grupa testowa"), main:has-text("Grupa testowa")'); assert pl.locator('input[name=title]').count()==0
    pl.screenshot(path=SHOTS+'/session-member.png', full_page=True)
    # the member leaves; the organiser removes nobody else, the campaign stays
    pl.goto(BASE+'/campaigns/'+cid); pl.click('text=Opuść kampanię >> nth=1'); pl.click('text=Na pewno?'); pl.wait_for_url('**/campaigns')
    pl.goto(BASE+'/campaigns/'+cid); pl.wait_for_selector('text=Nie znaleziono'); 
    # dark and light
    org.goto(BASE+'/campaigns/'+cid+'?tab=people'); org.wait_for_selector('#h-invite')
    org.evaluate("document.documentElement.setAttribute('data-theme','dark')"); org.screenshot(path=SHOTS+'/campaign-owner-dark.png', full_page=True)
    org.goto(poll_url); org.wait_for_selector('.poll-table'); org.evaluate("document.documentElement.setAttribute('data-theme','dark')"); org.screenshot(path=SHOTS+'/poll-dark.png', full_page=True)
    print('group ok; errors:', errs)
    if errs: sys.exit(1)
    b.close()
