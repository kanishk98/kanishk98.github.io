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
  - Every turn is a CSS transition; the script only sets where it starts and
    ends. The one thing moved frame by frame is a page under your finger.
  - Whatever can wait until the pages have landed does (see settle()), so a
    turn starts without restyling or painting pages that aren't in it.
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
  // the buttons stay put, over the leaves: moved onto each new page they
  // would lose keyboard focus at every turn
  block.appendChild(prevBtn);
  block.appendChild(nextBtn);
  book.appendChild(block);
  stage.appendChild(book);
  root.appendChild(stage);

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
  var leaves = [];   // [{ el, front, back, i, zr, zl, air }]; leaves[0] is the cover
  var f = 0;

  function blankPage() {
    var p = el('section', 'pb-page pb-blank');
    p.setAttribute('aria-hidden', 'true');
    return p;
  }

  function build(newMode) {
    if (drag) swiped = true; // the click when it's released isn't a turn
    down = drag = null; // a page in hand goes with the old leaves
    block.classList.remove('is-dragging');
    // remember which entry was showing, so a resize keeps your place
    var current = mode && f > 0 ? currentPage() : null;
    leaves.forEach(function (l) { clearTimers(l); l.el.remove(); });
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
    // pile heights, matching restZ(): see .pb-leaf in the CSS
    leaves.forEach(function (l, i) {
      l.i = i;
      l.air = false; // turning, or in hand
      l.zr = (leaves.length - i) * 0.4;
      l.zl = -i * 0.4;
      l.el.style.setProperty('--zr', l.zr + 'px');
      l.el.style.setProperty('--zl', l.zl + 'px');
      l.el.addEventListener('transitionend', function (e) {
        if (l.air && e.target === l.el && e.propertyName === 'transform') land(l);
      });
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

  /* ---- Stacking ----
     Paint order between leaves is z-index, not depth (see .pb-leaf). On the
     left a later leaf lies on top, on the right an earlier one, and that
     holds in the air too: a turning leaf is ranked by the side it's on, above
     both piles, and changes rank as it passes upright. So any number can be
     in the air at once, as when you click on quickly. */
  function rank(i, left) { return left ? i : 2 * leaves.length - i; }
  function airZ(i, left) { return 1000 + rank(i, left); }
  // At rest the boards lie at the bottom of their pile (the turned cover, and
  // .pb-board, at z 1), then the page-edge stacks (z 5), then the pages.
  function restZ(i) { return i === 0 && f > 0 ? 1 : 10 + rank(i, i < f); }

  var TURN_MS = 750; // as in the CSS (.pb-leaf)
  // A page turned back on a phone starts upright and runs the half in view
  // (see render(), and dragging below): this long, on this easing.
  // .pb-leaf.is-up's sweep in the CSS is sampled on the same easing.
  var UP_MS = 450;
  var UP_EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)';
  // a page let go: it's already moving, so ease out only
  var DROP_EASE = 'cubic-bezier(0.25, 0.6, 0.35, 1)';

  function clearTimers(l) {
    clearTimeout(l.zTimer);
    clearTimeout(l.landTimer);
  }

  // the angle a leaf is at right now: 0 flat on the right, 180 on the left
  function angleOf(l) {
    var t = getComputedStyle(l.el).transform;
    var c = t && t !== 'none' ? new DOMMatrix(t).m11 : 1;
    return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
  }

  // hold leaf l at angle a
  function pose(l, a) {
    var s = l.el.style;
    s.transform = 'rotateY(' + (-a) + 'deg) translateZ(' + (l.zr + (l.zl - l.zr) * a / 180) + 'px)';
    s.setProperty('--shade', Math.sin(a * Math.PI / 180).toFixed(3));
    s.zIndex = airZ(l.i, a > 90);
  }

  // Let leaf l go, from angle a to wherever f says it lies. Its starting
  // state must already have been applied (a forced layout) by the caller.
  function fly(l, a, ms, ease) {
    var left = l.i < f;
    l.el.style.transition = ease ? 'transform ' + ms + 'ms ' + ease : '';
    l.el.style.transform = '';
    l.el.classList.toggle('is-flipped', left);
    // Upright is 38% of the way through a whole turn. A timer can lag the
    // transition, but it only matters between leaves in the air together.
    if (a > 90 !== left) {
      l.zTimer = setTimeout(function () { l.el.style.zIndex = airZ(l.i, left); }, ms * 0.4);
    }
    // in case no transition runs (it was already there), or its end is missed
    l.landTimer = setTimeout(function check() {
      if (Math.abs(angleOf(l) - (left ? 180 : 0)) < 1) land(l);
      else l.landTimer = setTimeout(check, 200); // a slow phone, still turning
    }, ms + 400);
  }

  function rest(l) {
    clearTimers(l);
    l.air = false;
    l.el.classList.remove('is-turning', 'is-up', 'is-posed', 'is-let-go', 'pb-ghost', 'pb-only-back');
    l.el.style.transition = '';
    l.el.style.transform = '';
    l.el.style.removeProperty('--shade');
    l.el.style.zIndex = restZ(l.i);
  }

  function land(l) {
    rest(l);
    if (!leaves.some(function (o) { return o.air; })) settle();
  }

  // Everything has landed. Only now, with nothing moving:
  // - hide the leaves buried in the piles, but keep one spare on each side
  //   painted, ready for the next turn;
  // - announce only the faces in view;
  // - show the page edges under the left pile: bare page-coloured paper, which
  //   would sit there alone if it came before the pages.
  function settle() {
    leaves.forEach(function (l, i) {
      l.el.classList.toggle('pb-far', i !== 0 && (i < f - 2 || i > f + 1));
      setHidden(l.front, i !== f);
      setHidden(l.back, !(mode === 'spread' && i === f - 1));
    });
    stackL.style.display = f >= 2 ? '' : 'none';
  }

  // show leaves from … to: what a turn uncovers or lands on
  function reveal(from, to) {
    for (var i = Math.max(0, from); i <= to && i < leaves.length; i++) {
      leaves[i].el.classList.remove('pb-far');
    }
  }

  // Bring the book to f. dropMs: the page turning was let go mid-drag, and
  // takes this long over the rest.
  function render(animate, dropMs) {
    var closed = f === 0;
    var turning = leaves.filter(function (l, i) {
      return l.el.classList.contains('is-flipped') !== (i < f);
    });

    if (!animate || reduceMotion.matches) {
      book.classList.add('no-slide'); // no transitions, on the leaves either
      book.classList.toggle('is-closed', closed);
      leaves.forEach(function (l, i) {
        l.el.classList.toggle('is-flipped', i < f);
        rest(l);
      });
      settle();
      void book.offsetWidth;
      book.classList.remove('no-slide');
    } else if (turning.length) {
      var back = turning[0].i >= f;
      if (back) turning.reverse(); // the leader first: the top of the pile it leaves
      // More than one is the book shutting: the stack goes over as one block.
      // The leader stays on top throughout, no swap: until upright its face
      // is over the board, which is bigger and frames it; past upright only
      // the board may show, so the leader's incoming face is hidden, and the
      // leaves between are hidden all along. The leader is the first that was
      // lying at rest; any page caught in the air above it just turns back.
      var shutting = turning.length > 1;
      var last = turning.length - 1;
      var lead = shutting ? turning.findIndex(function (l) { return !l.air; }) : -1;
      if (lead === last) lead = -1; // only the board is left: nothing to hide
      // A phone turning one page back: the turned pile is off to the left,
      // clipped to a sliver, so the first half of the turn (lifting to upright
      // at the spine) can't be seen; run as a whole turn it's a dead wait
      // before the page appears. Start it upright and run only the half in
      // view, quicker. The page under it in the pile keeps the sliver filled.
      // Not the cover: nothing lies under it, so its endpaper would vanish
      // from the sliver at once. It makes the whole turn.
      var up = mode === 'single' && back && !closed && !shutting && !turning[0].air;

      // read where everything is, then set every start, then apply them once
      var from = turning.map(function (l) {
        return l.air ? angleOf(l) : up ? 90 : back ? 180 : 0;
      });
      if (back) reveal(f - 1, f + 1); else reveal(f - 2, f);
      // left from a shut that this turn interrupts
      leaves.forEach(function (l) { l.el.classList.remove('pb-ghost', 'pb-only-back'); });
      turning.forEach(function (l, k) {
        clearTimers(l);
        l.air = true;
        l.el.classList.add('is-turning');
        l.el.classList.toggle('is-up', up);
        if (dropMs == null) l.el.classList.remove('is-posed', 'is-let-go');
        l.el.style.zIndex = airZ(l.i, from[k] > 90);
        if (lead >= 0 && k > lead && k < last) l.el.classList.add('pb-ghost');
        if (k === lead) l.el.classList.add('pb-only-back');
        if (up) {
          l.el.style.transition = 'none';
          l.el.style.transform = 'rotateY(-90deg) translateZ(' + (l.zr + l.zl) / 2 + 'px)';
        }
      });
      void block.offsetWidth;
      turning.forEach(function (l, k) {
        if (dropMs != null) letGo(l, from[k], dropMs);
        else if (up) fly(l, from[k], UP_MS, UP_EASE);
        else fly(l, from[k], TURN_MS);
        if (lead === 0) clearTimeout(l.zTimer); // the whole stack, as one
      });
      if (f < 2) stackL.style.display = 'none';
    }

    book.classList.toggle('is-closed', closed);
    leaves.forEach(function (l, i) {
      l.front.classList.toggle('is-right', i === f);
      l.back.classList.toggle('is-left', mode === 'spread' && i === f - 1);
    });

    // no corners while the book is shut
    if (closed && (document.activeElement === prevBtn || document.activeElement === nextBtn)) {
      block.focus({ preventScroll: true }); // keep the arrow keys working
    }
    nextBtn.hidden = prevBtn.hidden = closed;
    nextBtn.setAttribute('aria-label', f >= maxF() ? 'close the phonebook' : 'next page');

    // page-edge stacks: page leaves under the top one on each side
    stackL.style.setProperty('--l', Math.max(0, f - 1));
    stackR.style.setProperty('--r', Math.max(0, leaves.length - f - 1));
  }

  // Out of view, for screen readers and the tab key. inert only where there's
  // something to tab to: it restyles all of a face.
  function setHidden(node, on) {
    if (node.hasAttribute('aria-hidden') === on) return;
    if (on) node.setAttribute('aria-hidden', 'true');
    else node.removeAttribute('aria-hidden');
    if (node.querySelector('a, button')) node.toggleAttribute('inert', on);
  }

  // let a dragged leaf go: the shade fades out as it falls
  function letGo(l, a, ms) {
    l.el.classList.add('is-let-go');
    l.el.style.setProperty('--shade', 0);
    fly(l, a, ms, DROP_EASE);
  }

  function go(target) {
    // anywhere from shut (at the front) to the last entry
    target = Math.max(0, Math.min(target, maxF()));
    if (target === f || drag) return;
    f = target;
    render(true);
  }

  function close() { go(0); }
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

  function startDrag(target, x) {
    var fwd = target > f;
    var l = leaves[fwd ? f : f - 1];
    var r = block.getBoundingClientRect();
    var spread = mode === 'spread';
    var pw = spread ? r.width / 2 : r.width;
    var spine = spread ? r.left + r.width / 2 : r.left;
    // A phone turning back: the page comes off a pile out of view, so it
    // starts upright (see render()) and its edge comes over from the spine to
    // land flat as the pointer reaches the page's right edge. (Not the cover,
    // which is lifted from where it lies.)
    var up = !fwd && !spread && target > 0;
    // how far the pointer must travel to stand the page upright; turning
    // back on a phone, to lay it flat from upright
    var d;
    if (up) d = Math.max(pw * 0.35, pw - (down.x - spine));
    else if (fwd) d = Math.max(40, Math.min(down.x - spine, spread ? pw : pw * 0.55));
    else d = down.x < spine ? Math.max(40, Math.min(spine - down.x, pw)) : pw * 0.45;
    // a page caught in the air is picked up where it is
    // (and the shut cover, from its lift under the mouse)
    var a = up && !l.air ? 90 : angleOf(l);
    reveal(f - 2, f + 1);
    // lifting the last page off the inside cover: no page edges under it, or
    // they'd hide the endpaper (settle() brings them back if it falls back)
    if (target < 2) stackL.style.display = 'none';
    clearTimers(l);
    l.air = true;
    l.el.style.transition = 'none';
    l.el.classList.remove('is-up', 'is-let-go', 'pb-ghost', 'pb-only-back');
    l.el.classList.add('is-turning', 'is-posed');
    pose(l, a);
    block.classList.add('is-dragging');
    if (window.getSelection) window.getSelection().removeAllRanges();
    return {
      target: target, fwd: fwd, up: up, d: d, l: l, a: a, p: 0,
      x0: x, c0: Math.cos(a * Math.PI / 180), // measured from here, so it doesn't jump
      vx: 0, lx: down.x, lt: performance.now()
    };
  }

  function moveDrag(x) {
    var c = Math.max(-1, Math.min(1, drag.c0 + (x - drag.x0) / drag.d));
    drag.a = Math.acos(c) * 180 / Math.PI; // 0 flat right … 180 flat left
    // how far through the turn; from upright, through the half in view
    drag.p = drag.up ? Math.max(0, c) : drag.fwd ? drag.a / 180 : 1 - drag.a / 180;
    pose(drag.l, drag.a);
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
    var to = commit === g.fwd ? 180 : 0;
    var ms = g.up
      ? Math.max(150, UP_MS * Math.abs(to - g.a) / (commit ? 90 : 180))
      : Math.max(180, TURN_MS * Math.abs(to - g.a) / 180);
    if (commit) {
      f = g.target;
      render(true, ms);
      return;
    }
    // fall back where it came from
    if (reduceMotion.matches) { land(g.l); return; }
    void block.offsetWidth;
    letGo(g.l, g.a, ms);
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
      if (e.buttons === 0) { down = null; return; } // let go outside the book
      var dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { down = null; return; } // scrolling
      // swiping on from the last entry: shut the book
      if (dx < 0 && f > 0 && f >= maxF()) { down = null; swiped = true; close(); return; }
      var t = dx < 0 ? forwardTarget() : backTarget();
      if (t == null) { down = null; return; }
      drag = startDrag(t, e.clientX);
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
  // clicking on quickly turns pages; it doesn't select a word
  block.addEventListener('mousedown', function (e) {
    if (e.detail > 1) e.preventDefault();
  });
  block.addEventListener('click', function (e) {
    if (swiped) { swiped = false; return; }
    if (e.target.closest('a, button')) return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel) return; // selecting text, not turning
    // By where it is, not what it's on: mid-turn the pages are still changing
    // places. Left of the spine turns back (on a phone, the left quarter of
    // the page does too).
    var r = block.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    var left = x < (mode === 'spread' ? 0.5 : 0.25);
    if (!left) forward();
    else if (f > 0) back();
    else if (mode === 'single') forward(); // the shut cover, anywhere on it
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { forward(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
    else if (e.key === 'Escape' && f > 0) { close(); e.preventDefault(); }
  });

  /* ---- Sizing ---- */
  var width = 0;

  // remeasure: even if the width is the same (the font has changed). Phones
  // fire resize whenever the address bar slides away: nothing to do then.
  function layout(remeasure) {
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    var avail = root.clientWidth - 24;
    if (avail <= 0) return; // not on show
    var newMode = avail >= 760 ? 'spread' : 'single';
    // whole pixels, so the printed lines stay sharp
    var pw = Math.floor(newMode === 'spread'
      ? Math.min(avail / 2, 430)
      : Math.min(avail - 1.6 * rem - 14, 450)); // room for --peek, and a margin
    if (!remeasure && pw === width && newMode === mode) return;
    width = pw;

    root.style.setProperty('--pw', pw + 'px');
    if (newMode !== mode) build(newMode);

    // fit the page height to the longest entry, in whole ruled lines
    var lh = parseFloat(getComputedStyle(pages[0]).lineHeight);
    var tallest = 0;
    pages.forEach(function (p) {
      var inner = p.querySelector('.pb-inner');
      if (inner) tallest = Math.max(tallest, inner.offsetHeight);
    });
    var lines = Math.ceil(tallest / lh) + 1; // + the page's bottom padding
    lines = Math.max(lines, Math.ceil(pw * 1.15 / lh));
    root.style.setProperty('--ph', lines * lh + 'px');
  }

  // Bind the book once, when the handwriting has loaded, and show it then
  // (.is-ready, see .pb-js in the CSS). A slow font isn't waited for long: the
  // book is shown without it and measured again when it comes.
  var started = false;
  function start() {
    if (started) { layout(true); return; }
    started = true;
    root.classList.add('is-book');
    layout(true);
    var letter = location.hash.slice(1).toUpperCase();
    pages.forEach(function (p, i) {
      if (!mode || !letter || p.getAttribute('data-letter') !== letter) return;
      f = fFor(i);
      render(false);
      if (!window.scrollY) stage.scrollIntoView({ block: 'center' });
    });
    root.classList.add('is-ready');
  }

  if (document.fonts && document.fonts.load) {
    document.fonts.load('1em NewFont').then(start, start);
    setTimeout(function () { if (!started) start(); }, 1500);
  } else start();

  var t;
  window.addEventListener('resize', function () {
    clearTimeout(t);
    t = setTimeout(function () { if (started) layout(); }, 120);
  });
})();
