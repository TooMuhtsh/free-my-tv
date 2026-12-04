/*
 * Boot: loads the app's styles and scripts from the home server when it answers (BOOT_URL, live_url in
 * config.properties), else the copies inside the package. So a change built on the server reaches the TV at the next
 * start, without signing or installing again. Only the manifest (tizen/config.xml) still needs a new install.
 * The scripts run in this page either way, so the TV's APIs work the same. ES5, like the rest of web/.
 */
(function () {
  'use strict';
  var STYLES = ['home.css', 'maison.css'];
  var SCRIPTS = ['config.js', 'coins.js', 'i18n.js', 'strings.js', 'tv.js', 'zones.js', 'sha256.js', 'trakt.js',
    'data.js', 'maison.js', 'home.js'];
  var remote = window.BOOT_URL || '';
  var LOCAL_FLAG = 'fmtv.bootLocal';

  // A remote start that failed halfway left this flag: this start uses the package's copies, and clears it.
  try {
    if (sessionStorage.getItem(LOCAL_FLAG) === '1') {
      sessionStorage.removeItem(LOCAL_FLAG);
      remote = '';
    }
  } catch (e) {}

  function load(base, version) {
    var q = version ? '?v=' + encodeURIComponent(version) : '';
    window.BOOT_VERSION = version || '';
    window.BOOT_FROM = base ? 'server' : 'package';
    for (var i = 0; i < STYLES.length; i++) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = base + STYLES[i] + q;
      document.head.appendChild(link);
    }
    var left = SCRIPTS.length;
    for (var j = 0; j < SCRIPTS.length; j++) {
      var s = document.createElement('script');
      s.src = base + SCRIPTS[j] + q;
      s.async = false;   // run in order, as the static tags did
      s.onload = function () {
        if (--left === 0) started();
      };
      s.onerror = function () {
        if (!base) return;
        // The server went away halfway: start again from the package.
        try { sessionStorage.setItem(LOCAL_FLAG, '1'); } catch (e) {}
        location.reload();
      };
      document.body.appendChild(s);
    }
  }

  function started() {
    // home.js waits for the page's load to place its buttons once the font is in; it may be past already.
    if (document.readyState === 'complete') {
      var ev = document.createEvent('Event');
      ev.initEvent('load', false, false);
      window.dispatchEvent(ev);
    }
  }

  if (!remote) {
    load('', '');
    return;
  }
  var x = new XMLHttpRequest(), done = false;
  function fallback() {
    if (done) return;
    done = true;
    load('', '');
  }
  x.open('GET', remote + 'version.json?t=' + Date.now(), true);
  x.timeout = 2500;
  x.onload = function () {
    if (done) return;
    var v = null;
    try { v = x.status === 200 ? JSON.parse(x.responseText).version : null; } catch (e) {}
    if (!v) { fallback(); return; }
    done = true;
    load(remote, v);
  };
  x.onerror = x.ontimeout = fallback;
  x.send();
})();
