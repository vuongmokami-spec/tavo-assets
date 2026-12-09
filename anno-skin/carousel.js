/* 旋转木马书房：把书架首页换成一圈驮着书的木马。
   依赖 anno.js 里现成的东西：state、api()、render()、openBook()、openDetail()、goPage()、showCtxMenu()。
   不改服务器，不改读书页。 */
(function () {
  "use strict";
  if (typeof render !== "function" || typeof api !== "function") return;

  var ART = {
    horse: { src: "skin/horse.webp", aspect: 1.458, faces: "right" },
    scissors: { open: "skin/scissors-open.webp", closed: "skin/scissors-closed.webp" },
    flower: "skin/flower.webp",
    stub: { src: "skin/ribbon-stub.webp", aspect: 0.522, knot: [0.5, 0.182], tail: [0.225, 0.978], tilt: -60 },
    mannequin: "skin/mannequin.webp",
    background: { src: "skin/bg.webp", w: 1152, h: 2047, rim: 0.31 } // rim：顶棚花边下沿在图里的高度比例
  };
  var HUES = [0, -28, 26, 150, -60, 58, 200, 100, -100, 170]; // 同一匹马换色
  var SLOTS = 6;           // 一圈同时最多几匹马。书更多时，转到背面的马会换驮下一本书，所有书轮流出场
  var MODE_KEY = "marginalia-shelf";
  var HINT_IDLE = "挑一匹马，或拖着转";

  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TAU = Math.PI * 2, FRONT = Math.PI / 2;
  var stage, scene, ring, card, toc, scissors, flower, hint, toast, stubEl, switchBtn, countEl, prevBtn, nextBtn;
  var books = [], slots = [], N = 0, K = 0, sig = "", angle = 0.6, target = null, picked = null, busy = false, running = false;
  var baseSpeed = calm ? 0 : 0.22, vel = baseSpeed, dragging = false, moved = 0, lastX = 0, swallow = false, pressed = false;
  var W = 0, H = 0, cx = 0, cy = 0, rx = 0, ry = 0, topY = 0, hs = 80, last = 0, countToken = 0, tocData = null;

  function getMode() { try { return localStorage.getItem(MODE_KEY) || "carousel"; } catch (e) { return "carousel"; } }
  function setMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} render(); }
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; }
  function text(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hueOf(id) { var h = 0, i; for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return HUES[h % HUES.length]; }

  function mount() {
    if (stage) return;
    stage = el("main", "cz-stage");
    stage.hidden = true;
    stage.innerHTML =
      '<div class="cz-scene">' +
        '<header class="cz-top">' +
          '<div class="cz-title">书房<small id="czCount"></small></div>' +
          '<div class="cz-top-actions">' +
            '<button class="cz-pill" id="czList" type="button">列表</button>' +
            '<button class="cz-pill" id="czAdd" type="button">＋ 放书</button>' +
          '</div>' +
        '</header>' +
        '<button class="cz-turn prev" id="czPrev" type="button" aria-label="上一匹马">‹</button>' +
        '<button class="cz-turn next" id="czNext" type="button" aria-label="下一匹马">›</button>' +
        '<div class="cz-prop" aria-hidden="true"><img alt="" src="' + ART.mannequin + '"></div>' +
        '<div id="czRing"></div>' +
        '<section class="cz-card" id="czCard" hidden>' +
          '<button class="cz-x" id="czCardX" type="button" aria-label="放回去">×</button>' +
          '<h2 id="czTitle"></h2>' +
          '<p class="cz-meta" id="czMeta"></p>' +
          '<div class="cz-bar" aria-hidden="true"><i id="czBar"></i></div>' +
          '<p class="cz-counts"><span><i class="cz-dot amo"></i>阿茉 <b id="czAmo">…</b> 条</span><span><i class="cz-dot luc"></i>Lucien <b id="czLuc">…</b> 条</span></p>' +
          '<div class="cz-row">' +
            '<button class="cz-primary" id="czOpen" type="button">翻开这本</button>' +
            '<button class="cz-ghost" id="czNotes" type="button">看批注</button>' +
            '<button class="cz-more" id="czMore" type="button" aria-label="改名或删除">⋯</button>' +
          '</div>' +
        '</section>' +
        '<img class="cz-stub" id="czStub" alt="" src="' + ART.stub.src + '">' +
        '<button class="cz-flower" id="czFlower" type="button" aria-label="缎带花"><img alt="" draggable="false" src="' + ART.flower + '"></button>' +
        '<p class="cz-hint" id="czHint"></p>' +
        '<button class="cz-scissors" id="czScissors" type="button" aria-label="用剪刀剪开目录"><span class="cz-frames">' +
          '<img class="f-closed" alt="" draggable="false" src="' + ART.scissors.closed + '">' +
          '<img class="f-open" alt="" draggable="false" src="' + ART.scissors.open + '"></span></button>' +
        '<section class="cz-toc" id="czToc" hidden>' +
          '<header><h3>目录<small id="czTocTitle"></small></h3><button class="cz-x" id="czTocX" type="button" aria-label="合上目录">×</button></header>' +
          '<ol id="czTocList"></ol>' +
        '</section>' +
        '<div class="cz-toast" id="czToast" role="status"></div>' +
      '</div>';
    document.body.appendChild(stage);
    var $ = function (id) { return document.getElementById(id); };
    scene = stage.firstChild; ring = $("czRing"); card = $("czCard"); toc = $("czToc"); scissors = $("czScissors");
    flower = $("czFlower"); hint = $("czHint"); toast = $("czToast"); stubEl = $("czStub"); countEl = $("czCount");
    prevBtn = $("czPrev"); nextBtn = $("czNext");
    scene.style.backgroundImage = "url(" + ART.background.src + ")";

    switchBtn = el("button", "cz-switch"); switchBtn.type = "button"; switchBtn.textContent = "🎠 回到木马"; switchBtn.hidden = true;
    switchBtn.addEventListener("click", function () { setMode("carousel"); });
    document.body.appendChild(switchBtn);

    $("czList").addEventListener("click", function () { setMode("list"); });
    $("czAdd").addEventListener("click", function () { var f = document.getElementById("fileInput"); if (f) f.click(); });
    $("czCardX").addEventListener("click", unpick);
    $("czOpen").addEventListener("click", function () { if (picked !== null) openBook(books[picked].id); });
    $("czNotes").addEventListener("click", function () { if (picked !== null) openDetail(books[picked].id); });
    $("czMore").addEventListener("click", function (e) { if (picked !== null) showCtxMenu(books[picked].id, e); });
    $("czTocX").addEventListener("click", function () { closeToc(); });
    scissors.addEventListener("click", cut);
    flower.addEventListener("click", function () { if (toc.hidden) say("这朵花要用剪刀剪。先挑马，再点右下角的剪刀。"); });
    prevBtn.addEventListener("click", function () { step(1); });
    nextBtn.addEventListener("click", function () { step(-1); });

    scene.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".cz-card,.cz-toc,.cz-top,.cz-turn,.cz-flower,.cz-scissors")) return;
      pressed = true; dragging = false; moved = 0; lastX = e.clientX;
    });
    window.addEventListener("pointermove", function (e) {
      if (!pressed) return;
      var dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
      if (moved > 6 && !busy) {
        if (!dragging) { dragging = true; if (picked !== null) unpick(); }
        angle -= dx / rx; vel = -dx / rx * 15;
      }
    });
    function release() {
      if (!pressed) return;
      pressed = false;
      if (dragging) { dragging = false; swallow = true; setTimeout(function () { swallow = false; }, 60); }
    }
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    scene.addEventListener("click", function (e) {
      if (swallow) { swallow = false; return; }
      if (e.target.closest(".cz-card,.cz-toc,.cz-top,.cz-turn,.cz-flower,.cz-scissors,.cz-horse")) return;
      if (picked !== null) unpick();
    });
    window.addEventListener("keydown", function (e) {
      if (stage.hidden || document.querySelector(".dialog-overlay")) return;
      if (e.key === "ArrowLeft") step(1); else if (e.key === "ArrowRight") step(-1);
      else if (e.key === "Escape") { if (!toc.hidden) closeToc(); else unpick(); }
    });
    window.addEventListener("resize", function () { if (!stage.hidden) measure(); });
  }

  function setBook(slot, bi) {
    var b = books[bi];
    slot.bi = bi;
    slot.el.setAttribute("aria-label", "《" + b.title + "》");
    slot.tag.textContent = b.title;
    slot.body.style.filter = "hue-rotate(" + hueOf(b.id) + "deg) drop-shadow(0 0 10px rgba(245,240,255,.55))";
  }
  function build(list) {
    ring.textContent = ""; slots = []; books = list; N = list.length; K = Math.min(N, SLOTS);
    for (var j = 0; j < K; j++) {
      (function () {
        var pole = el("div", "cz-pole");
        var h = el("button", "cz-horse"); h.type = "button";
        var body = el("img"); body.alt = ""; body.draggable = false; body.src = ART.horse.src;
        var tag = el("span", "cz-tag");
        h.appendChild(body); h.appendChild(tag);
        var slot = { el: h, pole: pole, body: body, tag: tag, m: null, bi: -1 };
        h.addEventListener("click", function (e) { e.stopPropagation(); if (swallow) { swallow = false; return; } pickAt(slot.m, slot.bi); });
        ring.appendChild(pole); ring.appendChild(h);
        slots.push(slot);
      })();
    }
    prevBtn.hidden = nextBtn.hidden = N < 2;
  }

  function measure() {
    var r = scene.getBoundingClientRect(); W = r.width; H = r.height;
    if (!W || !H) return;
    var bg = ART.background, k = Math.max(W / bg.w, H / bg.h);
    cx = W / 2; rx = Math.min(W * 0.38, 230); ry = rx * 0.24;
    hs = Math.max(58, Math.min(W * 0.22, 104));
    topY = bg.rim * bg.h * k; cy = topY + Math.max(H * 0.162, hs * 1.5);
    scene.style.setProperty("--cz-hs", hs + "px");
    scene.style.setProperty("--cz-hw", (hs * ART.horse.aspect) + "px");
    // 蝴蝶结：让剪断的那头藏在花的顶上
    var c = ART.stub, h = Math.max(64, Math.min(H * 0.105, 86)), w = h * c.aspect, a = c.tilt * Math.PI / 180;
    var vx = (c.tail[0] - c.knot[0]) * w, vy = (c.tail[1] - c.knot[1]) * h;
    var tx = Math.cos(a) * vx - Math.sin(a) * vy, ty = Math.sin(a) * vx + Math.cos(a) * vy;
    var kx = flower.offsetLeft + flower.offsetWidth / 2 - 2 - tx, ky = flower.offsetTop + 9 - ty;
    stubEl.style.width = w + "px"; stubEl.style.height = h + "px";
    stubEl.style.transformOrigin = (c.knot[0] * 100) + "% " + (c.knot[1] * 100) + "%";
    stubEl.style.transform = "translate(" + (kx - c.knot[0] * w) + "px," + (ky - c.knot[1] * h) + "px) rotate(" + c.tilt + "deg)";
  }

  // 把书想成排在一条无限长的队伍上，第 m 位的角度是 angle + m*step，驮的是第 (m mod N) 本书。
  // 只画离正面最近的 K 位；一匹马转过正后方时换成队伍里的下一本，所以书再多也只有 K 匹同时出场。
  function place(t) {
    if (!K) return;
    var stepA = TAU / K, mf = (FRONT - angle) / stepA, first = Math.floor(mf - K / 2) + 1, m, slot, bi, th, depth, near, x, y, s, bob, back, fade;
    for (m = first; m < first + K; m++) {
      slot = slots[((m % K) + K) % K]; bi = ((m % N) + N) % N;
      if (slot.m !== m || slot.bi !== bi) { slot.m = m; setBook(slot, bi); }
      th = angle + m * stepA; depth = Math.sin(th); near = (depth + 1) / 2;
      bob = calm ? 0 : Math.sin(t * 0.002 + m * 1.7) * 7;
      x = cx + rx * Math.cos(th); y = cy + ry * depth + bob; s = 0.56 + 0.44 * near;
      fade = N > K ? Math.max(0, Math.min(1, (Math.PI - Math.abs(th - FRONT)) / (stepA * 0.45))) : 1;
      slot.el.style.transform = "translate(" + x + "px," + y + "px) scale(" + s + ")";
      slot.el.style.zIndex = String(100 + Math.round(depth * 90));
      slot.el.style.opacity = String((0.5 + 0.5 * near) * fade);
      slot.el.style.pointerEvents = fade < 0.5 ? "none" : "";
      slot.el.classList.toggle("is-picked", picked !== null && bi === picked);
      back = depth < 0;
      slot.body.style.transform = ((ART.horse.faces === "left") ? back : !back) ? "scaleX(-1)" : "";
      slot.tag.style.opacity = (K === 1 || near > 0.62) ? "1" : "0";
      slot.pole.style.height = Math.max(0, y + hs * 0.52 * s - topY) + "px";
      slot.pole.style.transform = "translate(" + x + "px," + topY + "px) scaleX(" + s + ")";
      slot.pole.style.zIndex = String(99 + Math.round(depth * 90));
      slot.pole.style.opacity = String((0.35 + 0.6 * near) * fade);
    }
  }

  function frame(t) {
    if (!running) return;
    var dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (!dragging) {
      if (target !== null) {
        angle += (target - angle) * Math.min(1, dt * 6);
        if (Math.abs(target - angle) < 0.002) angle = target;
      } else if (!pressed) {
        vel += (baseSpeed - vel) * Math.min(1, dt * 1.6);
        angle += vel * dt;
      }
    }
    place(t);
    requestAnimationFrame(frame);
  }
  function start() { if (running) return; running = true; last = 0; measure(); requestAnimationFrame(frame); }
  function stop() { running = false; }

  function frontM() { return Math.round((FRONT - angle) / (TAU / K)); }
  function frontBook() { return ((frontM() % N) + N) % N; }
  function step(d) {
    if (busy || !K) return;
    var m = (target !== null ? Math.round((FRONT - target) / (TAU / K)) : frontM()) + d;
    pickAt(m, ((m % N) + N) % N);
  }

  function fillCard(b) {
    var total = b.page_count || 0, page = (b.progress && b.progress.page) || 1;
    var pct = total > 0 ? Math.round(page / total * 100) : 0;
    document.getElementById("czTitle").textContent = b.title;
    document.getElementById("czMeta").textContent = total > 0 ? "读到第 " + page + " 页，共 " + total + " 页 · " + pct + "%" : "还没有分页";
    document.getElementById("czBar").style.width = Math.max(2, pct) + "%";
  }

  function pickAt(m, bi) {
    if (busy || !books[bi]) return;
    closeToc(true);
    picked = bi; target = FRONT - m * (TAU / K);
    var b = books[bi], amo = document.getElementById("czAmo"), luc = document.getElementById("czLuc");
    fillCard(b);
    amo.textContent = luc.textContent = "…";
    var token = ++countToken;
    api("/books/" + b.id + "/annotations").then(function (list) {
      if (token !== countToken) return;
      var mine = 0, hers = 0;
      (list || []).forEach(function (a) { if (a.author === "Claude") mine++; else hers++; });
      amo.textContent = String(hers); luc.textContent = String(mine);
    }).catch(function () { if (token === countToken) amo.textContent = luc.textContent = "?"; });
    tocData = null;
    card.hidden = true; void card.offsetWidth; card.hidden = false;
    scissors.classList.add("ready", "is-open");
    hint.textContent = "点剪刀，剪开目录";
  }
  function unpick() {
    if (busy) return;
    closeToc(true);
    picked = null; target = null; vel = 0; countToken++;
    card.hidden = true; scissors.classList.remove("ready", "is-open");
    hint.textContent = idleHint();
  }

  function idleHint() {
    if (!N) return "书架是空的，点右上角放书";
    return N > K ? "拖着转，后面还有 " + (N - K) + " 本" : HINT_IDLE;
  }
  function say(msg) {
    toast.textContent = msg; toast.classList.add("on");
    clearTimeout(say.t); say.t = setTimeout(function () { toast.classList.remove("on"); }, 2600);
  }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, calm ? 0 : ms); }); }
  function sparks(p) {
    ["✨", "✨", "💠", "✨"].forEach(function (ch, i) {
      var s = el("span", "cz-spark"); s.textContent = ch;
      s.style.left = (p.x - 9) + "px"; s.style.top = (p.y - 9) + "px";
      s.style.setProperty("--dx", ([-34, 30, -12, 38][i]) + "px"); s.style.setProperty("--dy", ([-36, -30, -52, -8][i]) + "px");
      scene.appendChild(s); setTimeout(function () { s.remove(); }, 700);
    });
  }

  // 从目录跳进书里：先照常翻开，再翻到那一章
  function jump(bookId, paraId) {
    return openBook(bookId).then(function () {
      return api("/books/" + bookId + "/page-for/" + paraId);
    }).then(function (pd) {
      if (!pd || !pd.page) return;
      var go = pd.page !== state.currentPage ? goPage(pd.page) : Promise.resolve();
      return go.then(function () {
        setTimeout(function () {
          var p = document.querySelector('.paragraph[data-pid="' + paraId + '"]');
          if (p) p.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 260);
      });
    }).catch(function () {});
  }

  function openToc() {
    var b = books[picked], list = document.getElementById("czTocList");
    document.getElementById("czTocTitle").textContent = "《" + b.title + "》";
    list.textContent = "";
    var old = toc.querySelector("p"); if (old) old.remove();
    if (!tocData || !tocData.length) {
      var p = el("p"); p.textContent = tocData ? "这本书没有带目录。可以直接点“翻开这本”。" : "目录没取到，稍后再剪一次试试。";
      toc.appendChild(p);
    } else {
      tocData.forEach(function (t) {
        var li = el("li", "l" + Math.min(2, t.level || 0)), bt = el("button"); bt.type = "button"; bt.textContent = t.title;
        bt.addEventListener("click", function () { jump(b.id, t.paragraph_id); });
        li.appendChild(bt); list.appendChild(li);
      });
    }
    toc.hidden = false;
    hint.textContent = "再点剪刀或 × 合上";
  }
  function closeToc(quiet) {
    if (!toc || toc.hidden) return;
    toc.hidden = true;
    flower.classList.remove("cut");
    hint.textContent = picked === null ? idleHint() : "点剪刀，剪开目录";
    if (!quiet && !calm) { flower.classList.add("regrow"); setTimeout(function () { flower.classList.remove("regrow"); }, 500); }
  }

  function cut() {
    if (busy) return;
    if (!toc.hidden) { closeToc(); return; }
    if (picked === null) {
      scissors.classList.remove("nope"); void scissors.offsetWidth; scissors.classList.add("nope");
      say("先挑一匹马，剪刀才知道剪哪本的目录。"); return;
    }
    busy = true;
    var book = books[picked];
    var fetching = api("/books/" + book.id + "/toc").then(function (t) { tocData = t || []; }).catch(function () { tocData = null; });
    // 让两片刀尖正好夹住花顶上那截缎带
    var sr = scissors.getBoundingClientRect(), fr = flower.getBoundingClientRect(), st = scene.getBoundingClientRect();
    var cutAt = { x: fr.left - st.left + fr.width / 2, y: fr.top - st.top };
    scissors.style.transform = "translate(" + (cutAt.x - (sr.left - st.left + sr.width * 0.08)) + "px," + (cutAt.y - (sr.top - st.top + sr.height * 0.9)) + "px)";
    function blades(open) { scissors.classList.toggle("is-open", open); }
    wait(520).then(function () {
      blades(false);
      return wait(130);
    }).then(function () { blades(true); return wait(130); })
      .then(function () { blades(false); return wait(140); })
      .then(function () { flower.classList.add("cut"); sparks(cutAt); return Promise.all([wait(340), fetching]); })
      .then(function () {
        openToc(); blades(true); scissors.style.transform = "";
        return wait(480);
      }).then(function () { busy = false; }, function () { busy = false; });
  }

  // 书架内容变了才重新排马；只是进度变了就原地更新
  function sync() {
    var all = state.books || [];
    var s = all.map(function (b) { return b.id + "|" + b.title; }).join("\n");
    if (s !== sig) {
      sig = s; busy = false;
      card.hidden = true; toc.hidden = true; flower.classList.remove("cut");
      picked = null; target = null; scissors.classList.remove("ready", "is-open"); scissors.style.transform = "";
      build(all.slice());
    } else {
      books = all.slice();
      if (picked !== null && books[picked]) fillCard(books[picked]);
    }
    countEl.textContent = N ? " · " + N + " 本" : "";
    if (state.loading) hint.textContent = "正在整理书架…";
    else if (picked === null) hint.textContent = idleHint();
  }

  var original = render;
  window.render = function () {
    original.apply(this, arguments);
    mount();
    var shelf = state.view === "shelf", on = shelf && getMode() === "carousel";
    document.body.classList.toggle("cz-on", on);
    stage.hidden = !on;
    switchBtn.hidden = !(shelf && !on);
    if (on) { sync(); start(); }
    else { stop(); if (picked !== null && !busy) { card.hidden = true; toc.hidden = true; flower.classList.remove("cut"); picked = null; target = null; scissors.classList.remove("ready", "is-open"); } }
  };
  render();
})();
