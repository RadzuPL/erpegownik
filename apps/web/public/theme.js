/* Theme: "auto" follows the system, "light" and "dark" are fixed. Loaded in <head> as a file (the CSP allows no inline
   script) so that the page never flashes the wrong colours.
   The choice is written to localStorage only when the person agreed to keep their preferences on this device (the record of
   that choice is kept by the app, see src/consent.ts, and read here); without it the choice lives in memory until the page
   is closed. */
(function () {
  'use strict';
  var KEY = 'chronomancer.theme';
  var CONSENT = 'chronomancer.consent';
  var MAX_AGE = 365 * 24 * 60 * 60 * 1000;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

  function agreed() {
    try {
      var v = JSON.parse(localStorage.getItem(CONSENT) || 'null');
      var at = v && typeof v.at === 'string' ? Date.parse(v.at) : NaN;
      return !!v && v.level === 'all' && isFinite(at) && Date.now() - at <= MAX_AGE;
    } catch (e) {
      return false;
    }
  }
  function fromStorage() {
    if (!agreed()) return 'auto';
    try {
      var value = localStorage.getItem(KEY);
      return value === 'light' || value === 'dark' ? value : 'auto';
    } catch (e) {
      return 'auto';
    }
  }
  function persist(mode) {
    if (!agreed()) return;
    try {
      if (mode === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, mode);
    } catch (e) {
      /* storage unavailable: the choice lasts until the page is closed */
    }
  }
  function resolve(mode) {
    return mode === 'auto' ? (media && media.matches ? 'light' : 'dark') : mode;
  }
  function apply(mode) {
    document.documentElement.setAttribute('data-theme', resolve(mode));
  }

  var current = fromStorage();

  window.ChronomancerTheme = {
    get: function () {
      return current;
    },
    set: function (mode) {
      current = mode;
      persist(mode);
      apply(mode);
    },
    /* called when the person agrees to keep their preferences: write down what is chosen now */
    sync: function () {
      persist(current);
    },
  };
  if (media && media.addEventListener) {
    media.addEventListener('change', function () {
      if (current === 'auto') apply('auto');
    });
  }
  apply(current);
})();
