/*
  Phonebook: binds the stacked .pb-page cards (layouts/shortcodes/phonebook.html)
  into a book that opens, turns and closes.

  - The front cover is a leaf too: leaf 0 (cloth outside, endpaper inside).
    It turns on the same hinge as the pages, so opening the book is just
    turning the cover. The back board never turns: it lies under the
    right-hand pile (.pb-board) and only shows round the edges.
  - Spread (wide screens): two pages side by side. Page leaf i carries page 2i
    on its front (a right-hand page) and 2i+1 on its back (a left-hand page).
    Opening shows the inside cover and A. While closed, the book slides over
    so the cover sits centred.
  - Single (phones): one page at a time; every page gets its own leaf, and a
    turned leaf swings off to the left (clipped by .pb-block).
  - State is one number, f: how many leaves (the cover included) have been
    turned. f = 0 is shut showing the front; maxF() shows the last entry.
  - Shutting flips the whole left-hand stack back over at once, the way you'd
    close a real book: turning back past A, turning on past the last entry,
    clicking the inside cover or Escape all leave you at the front.
  - Open and turn by clicking the cover or a page, the lifted corners,
    swiping, or the arrow keys. #a … #g in the URL opens at that letter.
*/
(function () {
  var root = document.querySelector('[data-phonebook]');
  if (!root) return;

  var pages = [].slice.call(root.querySelectorAll('.pb-page'));
  if (!pages.length) return;
  var N = pages.length;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  /* ---- Scaffolding ---- */
  var stage = el('div', 'pb-stage');
  var book = el('div', 'pb-book is-closed');
  var block = el('div', 'pb-block');
  var stackL = el('div', 'pb-stack pb-stack--l');
  var stackR = el('div', 'pb-stack pb-stack--r');
  var prevBtn = el('button', 'pb-corner pb-corner--prev');
  var nextBtn = el('button', 'pb-corner pb-corner--next');

  block.tabIndex = 0;
  block.setAttribute('aria-roledescription', 'book');
  block.setAttribute('aria-label', 'phonebook');
  [stackL, stackR].forEach(function (n) { n.setAttribute('aria-hidden', 'true'); });
  prevBtn.type = nextBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'previous page');

  block.appendChild(stackL);
  block.appendChild(stackR);
  book.appendChild(block);
  stage.appendChild(book);
  root.appendChild(stage);
  root.classList.add('is-book');

  /* The front cover: cloth outside with a label someone wrote on in biro,
     and the endpaper inside. */
  function coverLeaf() {
    var leaf = el('div', 'pb-leaf pb-leaf--cover');
    var out = el('div', 'pb-face pb-front pb-cover-out');
    var inside = el('div', 'pb-face pb-back pb-cover-in');
    var label = el('div', 'pb-label');
    var word = el('span', 'pb-label-text');
    word.textContent = 'People';
    label.appendChild(word);
    out.appendChild(label);
    inside.appendChild(el('div', 'pb-endpaper'));
    leaf.appendChild(out);
    leaf.appendChild(inside);
    return { el: leaf, front: out, back: inside };
  }

  /* The back board: endpaper on the inside, under the right-hand pile. It
     never turns, so it isn't one of the leaves. */
  var board = el('div', 'pb-leaf pb-leaf--cover pb-leaf--back pb-board');
  var boardIn = el('div', 'pb-face pb-front pb-backcover-in');
  boardIn.appendChild(el('div', 'pb-endpaper pb-endpaper--back'));
  board.appendChild(boardIn);
  board.setAttribute('aria-hidden', 'true');
  board.style.zIndex = 1;
  block.appendChild(board);

  /* ---- Leaves ---- */
  var mode = null;   // 'spread' | 'single'
  var leaves = [];   // [{ el, front, back }]; leaves[0] is the cover
  var f = 0;

  function blankPage() {
    var p = el('section', 'pb-page pb-blank');
    p.setAttribute('aria-hidden', 'true');
    return p;
  }

  function build(newMode) {
    // remember which entry was showing, so a resize keeps your place
    var current = mode && f > 0 ? currentPage() : null;
    leaves.forEach(function (l) { l.el.remove(); });
    leaves = [];
    mode = newMode;
    book.classList.toggle('is-spread', mode === 'spread');

    var cover = coverLeaf();
    leaves.push(cover);
    var n = mode === 'spread' ? Math.ceil(N / 2) : N;
    for (var i = 0; i < n; i++) {
      var leaf = el('div', 'pb-leaf');
      var front = el('div', 'pb-face pb-front');
      var back = el('div', 'pb-face pb-back');
      var fp = mode === 'spread' ? pages[2 * i] : pages[i];
      var bp = mode === 'spread' ? pages[2 * i + 1] : null;
      front.appendChild(fp);
      back.appendChild(bp || blankPage());
      leaf.appendChild(front);
      leaf.appendChild(back);
      leaves.push({ el: leaf, front: front, back: back });
    }
    // DOM order bottom to top, matching how they lie when shut at the front
    leaves.slice(1).forEach(function (l) { block.appendChild(l.el); });
    block.appendChild(cover.el);
    // pile heights, matching zFor(): see .pb-leaf in the CSS
    var n2 = leaves.length;
    leaves.forEach(function (l, i) {
      l.el.style.setProperty('--zr', ((n2 - i) * 0.4) + 'px');
      l.el.style.setProperty('--zl', (-i * 0.4) + 'px');
    });

    f = current == null ? 0 : fFor(current);
    render(false);
  }

  // how many leaves to turn to show page p
  function fFor(p) {
    if (mode === 'spread') return 1 + (p % 2 === 0 ? p / 2 : (p + 1) / 2);
    return p + 1;
  }

  function maxF() { return fFor(N - 1); }

  function currentPage() {
    return mode === 'spread' ? Math.min(2 * (f - 1), N - 1) : f - 1;
  }

  // Stacking: the boards lie at the bottom of their pile (the turned cover,
  // and .pb-board, at z 1), then the page-edge stacks (z 5), then the pages.
  function zFor(i, n) {
    if (i < f) return i === 0 ? 1 : i + 10;
    return 2 * n - i + 10;
  }

  // A page turned back on a phone starts upright and runs the half in view
  // (see upStart in render(), and dragging below): this long, on this easing.
  // .pb-leaf.is-up's sweep in the CSS is sampled on the same easing.
  var UP_MS = 450;
  var UP_EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)';

  // leaf l standing upright at the spine, halfway between its piles
  function uprightTransform(l) {
    var zr = parseFloat(l.el.style.getPropertyValue('--zr')) || 0;
    var zl = parseFloat(l.el.style.getPropertyValue('--zl')) || 0;
    return 'rotateY(-90deg) translateZ(' + (zr + zl) / 2 + 'px)';
  }

  function render(animate, stagger) {
    if (anim) anim.finish(); // a turn still going: land it first
    var n = leaves.length;
    var turning = [];
    leaves.forEach(function (l, i) {
      if (l.el.classList.contains('is-flipped') !== (i < f)) turning.push(i);
    });
    // turn in reading order: forwards low→high, backwards high→low
    if (turning.length && leaves[turning[0]].el.classList.contains('is-flipped')) {
      turning.reverse();
    }
    var instant = !animate || reduceMotion.matches;
    var step = stagger == null ? 90 : stagger;
    var m = turning.length;
    var dur = 750; // the turn, as in the CSS (.pb-leaf)
    // A page let go mid-drag: the script carries it on frame by frame from
    // where the finger left it, see turn(). Everything else, a stack shutting
    // as one included, is a CSS transition, which Safari runs off the main
    // thread (turned by script, shutting was janky on iPhones).
    var scripted = !instant && m > 0 && turnFrom != null;
    var fwdTurn = m > 0 && turning[0] < f; // forwards: going over to the left
    // A phone turning one page back: the turned pile is off to the left,
    // clipped to a sliver, so the first half of the turn (lifting to upright
    // at the spine) can't be seen; run as a whole turn it's a dead wait
    // before the page appears. Start it upright and run only the half in
    // view, quicker. The page under it in the pile keeps the sliver filled.
    var upStart = mode === 'single' && m === 1 && !fwdTurn;

    leaves.forEach(function (l, i) {
      clearTimeout(l.zTimer);
      l.el.classList.remove('pb-ghost', 'pb-only-front', 'pb-only-back');
      var flipped = i < f;
      var k = turning.indexOf(i);
      if (k === -1 || instant) {
        l.el.style.transitionDelay = '';
        l.el.classList.toggle('is-flipped', flipped);
        l.el.classList.remove('is-turning', 'is-up');
        l.el.style.zIndex = zFor(i, n);
        return;
      }
      if (scripted) {
        l.el.style.transition = 'none';
        l.el.style.transitionDelay = '';
        l.el.classList.toggle('is-flipped', flipped);
        return;
      }
      // A stack turning together: until a leaf passes upright, the one leading
      // (the top of the pile it leaves) stays on top; past upright the order
      // reverses, as they land on the other pile. (Paint order is z-index,
      // not depth, see .pb-leaf. With this easing a leaf is upright 38% of
      // the way through. Shutting is the exception, see below.)
      l.el.style.zIndex = 1000 + m - k;
      // Shutting, the whole stack turns as one, and there's no swap: the
      // leader (the top of the pile it leaves) stays on top throughout.
      // Until upright that's right as it is: its face over the board, which
      // is bigger and frames it. Past upright only the board may show, so
      // the leader's incoming face is hidden, and the leaves between are
      // hidden all along. Nothing waits on a timer, which on iPhones can lag
      // the transition: a late swap flashed a middle page past.
      var shutting = m > 1 && step === 0;
      if (shutting && k > 0 && k < m - 1) l.el.classList.add('pb-ghost');
      if (shutting && k === 0) l.el.classList.add(fwdTurn ? 'pb-only-front' : 'pb-only-back');
      if (m > 1 && !shutting) {
        l.zTimer = setTimeout(function () { l.el.style.zIndex = 1000 + k; }, k * step + dur * 0.38);
      }
      l.el.style.transition = ''; // drop what an interrupted upright start left
      l.el.classList.toggle('is-up', upStart);
      if (upStart) {
        l.el.style.transition = 'none';
        l.el.style.transform = uprightTransform(l);
      }
      l.el.style.transitionDelay = (k * step) + 'ms';
      l.el.style.setProperty('--turn-delay', (k * step) + 'ms'); // the shade sweep, see .pb-face::before
      l.el.classList.add('is-turning');
      // force the starting state to apply before the class flips
      void l.el.offsetWidth;
      if (upStart) {
        // the second half of a turn: it's moving fastest at upright, so ease out
        l.el.style.transition = 'transform ' + UP_MS + 'ms ' + UP_EASE;
        l.el.style.transform = '';
      }
      l.el.classList.toggle('is-flipped', flipped);
      var done = function (e) {
        if (e && (e.target !== l.el || e.propertyName !== 'transform')) return;
        l.el.removeEventListener('transitionend', done);
        l.el.classList.remove('is-turning', 'is-up', 'pb-ghost', 'pb-only-front', 'pb-only-back');
        l.el.style.transition = '';
        l.el.style.transitionDelay = '';
        l.el.style.transitionDuration = '';
        l.el.style.removeProperty('--turn-delay');
        l.el.style.zIndex = zFor(i, leaves.length);
      };
      l.el.addEventListener('transitionend', done);
    });

    var closed = f === 0;
    book.classList.toggle('is-closed', closed);
    var landed = instant ? 0 : upStart ? UP_MS : Math.max(0, m - 1) * step + dur;
    if (scripted) {
      var from = turnFrom ? turnFrom.a : fwdTurn ? 0 : 180;
      var ms = turnFrom ? turnFrom.ms : dur;
      turnFrom = null;
      turn(turning.map(function (i) { return leaves[i]; }), from, fwdTurn ? 180 : 0, ms, fwdTurn);
      landed = ms;
    }
    if (instant) {
      book.classList.add('no-slide');
      void book.offsetWidth;
      book.classList.remove('no-slide');
    }

    // only the faces in view are interactive / announced
    leaves.forEach(function (l, i) {
      var left = mode === 'spread' && i === f - 1;
      var right = i === f;
      l.front.classList.toggle('is-right', right);
      l.back.classList.toggle('is-left', left);
      setInert(l.front, !right);
      setInert(l.back, !left);
    });

    // corners live on the faces in view; none while the book is shut
    var rightFace = leaves[f] && leaves[f].front;
    var leftFace = mode === 'spread' && f > 0 ? leaves[f - 1].back : rightFace;
    if (rightFace) rightFace.appendChild(nextBtn);
    if (leftFace && leftFace !== rightFace) leftFace.appendChild(prevBtn);
    else if (rightFace) rightFace.appendChild(prevBtn);
    nextBtn.hidden = closed;
    prevBtn.hidden = closed;
    nextBtn.setAttribute('aria-label', f >= maxF() ? 'close the phonebook' : 'next page');

    // page-edge stacks: page leaves under the top one on each side
    block.style.setProperty('--l', Math.max(0, f - 1));
    block.style.setProperty('--r', Math.max(0, n - f - 1));
    // A stack that was empty only shows up once the leaves turning onto it
    // have landed: it's bare page-coloured paper, and shown at once it would
    // sit there alone before anything arrives.
    showStack(stackL, f >= 2, landed);
    showStack(stackR, true, landed);
  }

  function showStack(s, on, delay) {
    clearTimeout(s.pbTimer);
    if (!on) { s.style.display = 'none'; return; }
    if (s.style.display !== 'none' || !delay) { s.style.display = ''; return; }
    s.pbTimer = setTimeout(function () { s.style.display = ''; }, delay);
  }

  function setInert(node, on) {
    // every face is set on every turn; only touch the ones that change
    if (node.hasAttribute('inert') === on) return;
    if (on) { node.setAttribute('inert', ''); node.setAttribute('aria-hidden', 'true'); }
    else { node.removeAttribute('inert'); node.removeAttribute('aria-hidden'); }
  }

  /* ---- Turning by script ----
     A page dragged, while it follows the finger and once let go, is turned
     frame by frame from one clock, which sets, in the same frame:
     - each leaf's angle (the same easing as the CSS turn);
     - and the paint order, swapped exactly as the stack passes edge-on, so
       no inside face (the last page's blank back, the endpaper) ever shows
       on top. Paint order between leaves is z-index, not depth: see .pb-leaf.
     The leaves' classes are already at their final state; at the end the
     inline styles are dropped and they rest where they are. */
  var anim = null;
  var turnFrom = null; // { a, ms }: where a let-go drag carries on from

  // the turn's easing, cubic-bezier(0.45, 0.05, 0.25, 1), as in the CSS
  function ease(t) {
    function bz(p1, p2, u) { return 3 * p1 * u * (1 - u) * (1 - u) + 3 * p2 * u * u * (1 - u) + u * u * u; }
    var lo = 0, hi = 1, u = t;
    for (var i = 0; i < 24; i++) {
      u = (lo + hi) / 2;
      if (bz(0.45, 0.25, u) < t) lo = u; else hi = u;
    }
    return bz(0.05, 1, u);
  }

  // stand the leaves ls (the leader first) at angle a: 0 flat on the right,
  // 180 flat on the left
  function pose(ls, a, fwd) {
    var c = Math.cos(a * Math.PI / 180);
    var m = ls.length;
    var past = fwd ? c < 0 : c > 0;
    ls.forEach(function (l, k) {
      var zr = parseFloat(l.el.style.getPropertyValue('--zr')) || 0;
      var zl = parseFloat(l.el.style.getPropertyValue('--zl')) || 0;
      l.el.style.transform = 'rotateY(' + (-a) + 'deg) translateZ(' + (zr + (zl - zr) * a / 180) + 'px)';
      l.el.style.setProperty('--shade', Math.max(0, Math.sin(a * Math.PI / 180)).toFixed(3));
      l.el.style.zIndex = past ? 1000 + k : 1000 + m - k;
    });
  }

  function grab(ls) {
    ls.forEach(function (l) {
      clearTimeout(l.zTimer);
      l.el.classList.add('is-turning', 'is-posed');
      l.el.style.transition = 'none';
      l.el.style.transitionDelay = '';
    });
  }

  function release(ls) {
    ls.forEach(function (l) {
      l.el.style.transform = '';
      l.el.style.removeProperty('--shade');
      l.el.classList.remove('is-turning', 'is-posed');
      l.el.style.zIndex = zFor(leaves.indexOf(l), leaves.length);
    });
    void book.offsetWidth; // rest at the class state before transitions return
    ls.forEach(function (l) { l.el.style.transition = ''; });
  }

  function turn(ls, from, to, ms, fwd, done) {
    if (anim) anim.finish();
    grab(ls);
    var t0 = performance.now();
    var a = {
      finish: function () {
        cancelAnimationFrame(a.raf);
        if (anim === a) anim = null;
        release(ls);
        if (done) done();
      }
    };
    anim = a;
    pose(ls, from, fwd);
    var frame = function (now) {
      var t = Math.min(1, Math.max(0, (now - t0) / ms));
      pose(ls, from + (to - from) * ease(t), fwd);
      if (t < 1) a.raf = requestAnimationFrame(frame);
      else a.finish();
    };
    a.raf = requestAnimationFrame(frame);
  }

  function go(target, stagger) {
    // anywhere from shut (at the front) to the last entry
    target = Math.max(0, Math.min(target, maxF()));
    if (target === f) return;
    f = target;
    render(true, stagger);
  }

  // Shutting brings the whole left-hand stack back over as one block, no
  // stagger: the pile thickness (--zl/--zr) keeps them in order, and a
  // staggered cover would land last, leaving a sliver of page beside it.
  function close() { go(0, 0); }
  // past the last entry, the book shuts and you're back at the front
  function forward() {
    if (f >= maxF()) close(); else go(f + 1);
  }
  function back() { go(f - 1); }

  prevBtn.addEventListener('click', function (e) { e.stopPropagation(); back(); });
  nextBtn.addEventListener('click', function (e) { e.stopPropagation(); forward(); });

  /* ---- Dragging a page over ----
     Grab a page and it follows your finger (or the mouse): its edge stays
     under the pointer as it lifts and turns. Let go past upright, or flick,
     and it goes over; otherwise it falls back. Swiping on past the last
     entry shuts the book, as a turn would. */
  var down = null;
  var drag = null;
  var swiped = false;

  function forwardTarget() { return f >= maxF() ? null : f + 1; }
  function backTarget() { return f > 0 ? f - 1 : null; }

  function startDrag(target) {
    var fwd = target > f;
    var idx = [];
    for (var i = Math.min(f, target); i < Math.max(f, target); i++) idx.push(i);
    if (!fwd) idx.reverse(); // the leader first: the top of the pile it leaves
    var r = block.getBoundingClientRect();
    var spread = mode === 'spread';
    var pw = spread ? r.width / 2 : r.width;
    var spine = spread ? r.left + r.width / 2 : r.left;
    // A phone turning back: the page comes off a pile out of view, so it
    // starts upright (see upStart in render()) and its edge comes over from
    // the spine to land flat as the pointer reaches the page's right edge.
    var up = !fwd && !spread;
    // how far the pointer must travel to stand the page upright; turning
    // back on a phone, to lay it flat from upright
    var d;
    if (up) d = Math.max(pw * 0.35, pw - (down.x - spine));
    else if (fwd) d = Math.max(40, Math.min(down.x - spine, spread ? pw : pw * 0.55));
    else d = down.x < spine ? Math.max(40, Math.min(spine - down.x, pw)) : pw * 0.45;
    if (anim) anim.finish();
    var ls = idx.map(function (i) { return leaves[i]; });
    grab(ls);
    block.classList.add('is-dragging');
    if (window.getSelection) window.getSelection().removeAllRanges();
    var a = up ? 90 : fwd ? 0 : 180;
    pose(ls, a, fwd);
    return { target: target, fwd: fwd, up: up, d: d, ls: ls, a: a, p: 0, vx: 0, lx: down.x, lt: performance.now() };
  }

  function moveDrag(x) {
    var dx = x - down.x;
    var c = drag.up ? dx / drag.d : drag.fwd ? 1 + dx / drag.d : -1 + dx / drag.d;
    var ang = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; // 0 flat right … 180 flat left
    // how far through the turn; from upright, through the half in view
    drag.p = drag.up ? Math.max(0, Math.min(1, c)) : drag.fwd ? ang / 180 : 1 - ang / 180;
    drag.a = ang;
    pose(drag.ls, ang, drag.fwd); // a stack goes over as one
    var now = performance.now();
    if (now - drag.lt > 16) {
      drag.vx = 0.6 * ((x - drag.lx) / (now - drag.lt)) + 0.4 * drag.vx;
      drag.lx = x;
      drag.lt = now;
    }
  }

  function endDrag(cancelled) {
    var g = drag;
    drag = null;
    block.classList.remove('is-dragging');
    var flick = g.fwd ? g.vx < -0.35 : g.vx > 0.35;
    var commit = !cancelled && (g.p > (g.up ? 0.3 : 0.5) || (flick && g.p > (g.up ? 0.02 : 0.04)));
    // how long the rest takes: the angle still to go, at the pace of a turn
    var to = commit ? (g.fwd ? 180 : 0) : (g.fwd ? 0 : 180);
    var ms = g.up
      ? Math.max(150, UP_MS * Math.abs(to - g.a) / (commit ? 90 : 180))
      : Math.max(180, 750 * Math.abs(to - g.a) / 180);
    if (commit) {
      // carry on from where the finger left it
      release(g.ls);
      turnFrom = { a: g.a, ms: ms };
      go(g.target, 0);
      return;
    }
    // fall back where it came from
    turn(g.ls, g.a, g.fwd ? 0 : 180, ms, g.fwd);
  }

  block.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || drag) return;
    if (e.target.closest('a, button')) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    swiped = false;
  });
  block.addEventListener('pointermove', function (e) {
    if (!down || e.pointerId !== down.id) return;
    if (!drag) {
      var dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { down = null; return; } // scrolling
      // swiping on from the last entry: shut the book
      if (dx < 0 && f > 0 && f >= maxF()) { down = null; swiped = true; close(); return; }
      var t = dx < 0 ? forwardTarget() : backTarget();
      if (t == null) { down = null; return; }
      drag = startDrag(t);
      try { block.setPointerCapture(e.pointerId); } catch (err) {}
    }
    moveDrag(e.clientX);
    e.preventDefault();
  });
  block.addEventListener('pointerup', function (e) {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    if (drag) { swiped = true; endDrag(false); }
  });
  block.addEventListener('pointercancel', function () {
    down = null;
    if (drag) endDrag(true);
  });
  block.addEventListener('click', function (e) {
    if (swiped) { swiped = false; return; }
    if (e.target.closest('a, button')) return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel) return; // selecting text, not turning
    var face = e.target.closest('.pb-face');
    if (!face) return;
    if (face.classList.contains('pb-cover-in')) { close(); return; }
    if (face.classList.contains('is-left')) { back(); return; }
    if (mode === 'single' && f > 0) {
      var r = face.getBoundingClientRect();
      if (e.clientX - r.left < r.width * 0.25) { back(); return; }
    }
    forward();
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { forward(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
    else if (e.key === 'Escape' && f > 0) { close(); e.preventDefault(); }
  });

  /* ---- Sizing ---- */
  function px(v) {
    var probe = el('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:' + v;
    root.appendChild(probe);
    var h = probe.getBoundingClientRect().height;
    probe.remove();
    return h;
  }

  function layout() {
    var cs = getComputedStyle(root);
    var avail = root.clientWidth - 24;
    var newMode = avail >= 760 ? 'spread' : 'single';
    var pw = newMode === 'spread'
      ? Math.min(Math.floor(avail / 2), 430)
      : Math.min(avail - px('1.6rem') - 14, 450); // room for --peek, and a margin

    root.style.setProperty('--pw', pw + 'px');
    if (newMode !== mode) build(newMode);

    // fit the page height to the longest entry, in whole ruled lines
    var lh = px(cs.getPropertyValue('--lh'));
    var tallest = 0;
    pages.forEach(function (p) {
      var inner = p.querySelector('.pb-inner');
      if (inner) tallest = Math.max(tallest, inner.offsetHeight);
    });
    var lines = Math.ceil(tallest / lh) + 1; // + the page's bottom padding
    var ph = Math.max(lines * lh, pw * 1.15);
    ph = Math.ceil(ph / lh) * lh;
    root.style.setProperty('--ph', ph + 'px');
  }

  var start = (location.hash || '').slice(1).toUpperCase();
  layout();
  pages.forEach(function (p, i) {
    if (p.getAttribute('data-letter') === start) { f = fFor(i); render(false); }
  });

  var t;
  window.addEventListener('resize', function () {
    clearTimeout(t);
    t = setTimeout(layout, 120);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
})();
