# Two windows of one account on the same sheet: what is kept apart from the values (a note, the settings, the picture) carries a
# counter, so the window that saw an older state is refused instead of overwriting the newer one. Needs a fresh instance
# (run.sh starts one) and the account that cards.py makes, so it runs after it.
from playwright.sync_api import sync_playwright, expect
import os, struct, zlib
BASE=os.environ.get('CHRONO_URL','http://127.0.0.1:8099'); SHOTS='/tmp/chronomancer-shots'
USER=os.environ.get('CHRONO_USER_EMAIL','gracz3@example.test'); USER_PW=os.environ.get('CHRONO_USER_PASSWORD','tymczasowe-haslo-3')
errs=[]
def watch(page):
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
def login(page, email, pw):
    page.goto(BASE+'/login'); page.fill('input[name=email]',email); page.fill('input[name=password]',pw); page.click('button[type=submit]'); page.wait_for_selector('.nav')
def call(page, method, path, body=None):
    return page.evaluate("""async([m,p,b])=>{const r=await fetch(p,{method:m,headers:b===null?{}:{'Content-Type':'application/json'},body:b===null?undefined:JSON.stringify(b)});return {status:r.status,body:await r.json().catch(()=>null)}}""",[method,path,body])
def png(path, rgb):
    # a 16x16 picture of one colour, written by hand (no imaging library needed)
    raw=b''.join(b'\x00'+bytes(rgb)*16 for _ in range(16))
    def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(path,'wb').write(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',16,16,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))

with sync_playwright() as pw:
    b=pw.chromium.launch()
    # the account that cards.py made (the admin has used up its logins by now: the limit is 10 in 15 minutes per account)
    A=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(A)
    B=b.new_context(viewport={'width':1280,'height':900}, locale='pl-PL').new_page(); watch(B)
    login(A,USER,USER_PW); login(B,USER,USER_PW)
    card=call(A,'POST','/api/characters',{'templateId':'coc7-modern'})['body']['character']['id']
    for p in (A,B):
        p.goto(BASE+'/c/'+card); p.wait_for_selector('.sheet')

    # ---- a note: A writes, B (which saw the empty note) writes after it
    for p in (A,): p.click('button[role=tab]:has-text("Notatki z sesji")'); p.click('text=Nowa notatka'); p.wait_for_selector('textarea[name=note-body]')
    B.click('button[role=tab]:has-text("Notatki z sesji")'); B.wait_for_selector('textarea[name=note-body]')
    A.fill('textarea[name=note-body]','z okna A'); expect(A.locator('.note .save')).to_have_text('Zapisano')
    B.fill('textarea[name=note-body]','z okna B'); B.wait_for_selector('.note .conflict-note')
    expect(B.locator('.note .save')).to_have_text('Konflikt')
    assert 'Nic nie zostało nadpisane' in B.inner_text('.note .conflict-note')
    B.screenshot(path=SHOTS+'/conflict-note.png')
    nid=A.get_attribute('li.note','data-note')
    assert call(A,'GET',f'/api/characters/{card}/notes/{nid}')['body']['note']['body']=='z okna A', 'the stale window must not have written'
    # B takes the saved one, then writes on top of it: that goes through
    B.click('.note .conflict-note >> text=Wczytaj zapisaną'); expect(B.locator('textarea[name=note-body]')).to_have_value('z okna A')
    expect(B.locator('.note .conflict-note')).to_have_count(0)
    B.fill('textarea[name=note-body]','z okna A i B'); expect(B.locator('.note .save')).to_have_text('Zapisano')
    # A is stale now: it chooses to keep its own text, which is then saved
    A.fill('textarea[name=note-body]','tylko A'); A.wait_for_selector('.note .conflict-note')
    A.click('.note .conflict-note >> text=Zachowaj moją'); expect(A.locator('.note .save')).to_have_text('Zapisano')
    assert call(B,'GET',f'/api/characters/{card}/notes/{nid}')['body']['note']['body']=='tylko A'
    # a note deleted in another window: the text stays, nothing is retried
    B.fill('textarea[name=note-body]','B jeszcze pisze'); B.wait_for_selector('.note .conflict-note')
    call(A,'DELETE',f'/api/characters/{card}/notes/{nid}')
    B.click('.note .conflict-note >> text=Wczytaj zapisaną'); B.wait_for_selector('.note p.msg.warn:has-text("usunięto")')
    expect(B.locator('.note .save')).to_have_text('Usunięta'); expect(B.locator('textarea[name=note-body]')).to_have_value('B jeszcze pisze')
    B.screenshot(path=SHOTS+'/conflict-note-gone.png')

    # ---- the settings: A changes a rule, B (which saw the old ones) changes another
    for p in (A,B): p.click('button[role=tab]:has-text("Ustawienia")'); p.wait_for_selector('input[name=rule-spend-luck]')
    A.click('input[name=rule-spend-luck]'); A.wait_for_selector('text=Zapisano.')       # the rule is on by default
    B.select_option('select[name=rule-max-dice]','2')
    B.wait_for_selector('text=zostały w międzyczasie zmienione')
    B.screenshot(path=SHOTS+'/conflict-settings.png')
    s=call(A,'GET','/api/characters/'+card)['body']['character']
    assert s['settings']['rules']['spendLuck'] is False and s['settings']['rules']['maxDice']==1, s['settings']
    # B shows the saved ones now (the dice select went back), and a second try goes through
    expect(B.locator('input[name=rule-spend-luck]')).not_to_be_checked(); expect(B.locator('select[name=rule-max-dice]')).to_have_value('1')
    B.select_option('select[name=rule-max-dice]','2'); B.wait_for_selector('text=Zapisano.')
    s=call(A,'GET','/api/characters/'+card)['body']['character']
    assert s['settings']['rules']['spendLuck'] is False and s['settings']['rules']['maxDice']==2, s['settings']

    # ---- the picture: A sets one, B (which saw none) sets another
    red='/tmp/conflict-red.png'; blue='/tmp/conflict-blue.png'; png(red,(200,30,30)); png(blue,(30,30,200))
    def crop_with(page, path):                                     # a chosen file opens the crop first; "use this crop" sends it
        page.set_input_files('input[name=avatar]', path); page.wait_for_selector('.crop-dialog canvas'); page.click('button[name=crop-use]')
    crop_with(A, red); A.wait_for_selector('.avatar-btn img')
    crop_with(B, blue); B.wait_for_selector('.avatar-error')
    assert 'zmieniono w innym oknie' in B.inner_text('.avatar-error'), B.inner_text('.avatar-error')
    B.screenshot(path=SHOTS+'/conflict-avatar.png')
    expect(B.locator('.avatar-btn img')).to_have_count(1)          # B shows the one that is saved
    version=call(A,'GET','/api/characters/'+card)['body']['character']['avatarVersion']
    assert version and f'v={version}'.replace(':','%3A') in B.get_attribute('.avatar-btn img','src'), (version, B.get_attribute('.avatar-btn img','src'))
    # a second try from B goes through, and so does a removal
    crop_with(B, blue); expect(B.locator('.avatar-error')).to_have_count(0)
    for _ in range(50):                                            # the upload is still on its way when set_input_files returns
        if call(A,'GET','/api/characters/'+card)['body']['character']['avatarVersion']!=version: break
        B.wait_for_timeout(100)
    assert call(A,'GET','/api/characters/'+card)['body']['character']['avatarVersion']!=version
    B.click('.avatar-remove'); expect(B.locator('.avatar-btn img')).to_have_count(0)
    assert call(A,'GET','/api/characters/'+card)['body']['character']['avatarVersion'] is None

    print('page errors:', errs); assert not errs, errs
    b.close()
print('conflicts: ok')
