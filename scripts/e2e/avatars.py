# The picture of an account: cropped from a bigger image in the account settings (pan and zoom decide what is kept), shown as a small
# round picture next to the name in the top bar and in the lists of people, removed again; the picture the Google / Discord buttons
# offer; and the crop in front of the picture of a character. New accounts only, so that nothing here changes what other suites count.
from playwright.sync_api import sync_playwright, expect
from PIL import Image
import io, os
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


def login(browser, email, name, viewport=None):
    ctx = browser.new_context(viewport=viewport or {'width': 1280, 'height': 900}, locale='pl-PL')
    page = ctx.new_page(); watch(page)
    page.goto(BASE + '/login'); page.fill('input[name=email]', email); page.fill('input[name=password]', PW)
    page.click('button[type=submit]'); page.wait_for_selector('.nav')
    assert call(page, 'PATCH', '/api/auth/me', {'displayName': name})['status'] == 200
    return ctx, page


def two_halves(path):
    """600x300: the left square is red, the right one blue, so what the crop keeps can be read from one pixel."""
    im = Image.new('RGB', (600, 300), (30, 30, 200))
    im.paste((210, 30, 30), (0, 0, 300, 300))
    im.save(path)


def stored(page, user_id):
    """The picture as the server keeps it: (width, height, pixel at the middle, pixel at the right edge)."""
    raw = page.evaluate("""async(u)=>{const r=await fetch('/api/users/'+u+'/avatar');const b=new Uint8Array(await r.arrayBuffer());return Array.from(b)}""", user_id)
    im = Image.open(io.BytesIO(bytes(raw))).convert('RGB')
    return im.size, im.getpixel((128, 128)), im.getpixel((250, 128)), im.getpixel((5, 128))


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    adm_ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pl-PL', storage_state=OUT + '/admin-state.json')
    adm = adm_ctx.new_page(); watch(adm)
    adm.goto(BASE + '/'); adm.wait_for_selector('.nav')
    for email in ('obrazek-a@example.test', 'obrazek-b@example.test'):
        r = call(adm, 'POST', '/api/admin/users', {'email': email, 'password': PW, 'role': 'user', 'locale': 'pl'})
        assert r['status'] in (201, 409), r

    a_ctx, a = login(browser, 'obrazek-a@example.test', 'Ala Obrazkowa')
    b_ctx, b = login(browser, 'obrazek-b@example.test', 'Bartek Obrazkowy')
    a_id = call(a, 'GET', '/api/auth/me')['body']['user']['id']
    two_halves('/tmp/avatar-halves.png')

    # ---- no picture yet: the initials, in the bar and on the account page
    a.goto(BASE + '/account'); a.wait_for_selector('#avatar')
    expect(a.locator('.hdr-user .avatar')).to_have_text('AO')
    expect(a.locator('#avatar img.avatar')).to_have_count(0)
    expect(a.locator('#avatar a[data-avatar-from=discord]')).to_have_count(1)   # the run has Discord set up
    expect(a.locator('#avatar a[data-avatar-from=google]')).to_have_count(0)    # and no Google
    a.screenshot(path=OUT + '/90-avatar-account-empty.png', full_page=True)

    # ---- a file that is not a picture is refused before anything is sent
    open('/tmp/avatar-not.png', 'wb').write(b'this is not a picture')
    # (it opens the dialog, which says so and goes back to the choice of a picture, so that another one can be tried)
    a.set_input_files('input[name=account-avatar]', '/tmp/avatar-not.png')
    expect(a.locator('.crop-dialog .msg.error')).to_contain_text('Nie umiem wczytać'); expect(a.locator('.crop-dialog canvas')).to_have_count(0)
    a.click('button[name=picture-cancel]'); expect(a.locator('.crop-dialog')).to_have_count(0)
    assert call(a, 'GET', '/api/auth/me')['body']['user']['avatarVersion'] is None

    # ---- the crop: the middle square first (half red, half blue), then zoomed in and dragged to the left edge (all red)
    a.set_input_files('input[name=account-avatar]', '/tmp/avatar-halves.png')
    a.wait_for_selector('.crop-dialog canvas')
    a.screenshot(path=OUT + '/91-avatar-crop.png')
    canvas = a.locator('.crop-canvas'); box = canvas.bounding_box()
    # cancelling keeps nothing
    a.click('button[name=crop-cancel]'); expect(a.locator('.crop-dialog')).to_have_count(0)
    assert call(a, 'GET', '/api/auth/me')['body']['user']['avatarVersion'] is None
    a.set_input_files('input[name=account-avatar]', '/tmp/avatar-halves.png'); a.wait_for_selector('.crop-dialog canvas')
    box = a.locator('.crop-canvas').bounding_box()
    a.locator('.crop-zoom input').fill('200')                                   # twice as close
    a.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    a.mouse.down(); a.mouse.move(box['x'] + box['width'] / 2 + 250, box['y'] + box['height'] / 2, steps=8); a.mouse.up()
    a.screenshot(path=OUT + '/92-avatar-crop-moved.png')
    a.click('button[name=crop-use]')
    expect(a.locator('.crop-dialog')).to_have_count(0)
    expect(a.locator('#avatar img.avatar')).to_have_count(1)
    expect(a.locator('.hdr-user img.avatar')).to_have_count(1)                 # the small one, left of the name
    size, mid, right, left = stored(a, a_id)
    assert size == (256, 256), size
    assert mid[0] > 150 and mid[2] < 90, ('the middle should be red after dragging to the left edge', mid)
    assert right[0] > 150 and right[2] < 90 and left[0] > 150, (right, left)
    a.screenshot(path=OUT + '/93-avatar-account-set.png', full_page=True)

    # ---- the wheel zooms, the keys move: a second crop, zoomed all the way out so the middle shows both colours
    a.set_input_files('input[name=account-avatar]', '/tmp/avatar-halves.png'); a.wait_for_selector('.crop-dialog canvas')
    a.locator('.crop-canvas').focus()
    for _ in range(3): a.keyboard.press('ArrowLeft')
    a.keyboard.press('+')
    assert int(a.locator('.crop-zoom input').input_value()) > 100
    a.keyboard.press('Escape'); expect(a.locator('.crop-dialog')).to_have_count(0)  # Escape closes it as well

    # ---- somebody who shares a campaign sees the picture next to the name; a stranger cannot fetch it
    b_id = call(b, 'GET', '/api/auth/me')['body']['user']['id']
    assert call(b, 'GET', f'/api/users/{a_id}/avatar')['status'] == 404
    cid = call(a, 'POST', '/api/campaigns', {'name': 'Kampania Obrazków', 'myRole': 'gm', 'people': []})['body']['campaign']['id']
    token = call(a, 'POST', f'/api/campaigns/{cid}/invite', {})['body']['invite']['token']
    assert call(b, 'POST', f'/api/invites/{token}/accept', {})['body']['joined'] is True
    assert call(b, 'GET', f'/api/users/{a_id}/avatar')['status'] == 200
    b.goto(BASE + f'/campaigns/{cid}?tab=people'); b.wait_for_selector('.people-list')
    expect(b.locator('.people-list li[data-member-name="Ala Obrazkowa"] img.avatar')).to_have_count(1)
    expect(b.locator('.people-list li[data-member-name="Bartek Obrazkowy"] img.avatar')).to_have_count(0)  # no picture: initials
    b.screenshot(path=OUT + '/94-avatar-people.png', full_page=True)

    # ---- a character's picture is cropped too, and the character's own picture wins over the account's in the list
    card = call(a, 'POST', '/api/characters', {'templateId': 'coc7-modern'})['body']['character']['id']
    a.goto(BASE + f'/c/{card}'); a.wait_for_selector('input[name=avatar]', state='attached')
    # scrolled down, so that the header of the sheet sticks: the dialog is still in the middle of the screen, whole (it was once laid out inside
    # the sticky header, whose blur makes it the box of anything fixed, and its top went off the screen)
    a.evaluate('window.scrollTo(0, document.body.scrollHeight)'); a.wait_for_timeout(300)
    a.set_input_files('input[name=avatar]', '/tmp/avatar-halves.png'); a.wait_for_selector('.crop-dialog canvas')
    dlg = a.locator('.crop-dialog').bounding_box(); vh = a.viewport_size['height']
    assert dlg['y'] >= 0 and dlg['y'] + dlg['height'] <= vh, (dlg, vh)
    a.screenshot(path=OUT + '/95-avatar-crop-character.png')
    a.click('button[name=crop-use]'); a.wait_for_selector('.avatar-btn img')
    assert call(a, 'GET', f'/api/characters/{card}')['body']['character']['avatarVersion']

    # ---- the picture can also be pasted (a screen snip, Ctrl+V), pasted with the button (a phone), or dropped on the dialog or the button
    Image.new('RGB', (200, 200), (30, 30, 200)).save('/tmp/avatar-blue.png')
    blue_bytes = list(open('/tmp/avatar-blue.png', 'rb').read())

    def version():
        return call(a, 'GET', f'/api/characters/{card}')['body']['character']['avatarVersion']

    def transfer(kind, target='window'):
        # a DataTransfer with one PNG file in a synthetic paste or drop event: what the browser makes of a snip or a dragged file
        a.evaluate('''([bytes, kind, target]) => {
            const dt = new DataTransfer();
            dt.items.add(new File([new Uint8Array(bytes)], 'snip.png', { type: 'image/png' }));
            const el = target === 'window' ? window : document.querySelector(target);
            if (kind === 'paste') el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
            else {
              el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
              el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
            }
        }''', [blue_bytes, kind, target])

    a.evaluate('window.scrollTo(0, 0)')
    a.click('.avatar-btn'); a.wait_for_selector('.picture-drop')
    expect(a.locator('button[name=picture-choose]')).to_be_visible()
    assert 'Ctrl+V' in a.inner_text('.picture-drop'), a.inner_text('.picture-drop')
    a.screenshot(path=OUT + '/95a-picture-source.png')
    # Ctrl+V with only text on the clipboard: said so, and the dialog stays open
    a.evaluate('''() => { const dt = new DataTransfer(); dt.setData('text/plain', 'tekst');
        window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }''')
    expect(a.locator('.crop-dialog .msg.error')).to_contain_text('nie ma obrazka')
    before = version()
    transfer('paste'); a.wait_for_selector('.crop-dialog canvas')
    a.screenshot(path=OUT + '/95b-picture-pasted.png')
    a.click('button[name=crop-use]'); expect(a.locator('.crop-dialog')).to_have_count(0)
    for _ in range(50):
        if version() != before: break
        a.wait_for_timeout(100)
    assert version() != before
    raw = a.evaluate(f'''async()=>{{const r=await fetch('/api/characters/{card}/avatar');return Array.from(new Uint8Array(await r.arrayBuffer()))}}''')
    px = Image.open(io.BytesIO(bytes(raw))).convert('RGB').getpixel((128, 128))
    assert px[2] > 150 and px[0] < 90, ('the pasted blue picture should be kept', px)
    # a file dropped on the open dialog
    a.click('.avatar-btn'); a.wait_for_selector('.picture-drop')
    transfer('drop', '.picture-drop'); a.wait_for_selector('.crop-dialog canvas')
    a.click('button[name=crop-cancel]'); expect(a.locator('.crop-dialog')).to_have_count(0)
    # a file dropped straight on the picture of the sheet opens the crop
    transfer('drop', '.avatar-btn'); a.wait_for_selector('.crop-dialog canvas')
    a.keyboard.press('Escape'); expect(a.locator('.crop-dialog')).to_have_count(0)
    # the Paste button reads the clipboard (a phone has no Ctrl+V); a browser asks first, here the context is given the permission
    a_ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE)
    a.evaluate('''async (bytes) => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(bytes)], { type: 'image/png' }) })]); }''', blue_bytes)
    a.click('.avatar-btn'); a.wait_for_selector('button[name=picture-paste]')
    a.click('button[name=picture-paste]'); a.wait_for_selector('.crop-dialog canvas')
    a.click('button[name=crop-cancel]')
    a.evaluate('''async () => { await navigator.clipboard.writeText('tylko tekst'); }''')
    a.click('.avatar-btn'); a.click('button[name=picture-paste]')
    expect(a.locator('.crop-dialog .msg.error')).to_contain_text('nie ma obrazka')
    a.click('button[name=picture-cancel]'); expect(a.locator('.crop-dialog')).to_have_count(0)

    # ---- on a phone the dialog fits and the controls can be reached
    p_ctx = browser.new_context(viewport={'width': 375, 'height': 700}, locale='pl-PL', storage_state=a_ctx.storage_state())
    ph = p_ctx.new_page(); watch(ph)
    ph.goto(BASE + '/account'); ph.wait_for_selector('#avatar')
    ph.set_input_files('input[name=account-avatar]', '/tmp/avatar-halves.png'); ph.wait_for_selector('.crop-dialog canvas')
    ph.screenshot(path=OUT + '/96-avatar-crop-phone.png')
    dlg = ph.locator('.crop-dialog').bounding_box(); assert dlg['x'] >= 0 and dlg['x'] + dlg['width'] <= 375, dlg
    expect(ph.locator('button[name=crop-use]')).to_be_visible()
    ph.click('button[name=crop-cancel]')
    ph.screenshot(path=OUT + '/97-avatar-account-phone.png', full_page=True)
    ph.click('button[name=avatar-upload]'); ph.wait_for_selector('.picture-drop')
    dlg = ph.locator('.crop-dialog').bounding_box(); assert dlg['x'] >= 0 and dlg['x'] + dlg['width'] <= 375, dlg
    ph.screenshot(path=OUT + '/97a-picture-source-phone.png')
    ph.click('button[name=picture-cancel]')

    # ---- removing it: back to the initials everywhere
    a.goto(BASE + '/account'); a.wait_for_selector('#avatar img.avatar')
    a.click('#avatar .btn.danger'); a.click('#avatar .btn.danger')
    expect(a.locator('#avatar img.avatar')).to_have_count(0)
    expect(a.locator('.hdr-user .avatar')).to_have_text('AO')
    assert call(b, 'GET', f'/api/users/{a_id}/avatar')['status'] == 404

    # ---- the light theme
    a.evaluate("localStorage.setItem('erpegownik.theme','light')"); a.reload(); a.wait_for_selector('#avatar')
    a.screenshot(path=OUT + '/98-avatar-account-light.png', full_page=True)
    a.click('button[name=avatar-upload]'); a.wait_for_selector('.picture-drop')
    a.screenshot(path=OUT + '/98a-picture-source-light.png')
    a.click('button[name=picture-cancel]')

    print('page errors:', errors); assert not errors, errors
    browser.close()
