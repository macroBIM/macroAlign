/*!
 *  macroAlign — 도로 선형 계산 (평면 · 종단 · 편경사)
 *  Copyright (c) 2026 macroBIM
 *
 *  넣는 것  : 평면 IP 좌표와 IP 마다 반경 R · 완화곡선(크로소이드 A1 · A2 | 난형 R2 · AE | 철도의 3차 포물선 X1),  종단 VIP(Station · 계획고 · 곡선길이),  편경사(Station · %)
 *  받는 것  : 선형 하나.  거기에 Station 을 물으면 좌표 · 방위각 · 계획고 · 종단경사 · 편경사를 돌려준다.
 *
 *      var AL = MacroAlign.build({ sta0: 0, ips: [...], vips: [...], sl: [...], sr: [...] });
 *      AL.at(250.0)            // 중심선 위의 점
 *      AL.point(250.0, 5.5)    // 중심에서 오른쪽으로 5.5 m (편경사를 넣은 높이)
 *      AL.table(0, 500, 20)    // 20 m 마다
 *
 *  브라우저(<script> → window.MacroAlign) 와 Node(require) 양쪽에서 쓴다. 딸린 라이브러리는 없다.
 *
 *  계산 방법
 *    평면   : 요소(직선 · 크로소이드 · 원 · 난형 · 3차 포물선)를 차례로 잇는다. 요소 안에서 곡률은 길이를 따라 곧게 변한다(k0 → k1) —
 *             직선(0 → 0) · 원(1/R → 1/R) · 크로소이드(0 → 1/R) · 난형(1/R → 1/R2) 이 한 식이다. 크로소이드 · 난형의 좌표는 심프슨 적분(24 칸).
 *             3차 포물선(철도)만 식이 다르다 : 접선을 따라 잰 거리 x 에서 옆으로 y = x³ / (6·R·X1).
 *    종단   : VIP 사이는 직선 경사, VIP 에 곡선길이 L 이 있으면 포물선. 앞 · 뒤 길이가 다르면(L1 · L2) VIP 자리에서 만나는 포물선 둘.
 *    편경사 : 왼쪽 · 오른쪽 따로, Station 사이를 곧게 잇는다.
 *  넣은 값이 서로 안 맞아도(겹치는 곡선 · 빈 칸 · 선형 밖의 Station) 멈추지 않는다 — 읽히는 값만 써서 이어 낸다.
 *  어디를 고쳐 넣었는지는 ips() 의 cut · over 에 남긴다. 맞는지 틀린지는 쓰는 사람이 본다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MacroAlign = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.3.0';

  function num(v, d) { var x = parseFloat(String(v).replace(/,/g, '')); return isFinite(x) ? x : d; }   // 「1,234.5」 도 읽는다
  function hyp(a, b) { return Math.sqrt(a * a + b * b); }
  function wrapPi(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function rows(a) { return Array.isArray(a) ? a.filter(function (r) { return r && typeof r === 'object'; }) : []; }

  // ── 평면 ────────────────────────────────────────────────────────────────
  //  요소 e = { type 'L' 직선 | 'S' 크로소이드 | 'C' 원 | 'E' 난형 | 'P' 3차 포물선, s0 시작 거리, L 길이, E · N 시작 좌표, h 시작 방향각(동에서 왼쪽으로, rad), k0 · k1 시작 · 끝 곡률(왼쪽 +) }
  //  'P' 에는 더 있다 : R 원의 반경 · X1 접선을 따라 잰 완화곡선 길이 · oE · oN · oh 직선과 만나는 점과 거기서의 진행 방향 · rev 원에서 직선으로 나가는 쪽이면 1
  //
  //  3차 포물선 — 직선과 만나는 점에서 접선을 따라 x 만큼 간 곳에서 옆으로 y = x³ / (6·R·X1).  x = X1 에서 원(R)과 접한다 (접선각 = atan(X1 / 2R))
  //  곡선을 따라 잰 길이 l 은 급수의 첫 항까지 쓴다 : l = x + x⁵ / (40·R²·X1²)   (실무 식. 참 길이와의 차는 R 500 · X1 191 에서 3.5 mm)
  function cubLen(x, R, X1) { return x + Math.pow(x, 5) / (40 * R * R * X1 * X1); }
  function cubX(l, R, X1) {                                                                    // 위 식을 거꾸로 — 뉴턴법
    var c = 1 / (40 * R * R * X1 * X1), x = l, i, x4;
    for (i = 0; i < 12; i++) { x4 = x * x * x * x; x -= (x + c * x4 * x - l) / (1 + 5 * c * x4); }
    return x;
  }
  function cubAt(e, t) {
    var sg = (e.k0 + e.k1) < 0 ? -1 : 1, rv = e.rev ? 1 : 0, x = cubX(rv ? e.L - t : t, e.R, e.X1);
    var y = sg * x * x * x / (6 * e.R * e.X1), sl = x * x / (2 * e.R * e.X1), th = Math.atan(sl), cu = Math.cos(e.oh), su = Math.sin(e.oh), d = rv ? -1 : 1;
    return { E: e.oE + d * x * cu - y * su, N: e.oN + d * x * su + y * cu, h: e.oh + d * sg * th, k: sg * x / (e.R * e.X1) * Math.pow(1 + sl * sl, -1.5) };
  }
  //  요소의 시작에서 t 만큼 간 점
  function elAt(e, t) {
    if (e.type === 'P') return cubAt(e, t);
    var dk = e.k1 - e.k0, hh = e.h + e.k0 * t + (e.L > 0 ? dk * t * t / (2 * e.L) : 0), k = e.k0 + (e.L > 0 ? dk * t / e.L : 0), E, N;
    if (Math.abs(dk) < 1e-15) {
      if (Math.abs(e.k0) < 1e-12) { E = e.E + Math.cos(e.h) * t; N = e.N + Math.sin(e.h) * t; }                                 // 직선
      else { E = e.E + (Math.sin(hh) - Math.sin(e.h)) / e.k0; N = e.N - (Math.cos(hh) - Math.cos(e.h)) / e.k0; }                // 원
    } else {                                                                                                                    // 크로소이드 — 심프슨 적분
      var n = 24, st = t / n, sx = 0, sy = 0, i, w, a;
      for (i = 0; i <= n; i++) { a = i * st; w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2); a = e.h + e.k0 * a + dk * a * a / (2 * e.L); sx += w * Math.cos(a); sy += w * Math.sin(a); }
      E = e.E + sx * st / 3; N = e.N + sy * st / 3;
    }
    return { E: E, N: N, h: hh, k: k };
  }
  //  크로소이드(길이 L, 끝 반경 R) 끝의 이정량 p · 접선 쪽 옮김 k
  function spiralPK(R, L) {
    if (!(L > 0)) return { p: 0, k: 0 };
    var q = elAt({ E: 0, N: 0, h: 0, k0: 0, k1: 1 / R, L: L }, L), th = L / (2 * R);
    return { p: q.N - R * (1 - Math.cos(th)), k: q.E - R * Math.sin(th) };
  }
  //  요소표에서 거리 sv(선형 시점에서) 의 점 — 선형 밖은 끝의 방향으로 곧게 잇는다
  function planAt(pl, sv) {
    var els = pl.els, f = els[0];
    if (sv <= 0) return { E: f.E + Math.cos(f.h) * sv, N: f.N + Math.sin(f.h) * sv, h: f.h, k: 0 };
    if (sv >= pl.len) return { E: pl.eE + Math.cos(pl.eh) * (sv - pl.len), N: pl.eN + Math.sin(pl.eh) * (sv - pl.len), h: pl.eh, k: 0 };
    var lo = 0, hi = els.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (els[m].s0 <= sv) lo = m; else hi = m - 1; }
    return elAt(els[lo], Math.min(sv - els[lo].s0, els[lo].L));
  }
  function buildPlan(a) {
    var en = a.axis === 'EN', P = [];
    rows(a.ips).forEach(function (r) {
      var x = num(r.x, NaN), y = num(r.y, NaN); if (!isFinite(x) || !isFinite(y)) return;
      var p = { E: en ? x : y, N: en ? y : x, R: Math.abs(num(r.R, 0)), A1: Math.abs(num(r.A1, 0)), A2: Math.abs(num(r.A2, 0)), R2: Math.abs(num(r.R2, 0)), AE: Math.abs(num(r.AE, 0)),
                X1: Math.abs(num(r.X1, 0)), X2: Math.abs(num(r.X2, NaN)), M: Math.abs(num(r.M, 0)), V: Math.abs(num(r.V, 0)), Cmax: Math.abs(num(r.Cmax, 0)), Cd: num(r.Cd, 0) }, q = P[P.length - 1];
      if (!q || hyp(p.E - q.E, p.N - q.N) > 1e-6) P.push(p);                                   // 같은 점을 거듭 넣은 것은 하나로
    });
    if (P.length < 2) P = [{ E: 0, N: 0, R: 0, A1: 0, A2: 0 }, { E: 100, N: 0, R: 0, A1: 0, A2: 0 }];   // 좌표가 모자라면 곧은 100 m 로 둔다
    P.forEach(function (p, i) { p.name = i === 0 ? 'BP' : (i === P.length - 1 ? 'EP' : 'IP' + i); });
    var els = [], rep = [], cE = P[0].E, cN = P[0].N, s = 0, h = Math.atan2(P[1].N - P[0].N, P[1].E - P[0].E);
    var push = function (type, L, k0, k1) {
      if (!(L > 1e-9)) return;
      var e = { type: type, s0: s, L: L, E: cE, N: cN, h: h, k0: k0, k1: k1 }, q = elAt(e, L);
      els.push(e); cE = q.E; cN = q.N; h = q.h; s += L;
    };
    //  3차 포물선 요소 — rev 0 : 직선에서 원으로 (지금 자리가 직선과 만나는 점),  rev 1 : 원에서 직선으로 (지금 자리가 원과 만나는 점)
    var pushP = function (R, X1, sg, rev) {
      var tau = Math.atan(X1 / (2 * R)), kc = sg / R * Math.pow(Math.cos(tau), 3), L = cubLen(X1, R, X1), yc = sg * X1 * X1 / (6 * R);
      var e = { type: 'P', s0: s, L: L, E: cE, N: cN, h: h, k0: rev ? kc : 0, k1: rev ? 0 : kc, R: R, X1: X1, rev: rev ? 1 : 0, oE: cE, oN: cN, oh: h };
      if (rev) { e.oh = h + sg * tau; e.oE = cE + X1 * Math.cos(e.oh) + yc * Math.sin(e.oh); e.oN = cN + X1 * Math.sin(e.oh) - yc * Math.cos(e.oh); }
      var q = cubAt(e, L); els.push(e); cE = q.E; cN = q.N; h = q.h; s += L;
    };
    for (var i = 1; i < P.length; i++) {
      var din = Math.atan2(P[i].N - P[i - 1].N, P[i].E - P[i - 1].E), cd = Math.cos(din), sd = Math.sin(din);
      if (i === P.length - 1) { push('L', (P[i].E - cE) * cd + (P[i].N - cN) * sd, 0, 0); break; }
      var D = wrapPi(Math.atan2(P[i + 1].N - P[i].N, P[i + 1].E - P[i].E) - din), sg = D < 0 ? -1 : 1, aD = Math.abs(D), R = P[i].R;
      var inf = { name: P[i].name, D: D, R: R, L1: 0, L2: 0, Lc: 0, T1: 0, T2: 0, cut: false, over: false };
      var R2 = P[i].R2, AE = P[i].AE;
      if (R > 0 && R2 > 0 && AE > 0 && Math.abs(1 / R - 1 / R2) > 1e-12 && aD > 1e-7 && aD < Math.PI - 0.02) {
        //  난형 — 이 IP 는 요소 하나다 : 반경 R 에서 R2 로 가는 크로소이드 (길이 = AE²·|1/R − 1/R2|). 앞뒤의 원곡선은 저마다 제 IP 로 넣는다.
        //  IP 는 이 요소의 시작 접선과 끝 접선이 만나는 점이어야 한다 — 그러면 IP 꺾은선의 교각 = 난형이 도는 각이다.
        //  둘이 다르면 입력이 안 맞는 것이다. 남는 각을 원곡선으로 채워 넣지 않는다 — 끝을 나가는 꺾은선에 접하게 놓고(시작 쪽이 꺾인다) mis 로 알린다.
        //  끝의 자리는 「난형 + 남는 각만큼의 R2 원호」의 접선길이로 잡는다 (각이 맞으면 난형 자체의 접선길이와 같다).
        var LE = AE * AE * Math.abs(1 / R - 1 / R2), thE = LE * (1 / R + 1 / R2) / 2, del = aD - thE;
        var f0 = elAt({ E: 0, N: 0, h: 0, k0: 1 / R, k1: 1 / R2, L: LE }, LE), dout = din + D, hA = dout - sg * thE;
        var TE = (f0.N + R2 * (Math.cos(thE) - Math.cos(thE + del))) / Math.sin(aD);
        var qe = elAt({ E: 0, N: 0, h: hA, k0: sg / R, k1: sg / R2, L: LE }, LE);
        var aE = P[i].E + TE * Math.cos(dout) - qe.E, aN = P[i].N + TE * Math.sin(dout) - qe.N;   // 난형의 시작점
        inf.egg = true; inf.R2 = R2; inf.AE = AE; inf.LE = LE; inf.dA = sg * del; inf.mis = Math.abs(del) > 5e-5;   // 5e-5 rad ≈ 10 초
        inf.skipA = P[i].A1 > 0 || P[i].A2 > 0;                                                // A1 · A2 를 같이 넣은 난형은 풀지 않는다 — 난형 요소만 놓는다
        inf.T1 = (P[i].E - aE) * cd + (P[i].N - aN) * sd; inf.T2 = TE;
        if ((aE - cE) * cd + (aN - cN) * sd < -1e-4) inf.over = true;                          // 앞 곡선과 겹친다 — 지금 자리에서 바로 잇는다
        else { var gx = aE - cE, gy = aN - cN, gd = hyp(gx, gy); if (gd > 1e-4) { h = Math.atan2(gy, gx); push('L', gd, 0, 0); } h = hA; }   // 0.1 mm 안 되는 틈은 반올림이다 — 잇지 않는다
        inf.TS = inf.SC = s; push('E', LE, sg / R, sg / R2); inf.CS = inf.ST = s;
      } else if (R > 0 && aD > 1e-7 && aD < Math.PI - 0.02 && (P[i].X1 > 0 || (P[i].M > 0 && P[i].V > 0))) {
        //  3차 포물선 (철도) — 직선 · 포물선 · 원 · 포물선 · 직선.  X1 = 접선을 따라 잰 완화곡선 길이
        //  X1 을 안 넣었으면 캔트에서 잡는다 : C = 11.8·V²/R − Cd (mm. Cmax 를 넣었으면 그보다 크지 않게),  X1 = M × C
        //  원은 포물선의 끝(x = X1)에 접하게 놓는다 — 원의 중심은 접선에서 X1²/6R + R·cos τ, 시점에서 X1 − R·sin τ  (τ = atan(X1/2R))
        //  나가는 쪽 길이가 다르면 X2 를 따로 넣는다 (비우면 X1 과 같다). 접선길이는 크로소이드와 같은 식이다 — 이정량 자리에 원 중심의 거리를 넣는다
        var X1 = P[i].X1, cant = 0;
        if (!(X1 > 0)) { cant = 11.8 * P[i].V * P[i].V / R - P[i].Cd; if (P[i].Cmax > 0 && cant > P[i].Cmax) cant = P[i].Cmax; X1 = P[i].M * cant / 1000; }
        inf.cubic = true; inf.cant = cant; inf.skipA = P[i].A1 > 0 || P[i].A2 > 0;
        if (!(X1 > 1e-6)) X1 = 0;
        var X2 = isFinite(P[i].X2) ? (P[i].X2 > 1e-6 ? P[i].X2 : 0) : X1, ta1 = Math.atan(X1 / (2 * R)), ta2 = Math.atan(X2 / (2 * R));
        if (ta1 + ta2 > aD) { var fc = aD / (ta1 + ta2); ta1 *= fc; ta2 *= fc; X1 = 2 * R * Math.tan(ta1); X2 = 2 * R * Math.tan(ta2); inf.cut = true; }   // 완화곡선 둘이 교각보다 많이 돌면 줄여서 넣는다
        var kp1 = X1 - R * Math.sin(ta1), kp2 = X2 - R * Math.sin(ta2), pp1 = X1 * X1 / (6 * R) + R * Math.cos(ta1), pp2 = X2 * X2 / (6 * R) + R * Math.cos(ta2), snP = Math.sin(aD), csP = Math.cos(aD);
        var TP = X1 === X2 ? kp1 + pp1 * Math.tan(aD / 2) : kp1 + (pp2 - pp1 * csP) / snP;
        inf.X1 = X1; inf.X2 = X2; inf.T1 = TP; inf.T2 = X1 === X2 ? TP : kp2 + (pp1 - pp2 * csP) / snP;
        inf.L1 = X1 > 0 ? cubLen(X1, R, X1) : 0; inf.L2 = X2 > 0 ? cubLen(X2, R, X2) : 0; inf.Lc = R * Math.max(0, aD - ta1 - ta2);
        var leadP = (P[i].E - TP * cd - cE) * cd + (P[i].N - TP * sd - cN) * sd;
        if (leadP < -1e-4) inf.over = true;                                                    // 앞 곡선과 겹친다 — 직선 없이 바로 잇는다
        push('L', leadP, 0, 0);
        inf.TS = s; if (X1 > 0) pushP(R, X1, sg, 0); inf.SC = s; push('C', inf.Lc, sg / R, sg / R); inf.CS = s; if (X2 > 0) pushP(R, X2, sg, 1); inf.ST = s;
      } else if (R > 0 && aD > 1e-7 && aD < Math.PI - 0.02) {
        var L1 = P[i].A1 * P[i].A1 / R, L2 = P[i].A2 * P[i].A2 / R, t1 = L1 / (2 * R), t2 = L2 / (2 * R);
        if (t1 + t2 > aD) { var f = aD / (t1 + t2); L1 *= f; L2 *= f; t1 *= f; t2 *= f; inf.cut = true; }   // 크로소이드가 교각보다 길면 줄여서 넣는다
        var c1 = spiralPK(R, L1), c2 = spiralPK(R, L2), sn = Math.sin(aD), cs = Math.cos(aD);
        inf.T1 = c1.k + ((R + c2.p) - (R + c1.p) * cs) / sn; inf.T2 = c2.k + ((R + c1.p) - (R + c2.p) * cs) / sn;
        inf.L1 = L1; inf.L2 = L2; inf.Lc = R * (aD - t1 - t2);
        var lead = (P[i].E - inf.T1 * cd - cE) * cd + (P[i].N - inf.T1 * sd - cN) * sd;
        if (lead < -1e-4) inf.over = true;                                                     // 앞 곡선과 겹친다 — 직선 없이 바로 잇는다
        push('L', lead, 0, 0);
        inf.TS = s; push('S', L1, 0, sg / R); inf.SC = s; push('C', inf.Lc, sg / R, sg / R); inf.CS = s; push('S', L2, sg / R, 0); inf.ST = s;
        if (inf.Lc <= 1e-9 && L1 <= 1e-9 && L2 <= 1e-9) h += D;
      } else {                                                                                 // 반경이 없으면 꺾인 채로 둔다
        push('L', (P[i].E - cE) * cd + (P[i].N - cN) * sd, 0, 0); inf.TS = inf.SC = inf.CS = inf.ST = s; h += D;
      }
      rep.push(inf);
    }
    if (!els.length) push('L', 1, 0, 0);
    return { P: P, els: els, rep: rep, len: s, eE: cE, eN: cN, eh: h };
  }

  // ── 종단 ────────────────────────────────────────────────────────────────
  function buildProf(a) {
    var V = [], seen = {};
    rows(a.vips).forEach(function (r) { var s = num(r.sta, NaN), y = num(r.el, NaN); if (isFinite(s) && isFinite(y) && !seen[s]) {
      //  L = 종단곡선 길이 (VIP 앞뒤로 반씩).  L1 · L2 = 앞 · 뒤 길이를 따로 (비대칭) — 하나만 넣으면 다른 쪽은 L − 그 값, L 도 없으면 같은 값
      var L = Math.abs(num(r.L, 0)), a1 = Math.abs(num(r.L1, NaN)), a2 = Math.abs(num(r.L2, NaN)), h1 = isFinite(a1), h2 = isFinite(a2);
      if (!h1 && !h2) { a1 = a2 = L / 2; } else { if (!h1) a1 = L > a2 ? L - a2 : a2; if (!h2) a2 = L > a1 ? L - a1 : a1; L = a1 + a2; }
      seen[s] = 1; V.push({ s: s, y: y, L: L, L1: a1, L2: a2 }); } });
    V.sort(function (p, q) { return p.s - q.s; });
    var n = V.length, g = [], i;
    for (i = 0; i + 1 < n; i++) g.push((V[i + 1].y - V[i].y) / (V[i + 1].s - V[i].s));
    for (i = 0; i < n; i++) { var v = V[i]; v.name = 'VIP' + (i + 1); v.g1 = i > 0 ? g[i - 1] : null; v.g2 = i < n - 1 ? g[i] : null; if (i === 0 || i === n - 1) v.L = v.L1 = v.L2 = 0; if (!(v.L1 > 0) || !(v.L2 > 0)) v.L = v.L1 = v.L2 = 0; v.bvc = v.s - v.L1; v.evc = v.s + v.L2; }
    return { V: V, g: g };
  }
  //  Station S 의 계획고 y · 종단경사 g(비율)
  function profAt(pf, S) {
    var V = pf.V, n = V.length;
    if (!n) return { y: 0, g: 0 };
    if (n === 1) return { y: V[0].y, g: 0 };
    for (var i = 1; i < n - 1; i++) { var v = V[i]; if (v.L > 0 && S > v.bvc && S < v.evc) {
      var x = S - v.bvc, r = (v.g2 - v.g1) / v.L, a1 = v.L1 == null ? v.L / 2 : v.L1, a2 = v.L - a1;
      if (Math.abs(a1 - a2) < 1e-12) return { y: v.y - v.g1 * v.L / 2 + v.g1 * x + r * x * x / 2, g: v.g1 + r * x };
      //  비대칭 — VIP 자리에서 만나는 포물선 둘. 만나는 점의 경사 gm = BVC 와 EVC 를 이은 선의 경사, 높이 = VIP + (g2 − g1)·L1·L2 / 2(L1 + L2)
      var gm = (v.g1 * a1 + v.g2 * a2) / v.L, r1 = (gm - v.g1) / a1, r2 = (v.g2 - gm) / a2, u = x - a1;
      if (u <= 0) return { y: v.y - v.g1 * a1 + v.g1 * x + r1 * x * x / 2, g: v.g1 + r1 * x };
      return { y: v.y + (v.g2 - v.g1) * a1 * a2 / (2 * v.L) + gm * u + r2 * u * u / 2, g: gm + r2 * u };
    } }
    var j = 0; while (j < n - 2 && S > V[j + 1].s) j++;
    return { y: V[j].y + pf.g[j] * (S - V[j].s), g: pf.g[j] };
  }

  // ── 편경사 ──────────────────────────────────────────────────────────────
  function buildSuper(list) {
    var A = [];
    rows(list).forEach(function (r) { var s = num(r.sta, NaN), v = num(r.pct, NaN); if (isFinite(s) && isFinite(v)) A.push({ s: s, v: v, i: A.length }); });
    A.sort(function (p, q) { return p.s !== q.s ? (p.s < q.s ? -1 : 1) : p.i - q.i; });       // 같은 Station 은 넣은 차례대로
    return A;
  }
  //  Station S 의 편경사 (비율. 중심에서 바깥으로 오르면 +)
  function superAt(A, S) {
    var n = A.length; if (!n) return 0;
    if (S <= A[0].s) return A[0].v / 100; if (S >= A[n - 1].s) return A[n - 1].v / 100;
    var j = 0; while (S > A[j + 1].s) j++;
    var d = A[j + 1].s - A[j].s; return (d > 0 ? A[j].v + (A[j + 1].v - A[j].v) * (S - A[j].s) / d : A[j + 1].v) / 100;
  }

  // ── 선형 하나 ───────────────────────────────────────────────────────────
  function azOf(h) { var d = 90 - h * 180 / Math.PI; d %= 360; return d < 0 ? d + 360 : d; }   // 방향각(동에서 왼쪽, rad) → 방위각(북에서 오른쪽, 도)
  //  d = { axis, sta0, plan, prof, sl, sr } — build() 가 만들거나, elements() 로 내보낸 것을 fromElements() 가 다시 받는다
  function wrap(d) {
    var en = d.axis === 'EN', sta0 = d.sta0, pl = d.plan, pf = d.prof;
    var AL = { axis: en ? 'EN' : 'NE', sta0: sta0, end: sta0 + pl.len, length: pl.len, plan: pl, prof: pf, sl: d.sl, sr: d.sr };

    //  중심선 위 Station sta 의 점
    //    X · Y  넣은 좌표계 그대로 (axis 'NE' 면 X=북 · Y=동, 'EN' 이면 X=동 · Y=북)      E · N  동 · 북
    //    az 방위각(북에서 오른쪽으로, 도)   h 방향각(동에서 왼쪽으로, rad)   k 곡률(1/m, 왼쪽으로 휘면 +)   R 반경(직선이면 0)
    //    el 계획고   g 종단경사(비율)   sl · sr 왼쪽 · 오른쪽 편경사(비율)
    AL.at = function (sta) {
      sta = num(sta, sta0);
      var p = planAt(pl, sta - sta0), v = profAt(pf, sta);
      return { sta: sta, X: en ? p.E : p.N, Y: en ? p.N : p.E, E: p.E, N: p.N, az: azOf(p.h), h: p.h, k: p.k, R: Math.abs(p.k) > 1e-12 ? 1 / Math.abs(p.k) : 0,
               el: v.y, g: v.g, sl: superAt(d.sl, sta), sr: superAt(d.sr, sta) };
    };
    //  중심에서 옆으로 offset(오른쪽 +, 왼쪽 −) 떨어진 점. 높이 = 계획고 + 편경사 × 거리 + dy
    AL.point = function (sta, offset, dy) {
      var p = AL.at(sta), o = num(offset, 0), E = p.E + Math.sin(p.h) * o, N = p.N - Math.cos(p.h) * o;
      return { sta: p.sta, offset: o, X: en ? E : N, Y: en ? N : E, E: E, N: N, az: p.az, el: p.el + (o < 0 ? -p.sl * o : p.sr * o) + num(dy, 0) };
    };
    //  from 부터 to 까지 step 마다 (끝 Station 은 늘 넣는다). 비우면 선형 처음 ~ 끝, 20 m
    AL.table = function (from, to, step) {
      var a = num(from, sta0), b = num(to, AL.end), st = Math.abs(num(step, 20)) || 20, out = [], n = Math.min(100000, Math.floor((b - a) / st + 1e-9));
      for (var i = 0; i <= n; i++) out.push(AL.at(a + i * st));
      if (b > a && (!out.length || b - out[out.length - 1].sta > 1e-9)) out.push(AL.at(b));
      return out;
    };
    //  IP 마다의 곡선 제원 — 측점은 Station 으로
    //    IA 교각(도, 왼쪽 +)  R  A1 · A2  L1 · L2 크로소이드 길이  Lc 원곡선 길이  T1 · T2 접선길이  TS · SC · CS · ST 주요점 Station
    //    cut  크로소이드가 교각보다 길어 줄여 넣었다      over  앞 곡선과 겹쳐서 직선 없이 이었다
    //    egg  난형 IP 다 — R2 · AE · LE(난형 길이). TS = SC = 난형 시점, CS = ST = 난형 종점.  dIA = IP 꺾은선의 교각 − 난형이 도는 각 (도)
    //    mismatch  그 둘이 10 초 넘게 다르다 (입력이 안 맞는다 — 시작 쪽에서 방향이 꺾인다)      ignoredA  난형 · 3차 포물선 IP 에 같이 넣은 A1 · A2 는 쓰지 않았다
    //    cubic  3차 포물선 IP 다 — X1 · X2 접선을 따라 잰 완화곡선 길이(들어가는 쪽 · 나가는 쪽) · L1 · L2 곡선을 따라 잰 길이 · cant 캔트(mm, M · V 로 잡았을 때).  TS · SC · CS · ST = SP · PC · CP · PS
    AL.ips = function () {
      return pl.rep.map(function (r) {
        return { name: r.name, IA: r.D * 180 / Math.PI, R: r.R, A1: r.cubic ? 0 : Math.sqrt(r.L1 * r.R), A2: r.cubic ? 0 : Math.sqrt(r.L2 * r.R), L1: r.L1, L2: r.L2, Lc: r.Lc, T1: r.T1, T2: r.T2,
                 TS: sta0 + r.TS, SC: sta0 + r.SC, CS: sta0 + r.CS, ST: sta0 + r.ST, cut: !!r.cut, over: !!r.over,
                 egg: !!r.egg, R2: r.R2 || 0, AE: r.AE || 0, LE: r.LE || 0, dIA: (r.dA || 0) * 180 / Math.PI, mismatch: !!r.mis, ignoredA: !!r.skipA,
                 cubic: !!r.cubic, X1: r.X1 || 0, X2: r.X2 || 0, cant: r.cant || 0 };
      });
    };
    //  VIP 마다 — g1 · g2 들어오는 · 나가는 경사(비율)  L 곡선길이 (L1 · L2 앞 · 뒤)  BVC · EVC Station
    AL.vips = function () { return pf.V.map(function (v) { var a1 = v.L1 == null ? v.L / 2 : v.L1; return { name: v.name, sta: v.s, el: v.y, L: v.L, L1: a1, L2: v.L - a1, g1: v.g1, g2: v.g2, BVC: v.bvc, EVC: v.evc }; }); };
    //  요소표 — 숫자만 든 객체. JSON 으로 다른 프로그램(서버)에 넘기고, 받은 쪽은 fromElements() 로 「읽기」만 하면 된다
    AL.elements = function () {
      return { v: VERSION, axis: AL.axis, sta0: sta0,
               plan: { len: pl.len, eE: pl.eE, eN: pl.eN, eh: pl.eh, els: pl.els.map(function (e) {
                 var o = { type: e.type, s0: e.s0, L: e.L, E: e.E, N: e.N, h: e.h, k0: e.k0, k1: e.k1 };
                 if (e.type === 'P') { o.R = e.R; o.X1 = e.X1; o.rev = e.rev; o.oE = e.oE; o.oN = e.oN; o.oh = e.oh; }
                 return o; }), rep: pl.rep },
               prof: { V: pf.V, g: pf.g }, sl: d.sl, sr: d.sr };
    };
    return AL;
  }

  //  입력 → 선형
  //    axis  'NE' (X=북 · Y=동 — 측량 좌표, 기본)  또는  'EN' (X=동 · Y=북 — 수학 좌표)
  //    sta0  첫 점(BP)의 Station (m)
  //    ips   [{ x, y, R, A1, A2 }]   첫 줄 = BP, 끝 줄 = EP, 사이 = IP. R · A1 · A2 는 IP 에만 쓴다 (비우면 0)
  //          [{ x, y, R, R2, AE }]   난형 IP — 반경 R 에서 R2 로 가는 크로소이드 하나 (매개변수 AE). 앞뒤 원곡선은 따로 IP 로 넣는다
  //          [{ x, y, R, X1 }]       3차 포물선 IP (철도) — X1 = 접선을 따라 잰 완화곡선 길이 (나가는 쪽이 다르면 X2 도).  X1 대신 { M, V [, Cmax, Cd] } 를 넣으면 캔트에서 잡는다
  //    vips  [{ sta, el, L }]        L = 종단곡선 길이 (비우면 꺾인 채). 첫 · 끝 VIP 의 L 은 쓰지 않는다
  //          [{ sta, el, L1, L2 }]   비대칭 종단곡선 — VIP 앞 길이 L1 · 뒤 길이 L2
  //    sl · sr  [{ sta, pct }]       왼쪽 · 오른쪽 편경사 (%). 중심에서 바깥으로 오르면 +
  function build(input) {
    var a = (input && typeof input === 'object') ? input : {};
    return wrap({ axis: a.axis === 'EN' ? 'EN' : 'NE', sta0: num(a.sta0, 0), plan: buildPlan(a), prof: buildProf(a), sl: buildSuper(a.sl), sr: buildSuper(a.sr) });
  }
  //  elements() 로 내보낸 요소표 → 선형 (다시 계산하지 않는다 — 읽기만)
  function fromElements(j) {
    j = (j && typeof j === 'object') ? j : {};
    var p = j.plan || {}, pl = { P: [], els: Array.isArray(p.els) ? p.els : [], rep: Array.isArray(p.rep) ? p.rep : [], len: num(p.len, 0), eE: num(p.eE, 0), eN: num(p.eN, 0), eh: num(p.eh, 0) };
    if (!pl.els.length) return build({});
    var f = j.prof || {};
    return wrap({ axis: j.axis === 'EN' ? 'EN' : 'NE', sta0: num(j.sta0, 0), plan: pl, prof: { V: Array.isArray(f.V) ? f.V : [], g: Array.isArray(f.g) ? f.g : [] }, sl: Array.isArray(j.sl) ? j.sl : [], sr: Array.isArray(j.sr) ? j.sr : [] });
  }
  //  Station 을 「1+234.56」 꼴로
  function staText(s, dec) {
    s = num(s, 0); dec = dec == null ? 2 : dec;
    var neg = s < 0, v = Math.abs(s), k = Math.floor(v / 1000), m = v - k * 1000, t = m.toFixed(dec);
    if (parseFloat(t) >= 1000) { k += 1; t = (0).toFixed(dec); }
    return (neg ? '-' : '') + k + '+' + (parseFloat(t) < 100 ? (parseFloat(t) < 10 ? '00' : '0') : '') + t;
  }

  return { version: VERSION, build: build, fromElements: fromElements, staText: staText };
});
