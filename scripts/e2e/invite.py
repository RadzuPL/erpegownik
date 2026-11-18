# Invitations addressed to a friend: the organiser invites from the campaign page and from a session, the friend answers under "Zapisy".
from playwright.sync_api import sync_playwright, expect
import os, sys
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def login(page, email, pw):
    page.goto(BASE+'/login'); page.fill('input[name=email]',email); page.fill('input[name=password]',pw); page.click('button[type=submit]'); page.wait_for_selector('.nav')
def api(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});let j=null;try{j=await r.json()}catch(e){}return {status:r.status,json:j}}""",[method,path,body])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    adm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(adm)
    login(adm, EMAIL, PW)
    for e in ('mistrz@example.test','gosc@example.test'):
        assert api(adm,'POST','/api/admin/users',{'email':e,'password':'tymczasowe-haslo-4','role':'user','locale':'pl'})['status'] in (201,409)

    gm=b.new_context(viewport={'width':1280,'height':800}, locale='pl-PL').new_page(); watch(gm)
    login(gm,'mistrz@example.test','tymczasowe-haslo-4')
    guest=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL').new_page(); watch(guest)
    login(guest,'gosc@example.test','tymczasowe-haslo-4')
    assert api(gm,'PATCH','/api/auth/me',{'displayName':'Mistrz Zaproszeń'})['status']==200
    assert api(guest,'PATCH','/api/auth/me',{'displayName':'Gość Zaproszony','searchable':True})['status']==200
    gid=api(guest,'GET','/api/auth/me')['json']['user']['id']
    assert api(gm,'POST','/api/friends/requests',{'userId':gid})['status']==201
    fid=api(guest,'GET','/api/friends')['json']['incoming'][0]['friendshipId']
    assert api(guest,'POST',f'/api/friends/{fid}/accept',{})['status']==200

    # a campaign: the invitation from the organiser's page
    cid=api(gm,'POST','/api/campaigns',{'name':'Kampania na zaproszenie'})['json']['campaign']['id']
    gm.goto(BASE+'/campaigns/'+cid+'?tab=people'); gm.wait_for_selector('select[name=friend]')
    gm.select_option('select[name=friend]', label='Gość Zaproszony'); gm.click('button:has-text("Zaproś")')
    expect(gm.locator('section[aria-labelledby=h-invite-friends-campaign]')).to_contain_text('Czekają na odpowiedź')
    expect(gm.locator('section[aria-labelledby=h-invite-friends-campaign] .session-row')).to_contain_text('Gość Zaproszony')
    gm.screenshot(path=SHOTS+'/70-invite-campaign.png', full_page=True)

    # the friend: bell, then the invitation on the sign-ups page, and the campaign is still closed
    guest.goto(BASE+'/notifications'); guest.wait_for_selector('.notif-list li'); expect(guest.locator('.notif-list li').first).to_contain_text('zaprasza Cię do kampanii')
    assert api(guest,'GET',f'/api/campaigns/{cid}')['status']==404
    guest.click('.notif-list li a'); guest.wait_for_url('**/open')
    inv=guest.locator('section[aria-labelledby=h-invitations]'); expect(inv).to_contain_text('Kampania na zaproszenie'); expect(inv).to_contain_text('Mistrz Zaproszeń zaprasza do kampanii')
    guest.evaluate('window.scrollTo(0,0)'); guest.screenshot(path=SHOTS+'/71-invitations-phone.png', full_page=True)
    inv.get_by_role('button', name='Przyjmij').click(); guest.wait_for_url('**/campaigns/'+cid)
    assert api(guest,'GET',f'/api/campaigns/{cid}')['status']==200
    gm.reload(); gm.wait_for_selector('section[aria-labelledby=h-invite-friends-campaign]')
    expect(gm.locator('section[aria-labelledby=h-invite-friends-campaign]')).not_to_contain_text('Czekają na odpowiedź')

    # a session: invite, decline
    sid=api(gm,'POST','/api/sessions',{'date':'2031-06-01','time':'18:00','status':'planned','title':'Sesja na zaproszenie'})['json']['session']['id']
    gm.goto(BASE+'/sessions/'+sid+'?tab=people'); gm.wait_for_selector('select[name=friend]')
    gm.select_option('select[name=friend]', label='Gość Zaproszony'); gm.click('button:has-text("Zaproś")')
    expect(gm.locator('section[aria-labelledby=h-invite-friends-session]')).to_contain_text('Czekają na odpowiedź')
    guest.goto(BASE+'/open'); inv=guest.locator('section[aria-labelledby=h-invitations]'); expect(inv).to_contain_text('Sesja na zaproszenie'); expect(inv).to_contain_text('zaprasza na sesję')
    assert api(guest,'GET',f'/api/sessions/{sid}')['status']==404
    inv.get_by_role('button', name='Odrzuć').click(); expect(guest.locator('section[aria-labelledby=h-invitations]')).to_have_count(0)
    gm.reload(); gm.wait_for_selector('section[aria-labelledby=h-invite-friends-session]')
    expect(gm.locator('section[aria-labelledby=h-invite-friends-session] select[name=friend]')).to_contain_text('Gość Zaproszony')   # can be invited again
    gm.screenshot(path=SHOTS+'/72-invite-session.png', full_page=True)
    print('invite ok; errors:', errs)
    if errs: sys.exit(1)
