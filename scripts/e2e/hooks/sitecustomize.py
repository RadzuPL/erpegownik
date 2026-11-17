"""Loaded by every e2e script through PYTHONPATH (see run.sh).

The cookie question is shown to everybody who has not answered it, and a card fixed at the bottom of the screen would sit on top of
buttons the suites click. So every browser context these suites make starts with the answer "remember my settings" already in
localStorage, as a person who agreed would have. The suite that tests the question itself (consent.py) sets
CHRONO_NO_CONSENT_HOOK=1 before it makes its contexts and gets a clean browser.
"""
import os

_SCRIPT = """
try {
  if (!localStorage.getItem('chronomancer.consent')) {
    localStorage.setItem('chronomancer.consent', JSON.stringify({ v: 1, level: 'all', at: new Date().toISOString() }));
  }
} catch (e) {}
"""

try:
    from playwright.sync_api import Browser

    _original = Browser.new_context

    def new_context(self, *args, **kwargs):
        context = _original(self, *args, **kwargs)
        if os.environ.get('CHRONO_NO_CONSENT_HOOK') != '1':
            context.add_init_script(_SCRIPT)
        return context

    Browser.new_context = new_context
except Exception:  # Playwright is not installed: nothing to do
    pass
