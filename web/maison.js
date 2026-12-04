/*
 * Maison: what the house says, on the home screen and the clock screensaver, read only.
 *
 * CONFIG.maisonUrl (maison_url in config.properties) is a small JSON endpoint on the home network, never Home
 * Assistant itself: the TV gets the values, no token, and can't switch anything. Every 15 seconds it answers:
 *   {"t_int": 20.2, "t_ext": 7.3, "voiture": {"pct": 79, "charge": false, "fin": null},
 *    "alertes": ["Baie vitrée salon ouverte"], "message": {"texte": "...", "de": "Alex", "heure": "19:42", "id": "..."}}
 * Shown: next to the quotes, the temperatures, the car and the alerts only while there are some (A); on the clock
 * screensaver, the same line under the date (C); and a message at the top of the screen while there is one.
 * ES5 only, like the rest of web/: the TVs' Chromium can be old.
 */
var Maison = (function () {
  'use strict';
  var URL = (window.CONFIG && CONFIG.maisonUrl) || '';
  var EVERY = 15000;
  var data = null;

  // Material Symbols (Apache 2.0), as inline SVG so they take the text's colour.
  var PATHS = {
    home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    thermo: 'M15 13V5c0-1.66-1.34-3-3-3S9 3.34 9 5v8c-1.21.91-2 2.37-2 4 0 2.76 2.24 5 5 5s5-2.24 5-5c0-1.63-.79-3.09-2-4zm-4-8c0-.55.45-1 1-1s1 .45 1 1h-1v1h1v2h-1v1h1v2h-2V5z',
    car: 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z',
    bolt: 'M7 2v11h3v9l7-12h-4l4-8z',
    warn: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
    chat: 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z'
  };

  function icon(name) {
    return '<svg viewBox="0 0 24 24"><path d="' + PATHS[name] + '"/></svg>';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function deg(v) {
    return v === null || v === undefined ? '–' : String(v).replace('.', ',') + '°';
  }

  /** The line's items, as HTML: [home 20,2°] [thermo 7,3°] [car 79 %] [warn alert]... */
  function items(long) {
    if (!data) return [];
    var out = [];
    out.push('<span class="m">' + icon('home') + deg(data.t_int) + '</span>');
    out.push('<span class="m">' + icon('thermo') + deg(data.t_ext) + (long ? ' dehors' : '') + '</span>');
    var v = data.voiture;
    if (v && v.pct !== null && v.pct !== undefined) {
      var car = v.pct + ' %';
      if (v.charge) car += v.fin ? ' · pleine à ' + v.fin : ' · en charge';
      out.push('<span class="m">' + icon(v.charge ? 'bolt' : 'car') + esc(car) + '</span>');
    }
    var a = data.alertes || [];
    if (a.length) {
      var text = a.length > 2 && !long ? a[0] + ' (+' + (a.length - 1) + ')' : a.join(', ');
      out.push('<span class="m alert">' + icon('warn') + esc(text) + '</span>');
    }
    return out;
  }

  /** A: the line at the end of the tab row, inside #quotes (home.js's renderQuotes calls this after drawing it). */
  function chips(quotes) {
    var q = quotes || document.getElementById('quotes');
    if (!q) return;
    var box = q.querySelector('.maison');
    if (!box) {
      box = document.createElement('span');
      box.className = 'maison';
      q.insertBefore(box, q.firstChild);
    }
    box.innerHTML = items(false).join('');
  }

  /** C: the same line on the clock screensaver, under the date (home.js's showAmbient calls this). */
  function ambient(shift) {
    var a = shift || document.querySelector('#ambient .shift');
    if (!a) return;
    var box = a.querySelector('.maison');
    if (!box) {
      box = document.createElement('div');
      box.className = 'maison';
      a.appendChild(box);
    }
    box.innerHTML = items(true).join('');
    pictures(a.parentNode);
  }

  // MARK: - Pictures: paintings and places of the world, served by the same endpoint, with a crossfade and a slow
  // zoom, so nothing stays put on the panel. One slideshow behind the screensaver's clock (every 90 s), one behind
  // the home screen while it has no picks (every 3 minutes).

  function origin() {
    var m = /^(https?:\/\/[^\/]+)/.exec(URL);
    return m ? m[1] : '';
  }

  /** A slideshow in `cls` boxes: alive(box) says whether it should go on, else the box goes. */
  function Slideshow(cls, every, alive) {
    var timer = 0, front = 0, order = [], at = 0;

    function next(box) {
      var list = data && data.fonds;
      if (!box.parentNode || !alive(box) || !list || !list.length) {
        if (box.parentNode) box.parentNode.removeChild(box);
        return;
      }
      if (at >= order.length) {   // every picture once, in a new order each round
        order = [];
        for (var i = 0; i < list.length; i++) order.splice(Math.floor(Math.random() * (i + 1)), 0, i);
        at = 0;
      }
      var f = list[order[at++] % list.length];
      var imgs = box.querySelectorAll('.img'), incoming = imgs[1 - front], outgoing = imgs[front];
      var probe = new Image();
      probe.onload = function () {
        incoming.style.backgroundImage = 'url("' + probe.src + '")';
        incoming.className = 'img';   // back to its start size, without a transition
        incoming.offsetWidth;   // eslint-disable-line no-unused-expressions
        incoming.className = 'img on zoom';
        outgoing.className = 'img zoom';
        box.querySelector('.legend').textContent = f.legende || '';
        front = 1 - front;
      };
      probe.src = origin() + f.url;
      timer = setTimeout(function () { next(box); }, every);
    }

    /** Starts it in `holder` (first child) unless it runs there already. */
    return function (holder) {
      var list = data && data.fonds;
      if (!holder || !list || !list.length || holder.querySelector('.' + cls)) return;
      var box = document.createElement('div');
      box.className = 'fonds ' + cls;
      box.innerHTML = '<div class="img"></div><div class="img"></div><div class="veil"></div><div class="legend"></div>';
      holder.insertBefore(box, cls === 'home-fonds' ? holder.querySelector('.lift') : holder.firstChild);
      clearTimeout(timer);
      next(box);
    };
  }

  var pictures = Slideshow('saver-fonds', 90000, function (box) { return /\bon\b/.test(box.parentNode.className); });
  var homePictures = Slideshow('home-fonds', 180000, function () { return true; });

  /** Behind the home screen: in the sky layer, over the plain gradient; home.css shows it only without picks. */
  function homeBackground() {
    var sky = document.getElementById('sky');
    if (sky) homePictures(sky);
  }

  /** The message at the top of the screen, over everything, while Home Assistant has one. */
  function message() {
    var m = data && data.message, box = document.getElementById('tvmsg');
    if (!box) return;
    if (!m || !m.texte) {
      box.className = '';
      return;
    }
    if (box.getAttribute('data-id') !== m.id) {
      box.setAttribute('data-id', m.id);
      box.innerHTML = '<span class="ic">' + icon('chat') + '</span><span class="t">' + esc(m.texte) + '</span>'
        + '<span class="by">' + esc(m.de || '') + (m.heure ? ' · ' + esc(m.heure) : '') + '</span>';
    }
    box.className = 'on';
  }

  function draw() {
    chips();
    ambient();
    message();
    homeBackground();
    update();
  }

  /**
   * A newer build on the home server (boot.js): start again with it, but only while the clock screensaver shows,
   * so nobody is in the middle of something. Also when this start came from the package because the server was away.
   */
  function update() {
    var v = data && data.version;
    if (!v || !window.BOOT_URL || v === window.BOOT_VERSION || !document.querySelector('#ambient.on')) return;
    try {   // at most once every 10 minutes, should the server keep failing halfway
      var last = +sessionStorage.getItem('fmtv.bootReload') || 0;
      if (Date.now() - last < 600000) return;
      sessionStorage.setItem('fmtv.bootReload', String(Date.now()));
    } catch (e) {}
    location.reload();
  }

  function poll() {
    var x = new XMLHttpRequest();
    x.open('GET', URL + (URL.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), true);
    x.timeout = 8000;
    x.onload = function () {
      if (x.status === 200) {
        try { data = JSON.parse(x.responseText); } catch (e) { return; }
        draw();
      }
      // Anything else (Home Assistant restarting): keep the last values on screen.
    };
    x.send();
  }

  if (URL) {
    poll();
    setInterval(poll, EVERY);
  }

  return {chips: chips, ambient: ambient, on: !!URL};
})();
