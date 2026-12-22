"""Loaded by every e2e script through PYTHONPATH (see run.sh).

The cookie question is shown to everybody who has not answered it, and a card fixed at the bottom of the screen would sit on top of
buttons the suites click. So every browser context these suites make starts with the answer "remember my settings" already in
localStorage, as a person who agreed would have. The suite that tests the question itself (consent.py) sets
CHRONO_NO_CONSENT_HOOK=1 before it makes its contexts and gets a clean browser.

The tutorial of a new account is hidden for the same reason; the suite about it (tour.py) sets CHRONO_TOUR=1.
"""
import os

_NO_TOUR = """
(() => {
  const css = new CSSStyleSheet();
  css.replaceSync('.tour, .tour-ring { display: none !important; }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, css];
})();
"""

_SCRIPT = """
try {
  if (!localStorage.getItem('erpegownik.consent')) {
    localStorage.setItem('erpegownik.consent', JSON.stringify({ v: 1, level: 'all', at: new Date().toISOString() }));
  }
} catch (e) {}
"""

try:
    from playwright.sync_api import Browser

    _original = Browser.new_context
    _counter = [0]

    def new_context(self, *args, **kwargs):
        context = _original(self, *args, **kwargs)
        # every context comes from its own address (the server trusts X-Forwarded-For, see run.sh), so that the whole run does not
        # share the 40 logins per 15 minutes that one address gets
        _counter[0] += 1
        n = _counter[0] + os.getpid() % 200 * 1000
        headers = dict(kwargs.get('extra_http_headers') or {})
        headers.setdefault('X-Forwarded-For', f'10.{(n >> 16) & 255}.{(n >> 8) & 255}.{n & 255}')
        context.set_extra_http_headers(headers)
        if os.environ.get('CHRONO_NO_CONSENT_HOOK') != '1':
            context.add_init_script(_SCRIPT)
        if os.environ.get('CHRONO_TOUR') != '1':
            context.add_init_script(_NO_TOUR)
        return context

    Browser.new_context = new_context
except Exception:  # Playwright is not installed: nothing to do
    pass
