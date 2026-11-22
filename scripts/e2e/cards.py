# Character sheets in Chromium: making a card, autosave, the print version, putting cards into a campaign (what a GM, a player and
# an administrator see), the administrator's pages, and an import of a file written under the old name of the app.
# Needs a fresh instance (run.sh starts one); it writes to the admin's diary.
from playwright.sync_api import sync_playwright, expect
import os, json
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); EMAIL=os.environ['CHRONO_EMAIL']; PW=os.environ['CHRONO_PASSWORD']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def login(page, email, pw):
    page.goto(BASE+'/login'); page.fill('input[name=email]',email); page.fill('input[name=password]',pw); page.click('button[type=submit]'); page.wait_for_selector('.nav')
def call(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[method,path,body])

with sync_playwright() as pw:
    b=pw.chromium.launch()
    gm=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(gm)
    login(gm, EMAIL, PW)

    # the menu has the cards, the list starts empty, a card is made through the page
    expect(gm.locator('.nav > a:has-text("Moje karty")')).to_have_count(0)        # not at the top level: it is in the Sessions group
    gm.click('button.nav-btn:has-text("Sesje")'); gm.click('.navmenu .menu a:has-text("Moje karty")'); gm.wait_for_url('**/cards')
    assert 'on' in gm.get_attribute('button.nav-btn:has-text("Sesje")','class').split()
    gm.wait_for_selector('a[href="/cards/new"]'); gm.screenshot(path=SHOTS+'/cards-empty.png')
    gm.click('a[href="/cards/new"]'); gm.wait_for_selector('select[name=system]')
    options=gm.locator('select[name=system] option').all_inner_texts(); print('systems:', options); assert len(options)>=2
    gm.click('text=Utwórz pustą kartę'); gm.wait_for_url('**/c/*'); gm.wait_for_selector('.sheet')
    card_id=gm.url.rsplit('/',1)[1]
    # a typed value is saved by itself and survives a reload; the back link goes to the list of cards
    gm.fill('input[name=name]','Edgar Pickman'); gm.fill('input[name=player]','Radzu')
    gm.wait_for_timeout(2500)
    gm.reload(); gm.wait_for_selector('.sheet'); assert gm.input_value('input[name=name]')=='Edgar Pickman'
    assert gm.title().startswith('Edgar Pickman') and 'Erpegownik' in gm.title(), gm.title()
    gm.screenshot(path=SHOTS+'/sheet-coc.png')
    gm.click('.sheet-bar >> text=Wróć'); gm.wait_for_url('**/cards'); gm.wait_for_selector('.card-item')
    assert 'Edgar Pickman' in gm.inner_text('.cards')

    # the print version: no menu, no footer
    gm.goto(BASE+'/c/'+card_id+'/print'); gm.wait_for_selector('.p-skill')
    assert gm.locator('header.top').count()==0 and gm.locator('footer.foot').count()==0
    gm.screenshot(path=SHOTS+'/sheet-print.png', full_page=True)

    # a campaign with a second account; both put a card in
    r=call(gm,'POST','/api/campaigns',{'name':'Kampania kart','systemId':None,'status':'active','myRole':'gm','people':[],'description':''})
    cid=r['body']['campaign']['id']
    call(gm,'POST','/api/admin/users',{'email':'gracz3@example.test','password':'tymczasowe-haslo-3','role':'user','locale':'pl'})
    gm.goto(BASE+'/campaigns/'+cid+'?tab=people'); gm.wait_for_selector('#h-invite'); gm.click('text=Utwórz link'); gm.wait_for_selector('.copy-field input')
    invite=gm.input_value('.copy-field input').replace(BASE,'')
    pl=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(pl)
    login(pl,'gracz3@example.test','tymczasowe-haslo-3')
    assert call(pl,'PATCH','/api/auth/me',{'displayName':'Gracz Trzeci'})['status']==200
    pl.goto(BASE+invite); pl.wait_for_selector('text=Dołącz do kampanii'); pl.click('text=Dołącz do kampanii'); pl.wait_for_url('**/campaigns/'+cid)
    made=call(pl,'POST','/api/characters',{'templateId':'coc7-modern'}); pid=made['body']['character']['id']
    saved=call(pl,'PUT','/api/characters/'+pid,{'values':{'name':'Wanda Kowalska','player':'Gracz Trzeci'}}); assert saved['status']==200, saved
    pl.goto(BASE+'/campaigns/'+cid+'?tab=people'); pl.wait_for_selector('#h-camp-cards')
    pl.select_option('select[name=my-character]', label='Wanda Kowalska'); expect(pl.locator('select[name=my-character]')).to_have_value(pid)
    gm.goto(BASE+'/campaigns/'+cid+'?tab=people'); gm.wait_for_selector('#h-camp-cards'); gm.select_option('select[name=my-character]', label='Edgar Pickman')
    gm.wait_for_selector('.people-list li[data-member]:nth-child(2)')
    # the GM opens the player's whole card (read only), the player sees the other card's basics (the public identity section) and can open them
    link=gm.locator('.people-list a', has_text='Wanda Kowalska'); expect(link).to_have_count(1)
    pl.reload(); pl.wait_for_selector('.people-list')
    assert pl.locator('.people-list a', has_text='Edgar Pickman').count()==1 and pl.locator('.person-sub', has_text='Edgar Pickman').count()==1
    gm.screenshot(path=SHOTS+'/campaign-cards-gm.png', full_page=True); pl.screenshot(path=SHOTS+'/campaign-cards-player.png', full_page=True)
    link.click(); gm.wait_for_url('**/c/'+pid); gm.wait_for_selector('.sheet')
    gm.wait_for_selector('.readonly-note'); assert gm.locator('input[name=name]').first.is_disabled(), 'the GM must not edit the player card'
    gm.screenshot(path=SHOTS+'/sheet-gm-reads.png')
    # a stranger gets 404, not 403
    call(gm,'POST','/api/admin/users',{'email':'obcy@example.test','password':'tymczasowe-haslo-4','role':'user','locale':'pl'})
    st=b.new_context(locale='pl-PL').new_page(); watch(st); login(st,'obcy@example.test','tymczasowe-haslo-4')
    assert call(st,'GET','/api/characters/'+pid)['status']==404 and call(st,'GET','/api/campaigns/'+cid+'/cards')['status']==404

    # an old file (written when the app was called Charmancer) is read through the page, and a new export has the new name
    gm.goto(BASE+'/cards'); gm.wait_for_selector('input[name=import-file]', state='attached')
    exp=call(gm,'GET','/api/characters/'+card_id+'/export'); assert exp['body']['format']=='erpegownik-card', exp['body']['format']
    old=dict(exp['body']); old['format']='charmancer-card'; old['values']=dict(old['values'], name='Stary Plik')
    path='/tmp/old-card.charmancer.json'; open(path,'w').write(json.dumps(old))
    gm.set_input_files('input[name=import-file]', path); gm.wait_for_selector('text=Stary Plik')

    # the administrator's pages
    gm.goto(BASE+'/admin/cards'); gm.wait_for_selector('.card-item'); assert gm.locator('.card-item').count()>=3
    gm.goto(BASE+'/admin/users'); gm.wait_for_selector('table.users'); assert 'Karty' in gm.inner_text('table.users thead')
    gm.goto(BASE+'/admin/settings'); gm.wait_for_selector('[data-tile=bot]'); gm.wait_for_selector('[data-tile=cpu]')
    assert gm.locator('.subnav a', has_text='Wszystkie karty').count()==1
    gm.screenshot(path=SHOTS+'/admin-settings.png', full_page=True)

    # dark, light and a phone
    for theme in ('dark','light'):
        gm.evaluate(f"localStorage.setItem('erpegownik.theme','{theme}')")
        gm.goto(BASE+'/c/'+card_id); gm.wait_for_selector('.sheet'); gm.screenshot(path=SHOTS+f'/sheet-{theme}.png')
    gm.evaluate("localStorage.removeItem('erpegownik.theme')")
    # sending a copy: one field; focusing it offers the people of the campaign (here "Gracz Trzeci"), a click picks one, the copy arrives in their list
    gm.goto(BASE+'/cards'); gm.wait_for_selector('.card-item')
    gm.click('.card-item:has-text("Edgar Pickman") button:has-text("Udostępnij")'); gm.wait_for_selector('.share-panel input[name=send-to]')
    send_btn=gm.locator('.share-panel .combo-form button[type=submit]')
    expect(send_btn).to_be_disabled()
    gm.click('.share-panel input[name=send-to]'); gm.wait_for_selector('.combo-list .combo-opt')
    expect(gm.locator('.combo-list .combo-head')).to_have_text(['Z Twoich kampanii'])
    expect(gm.locator('.combo-list .combo-opt')).to_have_text(['Gracz Trzeci'])
    gm.fill('.share-panel input[name=send-to]','gracz t'); expect(gm.locator('.combo-list .combo-opt')).to_have_text(['Gracz Trzeci'])   # typing narrows the list
    gm.fill('.share-panel input[name=send-to]','nikt takiego'); expect(gm.locator('.combo-list .combo-opt')).to_have_count(0)
    gm.fill('.share-panel input[name=send-to]','')
    gm.click('.combo-list .combo-opt'); expect(gm.locator('.share-panel input[name=send-to]')).to_have_value('Gracz Trzeci')
    expect(send_btn).to_have_text('Wyślij do: Gracz Trzeci')
    gm.screenshot(path=SHOTS+'/cards-send-picker.png', full_page=True)
    send_btn.click(); expect(gm.locator('.share-panel .ok')).to_contain_text('Gracz Trzeci')
    got=call(pl,'GET','/api/characters')['body']['characters']
    assert any(c['name']=='Edgar Pickman' and c.get('receivedFrom') for c in got), got
    # an e-mail address goes in the same field: an option to send to it, and the button
    gm.fill('.share-panel input[name=send-to]','gracz3@example.test'); expect(gm.locator('.combo-list .combo-opt')).to_have_text(['Wyślij na adres: gracz3@example.test'])
    expect(send_btn).to_have_text('Wyślij'); expect(send_btn).to_be_enabled()

    # the height of a text area that was dragged stays: on another tab and back, after a reload, and on the phone (it is kept with the account)
    gm.goto(BASE+'/c/'+card_id); gm.wait_for_selector('.sheet'); gm.click('[role=tab]:has-text("Historia")'); gm.wait_for_selector('textarea[name=description]')
    area=gm.locator('textarea[name=description]'); start=area.evaluate('e=>e.offsetHeight'); assert area.get_attribute('rows')=='4'
    box=area.bounding_box(); gm.mouse.move(box['x']+box['width']-5, box['y']+box['height']-5); gm.mouse.down(); gm.mouse.move(box['x']+box['width']-5, box['y']+box['height']+195, steps=8); gm.mouse.up()
    tall=area.evaluate('e=>e.offsetHeight'); assert tall>start+100, (start, tall)
    gm.wait_for_timeout(1500)
    rows=int(call(gm,'GET','/api/auth/me')['body']['user']['ui']['areas']['coc7-modern:description']); assert rows>=10, rows
    gm.click('[role=tab]:has-text("Postać")'); gm.click('[role=tab]:has-text("Historia")'); gm.wait_for_selector('textarea[name=description]')
    assert abs(gm.locator('textarea[name=description]').evaluate('e=>e.offsetHeight')-tall)<=24, 'collapsed after a tab change'
    gm.screenshot(path=SHOTS+'/sheet-tall-area.png')
    gm.reload(); gm.wait_for_selector('.sheet'); gm.click('[role=tab]:has-text("Historia")'); gm.wait_for_selector('textarea[name=description]')
    assert abs(gm.locator('textarea[name=description]').evaluate('e=>e.offsetHeight')-tall)<=24, 'collapsed after a reload'
    assert gm.locator('textarea[name=ideology]').get_attribute('rows')=='4', 'only the dragged one changes'
    dv=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL', storage_state=gm.context.storage_state()).new_page(); watch(dv)
    dv.goto(BASE+'/c/'+card_id); dv.wait_for_selector('.sheet'); dv.click('[role=tab]:has-text("Historia")'); dv.wait_for_selector('textarea[name=description]')
    assert dv.locator('textarea[name=description]').get_attribute('rows')==str(rows), 'the other device starts with the saved height'

    # the phone takes over the session of the first window: the login of one account is limited (10 in 15 minutes) and the whole suite shares it
    ph=b.new_context(viewport={'width':390,'height':800}, locale='pl-PL', storage_state=gm.context.storage_state()).new_page(); watch(ph)
    ph.goto(BASE+'/'); ph.wait_for_selector('.nav')
    ph.goto(BASE+'/c/'+card_id); ph.wait_for_selector('.sheet'); ph.screenshot(path=SHOTS+'/sheet-phone.png')
    ph.goto(BASE+'/cards'); ph.wait_for_selector('.card-item'); ph.screenshot(path=SHOTS+'/cards-phone.png', full_page=True)
    # no horizontal scroll on the phone
    assert ph.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'the cards page scrolls sideways on a phone'
    b.close()

print('console errors:', errs)
assert not errs, errs
print('cards e2e OK')
