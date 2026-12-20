# Connecting Discord and rolling to a channel, in Chromium, against a pretend Discord (fake-discord-serve.mts): the account page, the
# card settings that ask for a connection first, the lists that hold only what this person may use, and the signature on a message.
# run.sh starts the pretend server and passes its address and account in CHRONO_FAKE (a JSON file).
from playwright.sync_api import sync_playwright, expect
import os, json
FAKE=json.load(open(os.environ['CHRONO_FAKE'])); BASE=FAKE['url']
SHOTS='/tmp/chronomancer-shots'
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def sent(): return json.load(open(os.environ['CHRONO_FAKE']+'.sent.json'))

with sync_playwright() as pw:
    b=pw.chromium.launch()
    page=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(page)
    page.goto(BASE+'/login'); page.fill('input[name=email]',FAKE['email']); page.fill('input[name=password]',FAKE['password']); page.click('button[type=submit]'); page.wait_for_selector('.nav')

    # a card, set to Discord before the account is connected: the settings ask for the connection first and list nothing
    made=page.evaluate("""async()=>{const r=await fetch('/api/characters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({templateId:'coc7-modern'})});return (await r.json()).character.id}""")
    page.evaluate("""async(id)=>{await fetch('/api/characters/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:{name:'Harvey Walters'}})})}""", made)
    page.goto(BASE+'/c/'+made); page.wait_for_selector('.sheet'); page.click('#tab-settings'); page.wait_for_selector('.sec-settings')
    page.check('input[name=roll-mode] >> nth=1')
    expect(page.locator('.sec-settings')).to_contain_text('połącz konto z Discordem')
    expect(page.locator('select[name=discord-guild]')).to_have_count(0)
    page.screenshot(path=SHOTS+'/discord-1-link-needed.png')

    # the button goes through Discord and comes back to the same card
    page.click('.sec-settings a.btn.discord'); page.wait_for_url('**/c/'+made+'*'); page.wait_for_selector('.sheet')
    assert page.url.endswith('/c/'+made), page.url
    page.click('#tab-settings'); page.check('input[name=roll-mode] >> nth=1')
    page.wait_for_selector('select[name=discord-guild]')
    page.wait_for_selector('select[name=discord-guild] option:has-text("Ekipa Radzu")', state='attached')    # the list arrives after the select does
    # only the server this person is in (the bot is on two), then only the channels he may write in (the server has three)
    guilds=page.locator('select[name=discord-guild] option').all_inner_texts(); print('servers:', guilds)
    assert guilds==['Wybierz…', 'Ekipa Radzu'] or ('Obcy serwer' not in ' '.join(guilds) and 'Ekipa Radzu' in guilds), guilds
    page.select_option('select[name=discord-guild]', label='Ekipa Radzu')
    expect(page.locator('select[name=discord-channel] option')).to_have_count(3)
    channels=page.locator('select[name=discord-channel] option').all_inner_texts(); print('channels:', channels)
    assert '#tylko-mg' not in channels and '#kostki' in channels and '#sesja' in channels, channels
    page.select_option('select[name=discord-channel]', label='#kostki')
    expect(page.locator('.sec-settings .msg.ok')).to_be_visible()
    page.screenshot(path=SHOTS+'/discord-2-picked.png')

    # a test message and a roll: both signed with the person's name from Discord
    page.click('.sec-settings button:has-text("testow")'); expect(page.locator('.sec-settings')).to_contain_text('Wysłano')
    assert sent()[-1]['embed']['author']['name']=='Radzu z Ekipy', sent()[-1]
    page.evaluate("""async(id)=>{await fetch('/api/characters/'+id+'/roll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request:{kind:'percentile',label:'Nasłuchiwanie',target:55},lang:'pl'})})}""", made)
    last=sent()[-1]; print('posted:', last)
    assert last['channelId']=='811111111111111121' and last['embed']['author']['name']=='Radzu z Ekipy' and last['embed']['title'].startswith('Harvey Walters'), last

    # a roll made on the page itself: it comes back, lands in the log as sent, with the reason it was not posted as the player, and no error
    expect(page.locator('.sec-settings')).to_contain_text('Poszło od bota')
    page.click('[role=tab]:has-text("Umiejętności")')
    before=len(sent()); page.locator('#sheet-panel .rollbtn').first.click()   # a skill of the open tab (the left column has its own dice: Luck, Sanity)
    entry=page.locator('.rolllog li.roll').first
    expect(entry).to_contain_text('wysłano na Discorda'); expect(entry).to_contain_text('Poszło od bota, nie pod Twoim imieniem'); expect(entry).to_contain_text('Discord 50013')
    expect(page.locator('.msg.error')).to_have_count(0); assert len(sent())==before+1
    page.screenshot(path=SHOTS+'/discord-2b-rolled.png')

    # the account page says it is connected and can disconnect
    page.goto(BASE+'/account'); page.wait_for_selector('#discord')
    expect(page.locator('#discord')).to_contain_text('połączone z Discordem')
    page.screenshot(path=SHOTS+'/discord-3-account.png', full_page=True)
    page.click('#discord button:has-text("Odłącz")'); expect(page.locator('#discord')).to_contain_text('nie jest połączone')
    expect(page.locator('#discord a.btn.discord')).to_have_count(1)
    # ... and a roll no longer goes out: the card keeps its channel, the roll counts, the answer says why
    before=len(sent())
    r=page.evaluate("""async(id)=>{const r=await fetch('/api/characters/'+id+'/roll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request:{kind:'percentile',label:'x',target:50}})});return await r.json()}""", made)
    assert r['posted'] is False and r['error']=='discord_not_linked' and len(sent())==before, r

    # connecting again from the account page returns to the account page
    page.click('#discord a.btn.discord'); page.wait_for_url('**/account'); page.wait_for_selector('#discord')
    expect(page.locator('#discord')).to_contain_text('połączone z Discordem')
    assert not errs, errs
    print('discord e2e ok')
    b.close()
