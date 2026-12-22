/* rink.js: the canvas renderer. World units are feet; see CONTRACT.md. */
(function () {
  'use strict';
  var TAU = Math.PI * 2, HX = 100, HY = 42.5, CR = 28, MARGIN = 2;
  var FONT = '"Barlow Condensed", "Arial Narrow", system-ui, sans-serif';
  var GOOD = '#2fbf83', BAD = '#ff6a5c';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }
  function seeded(s) {
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function rinkPath(c, grow) {
    rr(c, -HX - grow, -HY - grow, 2 * (HX + grow), 2 * (HY + grow), CR + grow);
  }
  function line(c, x0, y0, x1, y1) {
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  }
  function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }

  /* ---------- the ice ---------- */

  var LIT = {
    blue: '#1f55b5', red: '#cf2c38', centre: '#cf2c38', circle: '#cf2c38', dot: '#cf2c38',
    crease: 'rgba(96,176,232,.55)', creaseLine: '#cf2c38', mid: '#1f55b5',
    pipe: '#d3182f', mesh: 'rgba(70,90,110,.5)', netFill: 'rgba(255,255,255,.75)', dash: '#f4f8fb'
  };
  var DARK = {
    blue: 'rgba(112,160,226,.34)', red: 'rgba(150,178,212,.26)', centre: 'rgba(150,178,212,.26)',
    circle: 'rgba(150,178,212,.2)', dot: 'rgba(150,178,212,.26)', crease: 'rgba(110,160,220,.09)',
    creaseLine: 'rgba(150,178,212,.24)', mid: 'rgba(112,160,226,.2)', pipe: 'rgba(170,195,225,.42)',
    mesh: 'rgba(150,178,212,.13)', netFill: 'rgba(120,150,190,.05)', dash: null
  };

  // Paint under the ice. px = one device pixel in feet, the floor for hairlines.
  function markings(c, P, px) {
    var thin = Math.max(0.3, 1.3 * px), s, i;
    c.lineCap = 'butt';
    c.strokeStyle = P.centre; c.lineWidth = 1; line(c, 0, -HY, 0, HY);
    if (P.dash) {
      c.strokeStyle = P.dash; c.lineWidth = 0.36; c.setLineDash([1, 1.4]);
      line(c, 0, -HY, 0, HY); c.setLineDash([]);
    }
    c.strokeStyle = P.mid; c.lineWidth = thin; disc(c, 0, 0, 15); c.stroke();
    c.fillStyle = P.mid; disc(c, 0, 0, 0.7); c.fill();
    c.strokeStyle = P.red; c.beginPath(); c.arc(0, HY, 10, Math.PI, TAU); c.stroke();

    for (s = -1; s <= 1; s += 2) {
      c.strokeStyle = P.blue; c.lineWidth = 1.05; line(c, s * 25, -HY, s * 25, HY);
      c.strokeStyle = P.red; c.lineWidth = thin;
      line(c, s * 89, -HY, s * 89, HY);
      line(c, s * 89, -11, s * 100, -14);
      line(c, s * 89, 11, s * 100, 14);

      // crease: 8 ft wide, straight 4.5 ft, closed by a 6 ft arc
      var th = Math.asin(4 / 6);
      c.beginPath();
      c.moveTo(s * 89, -4);
      c.lineTo(s * (89 - 4.47), -4);
      if (s > 0) c.arc(89, 0, 6, Math.PI + th, Math.PI - th, true);
      else c.arc(-89, 0, 6, -th, th, false);
      c.lineTo(s * 89, 4);
      c.fillStyle = P.crease; c.fill();
      c.strokeStyle = P.creaseLine; c.stroke();

      for (i = -1; i <= 1; i += 2) {
        var fx = s * 69, fy = i * 22, a, b;
        c.strokeStyle = P.circle; c.lineWidth = thin;
        disc(c, fx, fy, 15); c.stroke();
        c.fillStyle = P.dot; disc(c, fx, fy, 1); c.fill();
        disc(c, s * 20, fy, 1); c.fill();
        for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2) {
          line(c, fx + a * 2.9, fy + b * 14.7, fx + a * 2.9, fy + b * 17);
          c.beginPath();
          c.moveTo(fx + a * 6, fy + b * 0.95); c.lineTo(fx + a * 2, fy + b * 0.95);
          c.lineTo(fx + a * 2, fy + b * 3.9); c.stroke();
        }
      }
    }
  }

  function net(c, P, px, s) {
    c.save();
    c.translate(s * 89, 0); c.scale(s, 1);
    function frame() {
      c.beginPath();
      c.moveTo(0, -3); c.bezierCurveTo(1.6, -4.1, 3.6, -3.8, 3.6, -2);
      c.lineTo(3.6, 2); c.bezierCurveTo(3.6, 3.8, 1.6, 4.1, 0, 3); c.closePath();
    }
    frame();
    c.fillStyle = P.netFill; c.fill();
    c.save(); c.clip();
    c.strokeStyle = P.mesh; c.lineWidth = Math.max(0.07, 0.7 * px);
    for (var k = -8; k <= 8; k += 0.8) { line(c, 0, k, 4, k + 4); line(c, 0, k, 4, k - 4); }
    c.restore();
    c.strokeStyle = P.pipe; c.lineWidth = Math.max(0.34, 1.4 * px); c.lineJoin = 'round'; frame(); c.stroke();
    c.fillStyle = P.pipe; disc(c, 0, -3, 0.36); c.fill(); disc(c, 0, 3, 0.36); c.fill();
    c.restore();
  }

  function paintLit(c, px) {
    var i, j, g, rnd = seeded(71);
    // glow spilling off the boards onto the concourse, then the dasher cap
    c.lineJoin = 'round';
    rinkPath(c, 0);
    c.strokeStyle = 'rgba(190,215,235,.016)';
    for (i = 1; i <= 14; i++) { c.lineWidth = 3 + i * 0.7; c.stroke(); }
    c.strokeStyle = '#8f9ba6'; c.lineWidth = 3; c.stroke();
    c.strokeStyle = '#fbfdff'; c.lineWidth = 2.5; c.stroke();

    c.save();
    rinkPath(c, 0); c.clip();
    c.fillStyle = '#dde8f0'; c.fillRect(-HX, -HY, 2 * HX, 2 * HY);
    for (i = -4; i <= 4; i++) for (j = -1; j <= 1; j += 2) {
      g = c.createRadialGradient(i * 25, j * 19, 0, i * 25, j * 19, 27);
      g.addColorStop(0, 'rgba(255,255,255,.95)');
      g.addColorStop(0.45, 'rgba(255,255,255,.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(i * 25 - 27, j * 19 - 27, 54, 54);
    }

    markings(c, LIT, px);
    // a skin of ice over the paint
    c.fillStyle = 'rgba(244,250,254,.13)'; c.fillRect(-HX, -HY, 2 * HX, 2 * HY);

    // skate marks: long carves, tight turns, and hockey-stop scuffs
    c.lineCap = 'round';
    for (i = 0; i < 1100; i++) {
      var x = (rnd() * 2 - 1) * HX, y = (rnd() * 2 - 1) * HY;
      var h = rnd() * TAU, len = 3 + rnd() * rnd() * 34, bend = (rnd() - 0.5) * len * 0.7;
      var cs = Math.cos(h), sn = Math.sin(h);
      c.strokeStyle = rnd() < 0.62
        ? 'rgba(92,126,152,' + (0.05 + rnd() * 0.13).toFixed(3) + ')'
        : 'rgba(255,255,255,' + (0.25 + rnd() * 0.4).toFixed(3) + ')';
      c.lineWidth = Math.max(0.05 + rnd() * 0.09, 0.8 * px);
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + cs * len / 2 - sn * bend, y + sn * len / 2 + cs * bend, x + cs * len, y + sn * len);
      c.stroke();
    }
    for (i = 0; i < 70; i++) {
      var side = rnd() < 0.5 ? -1 : 1, near = rnd() < 0.45;
      var sx = near ? side * (80 + rnd() * 8) : (rnd() * 2 - 1) * 92, sy = near ? (rnd() - 0.5) * 16 : (rnd() * 2 - 1) * 38;
      var sh = rnd() * TAU;
      c.strokeStyle = 'rgba(110,142,166,.13)'; c.lineWidth = Math.max(0.09, 0.8 * px);
      for (j = 0; j < 4; j++) {
        c.beginPath(); c.arc(sx + j * 0.35 * Math.cos(sh), sy + j * 0.35 * Math.sin(sh), 2.4, sh - 0.5, sh + 0.5); c.stroke();
      }
    }

    // shade under the boards, then the kickplate
    rinkPath(c, 0);
    c.strokeStyle = 'rgba(40,70,95,.016)';
    for (i = 1; i <= 16; i++) { c.lineWidth = 1 + i * 0.5; c.stroke(); }
    c.strokeStyle = 'rgba(40,60,80,.22)'; c.lineWidth = 1.9; c.stroke();
    c.strokeStyle = '#f2bd1d'; c.lineWidth = 1.25; c.stroke();
    c.restore();

    net(c, LIT, px, -1); net(c, LIT, px, 1);
  }

  function paintDark(c, px) {
    c.save();
    rinkPath(c, 0); c.clip();
    c.fillStyle = '#080c12'; c.fillRect(-HX, -HY, 2 * HX, 2 * HY);
    for (var i = -2; i <= 2; i++) {
      var g = c.createRadialGradient(i * 45, 0, 0, i * 45, 0, 46);
      g.addColorStop(0, 'rgba(70,104,148,.13)'); g.addColorStop(1, 'rgba(70,104,148,0)');
      c.fillStyle = g; c.fillRect(i * 45 - 46, -HY, 92, 2 * HY);
    }
    markings(c, DARK, px);
    c.restore();
    net(c, DARK, px, -1); net(c, DARK, px, 1);
    rinkPath(c, 0.5);
    c.strokeStyle = 'rgba(150,178,212,.10)'; c.lineWidth = 1.6; c.stroke();
    c.strokeStyle = 'rgba(165,192,224,.36)'; c.lineWidth = Math.max(0.25, 1.2 * px); c.stroke();
  }

  /* ---------- sprites, all facing +x, in feet ---------- */

  var KIT = {
    us: { base: '#1450b4', hi: '#3b7fe6', lo: '#0b3681', helmet: '#0f43a0', glove: '#0a2454' },
    them: { base: '#d3182f', hi: '#f0503f', lo: '#8f0c1e', helmet: '#a81024', glove: '#4a0812' }
  };

  function bodyPath(c, team, rx, ry) {
    c.beginPath();
    if (team === 'us') c.ellipse(0, 0, rx, ry, 0, 0, TAU);
    else {
      // squared shoulders tapering to the front
      c.moveTo(rx, -ry * 0.42); c.lineTo(rx * 0.35, -ry); c.lineTo(-rx * 0.75, -ry * 0.94);
      c.lineTo(-rx, -ry * 0.45); c.lineTo(-rx, ry * 0.45); c.lineTo(-rx * 0.75, ry * 0.94);
      c.lineTo(rx * 0.35, ry); c.lineTo(rx, ry * 0.42); c.closePath();
    }
  }

  function skater(c, team, goalie) {
    var K = KIT[team], rx = goalie ? 2.75 : 2.85, ry = goalie ? 4.15 : 3.65, s;
    c.lineCap = 'round'; c.lineJoin = 'round';

    // skates trailing behind
    c.strokeStyle = '#141a22'; c.lineWidth = 0.85;
    if (!goalie) { line(c, -3.5, -1.5, -1.5, -1.3); line(c, -3.1, 1.5, -1.2, 1.3); }

    // stick: white underlay keeps it visible on dark ice
    function stick() {
      c.beginPath();
      if (goalie) { c.moveTo(1.2, 4.0); c.lineTo(5.0, 1.6); c.lineTo(5.4, -0.9); }
      else { c.moveTo(0.2, 3.1); c.lineTo(6.3, 0.75); c.quadraticCurveTo(7.0, 0.3, 7.1, -0.9); }
      c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = goalie ? 1.35 : 0.95; stick();
    c.strokeStyle = '#2a2018'; c.lineWidth = goalie ? 0.85 : 0.5; stick();

    if (goalie) {
      for (s = -1; s <= 1; s += 2) {
        rr(c, 1.95, s * 2.05 - 1.75, 2.35, 3.5, 0.75);
        c.fillStyle = '#f7fafc'; c.fill();
        c.strokeStyle = K.base; c.lineWidth = 0.42; c.stroke();
        c.lineWidth = 0.28; line(c, 3.55, s * 2.05 - 1.1, 3.55, s * 2.05 + 1.1);
      }
    }

    // arms, then gloves
    if (!goalie) {
      c.strokeStyle = K.lo; c.lineWidth = 1.75;
      c.beginPath(); c.moveTo(0.2, -2.7); c.quadraticCurveTo(2.7, -2.7, 3.35, 1.2 - 1.0); c.stroke();
      c.beginPath(); c.moveTo(0.2, 2.8); c.lineTo(1.6, 2.7); c.stroke();
    }

    bodyPath(c, team, rx + 0.32, ry + 0.32); c.fillStyle = '#fff'; c.fill();
    var g = c.createRadialGradient(0.5, -1, 0.3, 0, 0, ry * 1.05);
    g.addColorStop(0, K.hi); g.addColorStop(0.55, K.base); g.addColorStop(1, K.lo);
    bodyPath(c, team, rx, ry); c.fillStyle = g; c.fill();

    c.fillStyle = K.glove; c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 0.22;
    if (goalie) {
      rr(c, 0.6, 3.1, 1.7, 1.9, 0.4); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(1.4, -4.1, 1.35, 1.1, 0.5, 0, TAU); c.fill(); c.stroke();
    } else {
      disc(c, 3.5, 1.65, 0.92); c.fill(); c.stroke();
      disc(c, 1.8, 2.5, 0.88); c.fill(); c.stroke();
    }

  }

  // The whiteboard O or X on their backs. Stamped unrotated so an X never turns into a plus.
  function crest(c, team) {
    var K = KIT[team];
    if (team === 'us') {
      c.strokeStyle = '#fff'; c.lineWidth = 0.68; disc(c, 0, 0, 2.05); c.stroke();
      c.fillStyle = K.helmet; disc(c, 0, 0, 1.3); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)';
      c.beginPath(); c.ellipse(0.35, -0.35, 0.5, 0.32, -0.5, 0, TAU); c.fill();
    } else {
      c.fillStyle = K.helmet; disc(c, 0, 0, 1.5); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 0.85; c.lineCap = 'butt';
      line(c, -1.8, -1.8, 1.8, 1.8); line(c, -1.8, 1.8, 1.8, -1.8);
    }
  }

  function puckSprite(c) {
    var g = c.createRadialGradient(0, 0, 0.7, 0, 0, 3);
    g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(0.5, 'rgba(255,248,214,.8)'); g.addColorStop(1, 'rgba(255,244,190,0)');
    c.fillStyle = g; disc(c, 0, 0, 3); c.fill();
    c.fillStyle = '#fffdf2'; disc(c, 0, 0, 1.5); c.fill();
    c.strokeStyle = 'rgba(20,28,38,.55)'; c.lineWidth = 0.16; disc(c, 0, 0, 1.55); c.stroke();
    c.fillStyle = '#07090c'; disc(c, 0, 0, 1.02); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 0.14;
    c.beginPath(); c.arc(0, 0, 0.72, Math.PI * 1.05, Math.PI * 1.6); c.stroke();
  }

  // Marker strokes with a glow. k = device px per foot (shadowBlur ignores the transform).
  function markSprite(c, team, onDark, k) {
    var col = team === 'us' ? (onDark ? '#8cbcff' : '#1450b4') : (onDark ? '#ff9189' : '#d3182f');
    function shape() {
      c.beginPath();
      if (team === 'us') { c.moveTo(0.5, -2.95); c.bezierCurveTo(-4, -3.3, -4.1, 3.1, -0.1, 3); c.bezierCurveTo(4.1, 3, 3.9, -3.3, -0.4, -3.05); }
      else { c.moveTo(-2.75, -2.85); c.quadraticCurveTo(0.2, -0.2, 2.8, 2.8); c.moveTo(2.8, -2.75); c.quadraticCurveTo(0.1, 0.2, -2.7, 2.85); }
      c.stroke();
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (!onDark) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.7; shape(); }
    c.strokeStyle = col; c.lineWidth = 0.95;
    if (onDark) {
      c.shadowColor = team === 'us' ? '#3f86ff' : '#ff3d3d';
      c.shadowBlur = 1.9 * k; shape();
      c.shadowBlur = 0.8 * k;
    }
    shape();
    if (onDark) { c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 0.28; shape(); }
  }

  function shadowSprite(c) {
    var g = c.createRadialGradient(0, 0, 1.4, 0, 0, 5);
    g.addColorStop(0, 'rgba(14,30,48,.5)'); g.addColorStop(0.5, 'rgba(14,30,48,.24)'); g.addColorStop(1, 'rgba(14,30,48,0)');
    c.fillStyle = g; disc(c, 0, 0, 5); c.fill();
  }

  /* ---------- view ---------- */

  function create(canvas) {
    var ctx = canvas.getContext('2d');
    var lit = document.createElement('canvas'), dark = document.createElement('canvas'), mix = document.createElement('canvas');
    var win = [-10, 100], W = 1, H = 1, dpr = 1, S = 1, midX = 45, dirty = true, sprites = {};
    var view = { portrait: false, scale: 1 };

    function layout() {
      view.portrait = view.upright != null ? view.upright : H > W;
      var L = win[1] - win[0] + 2 * MARGIN, B = 2 * (HY + MARGIN);
      S = view.portrait ? Math.min(W / B, H / L) : Math.min(W / L, H / B);
      view.scale = S;
      midX = (win[0] + win[1]) / 2;
      dirty = true;
    }

    view.setWindow = function (w) {
      if (!w || (w[0] === win[0] && w[1] === win[1])) return;
      win = [w[0], w[1]]; layout();
    };
    view.resize = function () {
      var w = canvas.clientWidth, h = canvas.clientHeight, d = clamp(window.devicePixelRatio || 1, 1, 2.5);
      if (!w || !h) return;
      if (w === W && h === H && d === dpr && (view.upright == null || view.upright === view.portrait)) return;
      W = w; H = h; dpr = d; sprites = {};
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      layout();
    };
    view.toPx = function (x, y) {
      return view.portrait ? { x: W / 2 + y * S, y: H / 2 - (x - midX) * S }
                           : { x: W / 2 + (x - midX) * S, y: H / 2 + y * S };
    };
    view.toFeet = function (cx, cy) {
      var r = canvas.getBoundingClientRect(), px = cx - r.left - W / 2, py = cy - r.top - H / 2;
      if (view.turned) { px = cy - r.top - W / 2; py = r.right - cx - H / 2; } // the page is rotated a quarter turn clockwise
      return view.portrait ? { x: midX - py / S, y: px / S } : { x: midX + px / S, y: py / S };
    };

    function feet(c) { // draw in rink feet
      var k = S * dpr, ox = canvas.width / 2, oy = canvas.height / 2;
      if (view.portrait) c.setTransform(0, -k, k, 0, ox, oy + midX * k);
      else c.setTransform(k, 0, 0, k, ox - midX * k, oy);
    }
    function css(c) { c.setTransform(dpr, 0, 0, dpr, 0, 0); }

    function build() {
      [[lit, paintLit, '#0a0c10'], [dark, paintDark, '#05070a']].forEach(function (b) {
        b[0].width = canvas.width; b[0].height = canvas.height;
        var c = b[0].getContext('2d');
        c.fillStyle = b[2]; c.fillRect(0, 0, canvas.width, canvas.height);
        feet(c); b[1](c, 1 / S);
      });
      dirty = false;
    }

    // Overhead banks go one after another, from our end to the attacking end.
    function ice(L) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      if (L >= 0.995) { ctx.drawImage(lit, 0, 0); return; }
      ctx.drawImage(dark, 0, 0);
      if (L <= 0.005) return;
      if (mix.width !== canvas.width || mix.height !== canvas.height) { mix.width = canvas.width; mix.height = canvas.height; }
      var m = mix.getContext('2d'), a = view.toPx(win[0], 0), b = view.toPx(win[1], 0), n = 5, spread = 0.7, i;
      var g = m.createLinearGradient(a.x * dpr, a.y * dpr, b.x * dpr, b.y * dpr);
      for (i = 0; i <= n; i++) {
        var v = smooth(L * (1 + spread) - spread * (1 - i / n));
        g.addColorStop(i / n, 'rgba(0,0,0,' + v.toFixed(3) + ')');
      }
      m.globalCompositeOperation = 'copy'; m.fillStyle = g; m.fillRect(0, 0, mix.width, mix.height);
      m.globalCompositeOperation = 'source-in'; m.drawImage(lit, 0, 0);
      ctx.drawImage(mix, 0, 0);
    }

    function sprite(key, half, paint) {
      var s = sprites[key];
      if (!s) {
        var k = S * dpr, big = document.createElement('canvas');
        big.width = big.height = Math.ceil(2 * half * k);
        var c = big.getContext('2d');
        c.setTransform(k, 0, 0, k, big.width / 2, big.height / 2);
        paint(c, k);
        s = sprites[key] = { img: big, half: half };
      }
      return s;
    }
    // stamp a sprite at rink x,y in CSS px space, turned by screen angle rot
    function stamp(s, p, rot, zoom) {
      var h = s.half * S * (zoom || 1);
      ctx.save(); ctx.translate(p.x, p.y);
      if (rot) ctx.rotate(rot);
      ctx.drawImage(s.img, -h, -h, 2 * h, 2 * h);
      ctx.restore();
    }

    function drawPlayer(p, team, goalie) {
      var q = view.toPx(p.x, p.y), rot = (p.a || 0) - (view.portrait ? Math.PI / 2 : 0);
      stamp(sprite('shadow', 5, shadowSprite), { x: q.x + S * 0.5, y: q.y + S * 0.9 }, 0, goalie ? 1.12 : 1);
      stamp(sprite(team + (goalie ? 'G' : ''), 8, function (c) { skater(c, team, goalie); }), q, rot);
      stamp(sprite(team + 'crest', 3, function (c) { crest(c, team); }), q, 0);
    }

    function hits(a, b) {
      var w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      return w > 0 && h > 0 ? w * h : 0;
    }
    function cost(r, boxes) { for (var i = 0, t = 0; i < boxes.length; i++) t += hits(r, boxes[i]) * (boxes[i].k || 1); return t; }
    function box(p, r, k) { var q = view.toPx(p.x, p.y); return { x: q.x - r, y: q.y - r, w: 2 * r, h: 2 * r, k: k }; }
    function inside(r) { r.x = clamp(r.x, 3, Math.max(3, W - r.w - 3)); r.y = clamp(r.y, 3, Math.max(3, H - r.h - 3)); return r; }

    view.draw = function (sc) {
      if (W <= 1) view.resize();
      if (dirty) { sprites = {}; build(); }
      sc = sc || {};
      var L = clamp(sc.light == null ? 1 : sc.light, 0, 1), bright = L > 0.5, pulse = sc.pulse || 0;
      var us = sc.us || [], them = sc.them || [], goalies = sc.goalies || [], links = sc.links || [], guesses = sc.guesses || [];
      var alpha = sc.alpha == null ? 1 : clamp(sc.alpha, 0, 1), boxes = [], i, j;

      ice(L);
      css(ctx);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';

      // trails: thin and faint at the tail, full at the skate
      (sc.trails || []).forEach(function (t) {
        var n = t.pts.length;
        ctx.strokeStyle = t.team === 'us' ? (bright ? '#1450b4' : '#6ea6ff') : (bright ? '#d3182f' : '#ff7d74');
        for (var k = 1; k < n; k++) {
          var a = view.toPx(t.pts[k - 1].x, t.pts[k - 1].y), b = view.toPx(t.pts[k].x, t.pts[k].y), f = k / (n - 1 || 1);
          ctx.globalAlpha = 0.5 * f * f; ctx.lineWidth = S * (0.3 + 0.9 * f); ctx.lineCap = 'butt';
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      });
      ctx.globalAlpha = 1; ctx.lineCap = 'round';

      (sc.rings || []).forEach(function (r) {
        var q = view.toPx(r.x, r.y), f = r.kind === 'focus', beat = 0.5 + 0.5 * Math.sin(pulse * 4);
        var col = r.kind === 'good' ? GOOD : r.kind === 'bad' ? BAD : (bright ? '#e08a00' : '#ffd56b');
        var R = r.r * S + (f ? beat * 3 : 0);
        ctx.fillStyle = ctx.strokeStyle = col;
        ctx.globalAlpha = 0.14; disc(ctx, q.x, q.y, R); ctx.fill();
        ctx.globalAlpha = f ? 0.65 + 0.35 * beat : 0.95; ctx.lineWidth = Math.max(2, S * 0.45); ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // miss lines run under the players so the ends tuck in
      links.forEach(function (l) {
        if (!l.guess || !l.truth) return;
        var a = view.toPx(l.guess.x, l.guess.y), b = view.toPx(l.truth.x, l.truth.y);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = bright ? 'rgba(16,24,34,.75)' : 'rgba(0,0,0,.6)'; ctx.lineWidth = Math.max(5, S * 0.95); ctx.stroke();
        ctx.strokeStyle = l.ok ? GOOD : BAD; ctx.lineWidth = Math.max(2.5, S * 0.5); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle; disc(ctx, b.x, b.y, Math.max(3.5, S * 0.8)); ctx.fill();
      });

      ctx.globalAlpha = alpha;
      if (alpha > 0.004) {
        goalies.forEach(function (g) { drawPlayer(g, g.team, true); });
        them.forEach(function (p) { drawPlayer(p, 'them'); });
        us.forEach(function (p) { drawPlayer(p, 'us'); });
      }
      ctx.globalAlpha = 1;

      if (sc.lane) {
        var A = view.toPx(sc.lane.from.x, sc.lane.from.y), B = view.toPx(sc.lane.to.x, sc.lane.to.y);
        var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        var col = sc.lane.ok === false ? BAD : sc.lane.ok ? GOOD : (bright ? '#24425f' : '#cfe2f7');
        var gap = Math.min(S * 4.2, d * 0.3), tip = { x: B.x - ux * gap, y: B.y - uy * gap }, hd = Math.max(9, S * 2.2);
        var tail = { x: A.x + ux * gap, y: A.y + uy * gap };
        ctx.fillStyle = ctx.strokeStyle = col;
        ctx.globalAlpha = 0.16; ctx.lineWidth = S * 5; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = Math.max(2.5, S * 0.6);
        ctx.setLineDash([S * 2.2, S * 1.4]); ctx.lineDashOffset = -pulse * S * 9;
        ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(tip.x - ux * hd, tip.y - uy * hd); ctx.stroke();
        ctx.setLineDash([]); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - ux * hd - uy * hd * 0.6, tip.y - uy * hd + ux * hd * 0.6);
        ctx.lineTo(tip.x - ux * hd + uy * hd * 0.6, tip.y - uy * hd - ux * hd * 0.6);
        ctx.closePath(); ctx.fill();
      }

      guesses.forEach(function (g) {
        var q = view.toPx(g.x, g.y);
        if (g.held) {
          var c1 = g.team === 'us' ? (bright ? '#1450b4' : '#8cbcff') : (bright ? '#d3182f' : '#ff9189'), r = S * 6.6;
          ctx.strokeStyle = c1; ctx.lineWidth = 1; ctx.globalAlpha = 0.35;
          line(ctx, 0, q.y, W, q.y); line(ctx, q.x, 0, q.x, H);
          ctx.globalAlpha = 0.95; ctx.lineWidth = 2;
          for (i = 0; i < 4; i++) {
            var ex = [1, 0, -1, 0][i], ey = [0, 1, 0, -1][i];
            line(ctx, q.x + ex * r, q.y + ey * r, q.x + ex * r * 1.5, q.y + ey * r * 1.5);
          }
          ctx.globalAlpha = 0.6; ctx.lineWidth = 1.5; disc(ctx, q.x, q.y, r); ctx.stroke();
          ctx.fillStyle = c1; ctx.globalAlpha = 1; disc(ctx, q.x, q.y, 2); ctx.fill();
        }
        stamp(sprite('m' + g.team + bright, 7, function (c, k) { markSprite(c, g.team, !bright, k); }), q, 0, g.held ? 1.35 : 1);
      });
      ctx.globalAlpha = 1;

      if (sc.puck) {
        ctx.globalAlpha = sc.us || sc.them ? alpha : 1;
        var pq = view.toPx(sc.puck.x, sc.puck.y);
        stamp(sprite('puck', 3.2, puckSprite), pq, 0, Math.max(1, 3.6 / S) * (1 + 0.05 * Math.sin(pulse * 5)));
        ctx.globalAlpha = 1;
      }

      // ---- text, always upright, in CSS px ----
      var everyone = us.concat(them, goalies);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (sc.names || links.length) {
        if (alpha > 0.1) everyone.forEach(function (p) { boxes.push(box(p, S * 3.3, 1)); });
        guesses.forEach(function (g) { boxes.push(box(g, S * 3, 1)); });
        if (sc.puck) boxes.push(box(sc.puck, S * 1.5, 2));
      }
      if (sc.names) {
        var fs = clamp(S * 1.7, 13, 18);
        ctx.font = '700 ' + fs + 'px ' + FONT;
        [[us, 'us'], [them, 'them']].forEach(function (t) {
          t[0].forEach(function (p) {
            var s = p.label || String(p.id || '').replace(/^x/, '');
            if (!s) return;
            var q = view.toPx(p.x, p.y), w = ctx.measureText(s).width + 4, o = S * 3.9 + fs / 2, best = null, bc = 1e9;
            [[0, o], [0, -o], [S * 4.4 + w / 2, 0], [-S * 4.4 - w / 2, 0]].forEach(function (k, n) {
              var r = { x: q.x + k[0] - w / 2, y: q.y + k[1] - fs / 2, w: w, h: fs, k: 3 };
              var over = r.x < 2 || r.y < 2 || r.x + w > W - 2 || r.y + fs > H - 2;
              var v = cost(r, boxes) + n * 4 + (over ? 5000 : 0);
              if (v < bc) { bc = v; best = r; }
            });
            inside(best); boxes.push(best);
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 4; ctx.strokeStyle = bright ? 'rgba(255,255,255,.92)' : 'rgba(5,8,12,.9)';
            ctx.fillStyle = t[1] === 'us' ? (bright ? '#0d3f94' : '#a9ccff') : (bright ? '#b01026' : '#ffaaa3');
            ctx.strokeText(s, best.x + w / 2, best.y + fs / 2 + 1); ctx.fillText(s, best.x + w / 2, best.y + fs / 2 + 1);
          });
        });
        ctx.globalAlpha = 1;
      }

      if (links.length) {
        var cf = clamp(S * 1.75, 14, 18), ch = cf + 5;
        ctx.font = '700 ' + cf + 'px ' + FONT;
        links.forEach(function (l) {
          if (!l.guess || !l.truth || l.ft == null) return;
          var s = Math.round(l.ft) + ' ft', w = ctx.measureText(s).width + 12;
          var a = view.toPx(l.guess.x, l.guess.y), b = view.toPx(l.truth.x, l.truth.y);
          var dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, best = null, bc = 1e9;
          if (d < 2) { nx = 0; ny = -1; }
          var side = Math.abs(nx) * w / 2 + Math.abs(ny) * ch / 2, offs = [0, side + 3, -side - 3, side + S * 3.6, -side - S * 3.6], ts = [0.5, 0.32, 0.68, 0, 1];
          for (i = 0; i < offs.length; i++) for (j = 0; j < ts.length; j++) {
            var r = inside({ x: a.x + dx * ts[j] + nx * offs[i] - w / 2, y: a.y + dy * ts[j] + ny * offs[i] - ch / 2, w: w, h: ch, k: 6 });
            var v = cost(r, boxes) + Math.abs(offs[i]) * 1.5 + j * 3;
            if (v < bc) { bc = v; best = r; }
          }
          boxes.push(best);
          rr(ctx, best.x, best.y, w, ch, ch / 2);
          ctx.fillStyle = l.ok ? GOOD : BAD; ctx.fill();
          ctx.strokeStyle = 'rgba(8,12,18,.85)'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.fillStyle = l.ok ? '#04170e' : '#220503';
          ctx.fillText(s, best.x + w / 2, best.y + ch / 2 + 1);
        });
      }
    };

    view.resize();
    return view;
  }

  window.Rink = { create: create };
})();
