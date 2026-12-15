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

  var VERSION = '2.0.0';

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
    return { E: e.oE + d * x * cu - y * su, N: e.oN + d * x * su + y * cu, h: e.oh + d * sg * th, k: sg * x / (e.R * e.X1) * Math.pow(1 + sl * sl, -1.5), c: (e.c || 0) * x / e.X1 };   // 캔트는 x 에 비례한다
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
    return { E: E, N: N, h: hh, k: k, c: e.c || 0 };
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
    if (sv <= 0) return { E: f.E + Math.cos(f.h) * sv, N: f.N + Math.sin(f.h) * sv, h: f.h, k: 0, c: 0 };
    if (sv >= pl.len) return { E: pl.eE + Math.cos(pl.eh) * (sv - pl.len), N: pl.eN + Math.sin(pl.eh) * (sv - pl.len), h: pl.eh, k: 0, c: 0 };
    var lo = 0, hi = els.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (els[m].s0 <= sv) lo = m; else hi = m - 1; }
    return elAt(els[lo], Math.min(sv - els[lo].s0, els[lo].L));
  }
  function buildPlan(a) {
    var en = a.axis === 'EN', P = [];
    rows(a.ips).forEach(function (r) {
      var x = num(r.x, NaN), y = num(r.y, NaN); if (!isFinite(x) || !isFinite(y)) return;
      var p = { E: en ? x : y, N: en ? y : x, R: Math.abs(num(r.R, 0)), A1: Math.abs(num(r.A1, 0)), A2: Math.abs(num(r.A2, 0)), R2: Math.abs(num(r.R2, 0)), AE: Math.abs(num(r.AE, 0)),
                Lc: Math.abs(num(r.Lc, NaN)), Lc2: Math.abs(num(r.Lc2, NaN)),
                X1: Math.abs(num(r.X1, 0)), X2: Math.abs(num(r.X2, NaN)), M: Math.abs(num(r.M, 0)), V: Math.abs(num(r.V, NaN)), Cmax: Math.abs(num(r.Cmax, NaN)), Cd: num(r.Cd, NaN) }, q = P[P.length - 1];
      if (!q || hyp(p.E - q.E, p.N - q.N) > 1e-6) P.push(p);                                   // 같은 점을 거듭 넣은 것은 하나로
    });
    if (P.length < 2) P = [{ E: 0, N: 0, R: 0, A1: 0, A2: 0, R2: 0, AE: 0, X1: 0, M: 0 }, { E: 100, N: 0, R: 0, A1: 0, A2: 0, R2: 0, AE: 0, X1: 0, M: 0 }];   // 좌표가 모자라면 곧은 100 m 로 둔다
    P.forEach(function (p, i) { p.name = i === 0 ? 'BP' : (i === P.length - 1 ? 'EP' : 'IP' + i); });
    //  철도 공통값 — IP 에 안 넣은 칸은 여기 값을 쓴다.  coef 캔트 계수(11.8) · V 속도 · M 캔트의 배수 · Cmax 캔트 한도 · Cd 부족 캔트 · Rmax 이 반경을 넘으면 완화곡선을 두지 않는다
    var rl = (a.rail && typeof a.rail === 'object') ? a.rail : {}, coef = num(rl.coef, 11.8), rlM = Math.abs(num(rl.M, 0)), rlV = Math.abs(num(rl.V, 0)), rlCmax = Math.abs(num(rl.Cmax, 0)), rlCd = num(rl.Cd, 0), rlRmax = Math.abs(num(rl.Rmax, 0));
    var els = [], rep = [], cE = P[0].E, cN = P[0].N, s = 0, h = Math.atan2(P[1].N - P[0].N, P[1].E - P[0].E);
    //  요소 여럿을 (E, N, h) 에서 차례로 이은 끝
    var walk = function (pc, E0, N0, h0) { var q = { E: E0, N: N0, h: h0 }; pc.forEach(function (c) { q = elAt({ E: q.E, N: q.N, h: q.h, k0: c[2], k1: c[3], L: c[1] }, c[1]); }); return q; };
    var push = function (type, L, k0, k1) {
      if (!(L > 1e-9)) return;
      var e = { type: type, s0: s, L: L, E: cE, N: cN, h: h, k0: k0, k1: k1 }, q = elAt(e, L);
      els.push(e); cE = q.E; cN = q.N; h = q.h; s += L;
    };
    //  3차 포물선 요소 — rev 0 : 직선에서 원으로 (지금 자리가 직선과 만나는 점),  rev 1 : 원에서 직선으로 (지금 자리가 원과 만나는 점)
    var pushP = function (R, X1, sg, rev, cant) {
      var tau = Math.atan(X1 / (2 * R)), kc = sg / R * Math.pow(Math.cos(tau), 3), L = cubLen(X1, R, X1), yc = sg * X1 * X1 / (6 * R);
      var e = { type: 'P', s0: s, L: L, E: cE, N: cN, h: h, k0: rev ? kc : 0, k1: rev ? 0 : kc, R: R, X1: X1, rev: rev ? 1 : 0, oE: cE, oN: cN, oh: h };
      if (cant > 0) e.c = cant;
      if (rev) { e.oh = h + sg * tau; e.oE = cE + X1 * Math.cos(e.oh) + yc * Math.sin(e.oh); e.oN = cN + X1 * Math.sin(e.oh) - yc * Math.cos(e.oh); }
      var q = cubAt(e, L); els.push(e); cE = q.E; cN = q.N; h = q.h; s += L;
    };
    for (var i = 1; i < P.length; i++) {
      var din = Math.atan2(P[i].N - P[i - 1].N, P[i].E - P[i - 1].E), cd = Math.cos(din), sd = Math.sin(din);
      if (i === P.length - 1) { push('L', (P[i].E - cE) * cd + (P[i].N - cN) * sd, 0, 0); break; }
      var D = wrapPi(Math.atan2(P[i + 1].N - P[i].N, P[i + 1].E - P[i].E) - din), sg = D < 0 ? -1 : 1, aD = Math.abs(D), R = P[i].R;
      var inf = { name: P[i].name, D: D, R: R, L1: 0, L2: 0, Lc: 0, T1: 0, T2: 0, cut: false, over: false };
      var R2 = P[i].R2, AE = P[i].AE, hasC1 = isFinite(P[i].Lc), hasC2 = isFinite(P[i].Lc2), two = R > 0 && R2 > 0 && Math.abs(1 / R - 1 / R2) > 1e-12;
      var isEgg = two && AE > 0, isCmp = two && !isEgg && (hasC1 || hasC2);
      var pM = P[i].M > 0 ? P[i].M : ((P[i].A1 > 0 || P[i].A2 > 0 || two) ? 0 : rlM), pV = isFinite(P[i].V) ? P[i].V : rlV;
      if ((isEgg || isCmp) && aD > 1e-7 && aD < Math.PI - 0.02) {
        //  난형 · 복합곡선 — 한 IP 에 [크로소이드 A1] · [원 R, 길이 Lc] · [난형 R → R2, AE] · [원 R2, 길이 Lc2] · [크로소이드 A2] 를 차례로 놓는다. 넣은 것만 놓는다.
        //    R · R2 · AE 만         난형 요소 하나 (앞뒤 원곡선은 저마다 제 IP 로 넣는 방식)
        //    Lc 나 Lc2 를 하나만     다른 쪽 원곡선이 남는 각을 받는다 (교과서의 복합곡선 : 한쪽 중심각을 주면 다른 쪽이 정해진다)
        //    AE 없이 R · R2 · Lc    두 원이 바로 만나는 복합곡선
        //  요소들이 도는 각의 합이 IP 꺾은선의 교각과 같아야 맞는 입력이다. 다르면 알리기만 한다 (mis) — 남는 각을 원호로 채우지 않는다.
        //  그때는 끝을 나가는 꺾은선에 접하게 놓고(시작 쪽이 꺾인다), 끝의 자리는 「요소들 + 남는 각만큼의 끝 반경 원호」의 접선길이로 잡는다.
        var LE = isEgg ? AE * AE * Math.abs(1 / R - 1 / R2) : 0, thE = LE * (1 / R + 1 / R2) / 2, La = P[i].A1 * P[i].A1 / R, Lb = P[i].A2 * P[i].A2 / R2;
        var c1 = hasC1 ? P[i].Lc : 0, c2 = hasC2 ? P[i].Lc2 : 0, del = aD - La / (2 * R) - c1 / R - thE - c2 / R2 - Lb / (2 * R2);
        if (hasC1 && !hasC2 && del > 0) { c2 = del * R2; del = 0; } else if (hasC2 && !hasC1 && del > 0) { c1 = del * R; del = 0; }
        var pcs = [['S', La, 0, 1 / R], ['C', c1, 1 / R, 1 / R], ['E', LE, 1 / R, 1 / R2], ['C', c2, 1 / R2, 1 / R2], ['S', Lb, 1 / R2, 0]].filter(function (c) { return c[1] > 1e-9; });
        var f0 = walk(pcs, 0, 0, 0), dout = din + D, hA = dout - sg * f0.h, yx = f0.N + (Lb > 1e-9 ? 0 : R2 * (Math.cos(f0.h) - Math.cos(f0.h + del)));
        var TE = yx / Math.sin(aD), qe = walk(pcs.map(function (c) { return [c[0], c[1], sg * c[2], sg * c[3]]; }), 0, 0, hA);
        var aE = P[i].E + TE * Math.cos(dout) - qe.E, aN = P[i].N + TE * Math.sin(dout) - qe.N;   // 첫 요소의 시작점
        inf.egg = isEgg; inf.cmp = pcs.length > 1 || isCmp; inf.R2 = R2; inf.AE = isEgg ? AE : 0; inf.LE = LE; inf.dA = sg * del; inf.mis = Math.abs(del) > 5e-5;   // 5e-5 rad ≈ 10 초
        inf.L1 = La; inf.L2 = Lb; inf.Lc = c1; inf.Lc2 = c2;
        inf.T1 = (P[i].E - aE) * cd + (P[i].N - aN) * sd; inf.T2 = TE;
        if ((aE - cE) * cd + (aN - cN) * sd < -1e-4) inf.over = true;                          // 앞 곡선과 겹친다 — 지금 자리에서 바로 잇는다
        else { var gx = aE - cE, gy = aN - cN, gd = hyp(gx, gy); if (gd > 1e-4) { h = Math.atan2(gy, gx); push('L', gd, 0, 0); } h = hA; }   // 0.1 mm 안 되는 틈은 반올림이다 — 잇지 않는다
        inf.TS = s; push('S', La, 0, sg / R); inf.SC = s; push('C', c1, sg / R, sg / R); inf.ES = s; push('E', LE, sg / R, sg / R2); inf.EE = s; push('C', c2, sg / R2, sg / R2); inf.CS = s; push('S', Lb, sg / R2, 0); inf.ST = s;
      } else if (R > 0 && aD > 1e-7 && aD < Math.PI - 0.02 && (P[i].X1 > 0 || (pM > 0 && pV > 0)) && !(rlRmax > 0 && R > rlRmax)) {
        //  3차 포물선 (철도) — 직선 · 포물선 · 원 · 포물선 · 직선.  X1 = 접선을 따라 잰 완화곡선 길이
        //  X1 을 안 넣었으면 캔트에서 잡는다 : C = 11.8·V²/R − Cd (mm. Cmax 를 넣었으면 그보다 크지 않게),  X1 = M × C.  M · V · Cmax · Cd 를 IP 에 안 넣었으면 rail 의 공통값
        //  원은 포물선의 끝(x = X1)에 접하게 놓는다 — 원의 중심은 접선에서 X1²/6R + R·cos τ, 시점에서 X1 − R·sin τ  (τ = atan(X1/2R))
        //  나가는 쪽 길이가 다르면 X2 를 따로 넣는다 (비우면 X1 과 같다). 접선길이는 크로소이드와 같은 식이다 — 이정량 자리에 원 중심의 거리를 넣는다
        var X1 = P[i].X1, cant = 0;
        var pCmax = isFinite(P[i].Cmax) ? P[i].Cmax : rlCmax, pCd = isFinite(P[i].Cd) ? P[i].Cd : rlCd;
        if (pV > 0) { cant = coef * pV * pV / R - pCd; if (pCmax > 0 && cant > pCmax) cant = pCmax; if (cant < 0) cant = 0; }
        if (!(X1 > 0)) X1 = pM * cant / 1000; else if (!(pV > 0) && pM > 0) cant = X1 / pM * 1000;   // X1 을 바로 넣고 속도가 없으면 캔트 = X1 / M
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
        inf.TS = s; if (X1 > 0) pushP(R, X1, sg, 0, cant); inf.SC = s; var nC = els.length; push('C', inf.Lc, sg / R, sg / R); if (els.length > nC && cant > 0) els[nC].c = cant; inf.CS = s; if (X2 > 0) pushP(R, X2, sg, 1, cant); inf.ST = s;
      } else if (R > 0 && aD > 1e-7 && aD < Math.PI - 0.02) {
        if (rlRmax > 0 && R > rlRmax && (P[i].X1 > 0 || (pM > 0 && pV > 0))) inf.noTrans = true;   // 최대제한 반경을 넘어 완화곡선을 두지 않았다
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
  function buildProf(a, G) {
    var V = [], seen = {};
    rows(a.vips).forEach(function (r) { var st = num(r.sta, NaN), s = G ? uOf(G, st, r.seg) : st, y = num(r.el, NaN); if (isFinite(s) && isFinite(y) && !seen[s]) {
      //  L = 종단곡선 길이 (VIP 앞뒤로 반씩).  L1 · L2 = 앞 · 뒤 길이를 따로 (비대칭) — 하나만 넣으면 다른 쪽은 L − 그 값, L 도 없으면 같은 값
      var L = Math.abs(num(r.L, 0)), a1 = Math.abs(num(r.L1, NaN)), a2 = Math.abs(num(r.L2, NaN)), h1 = isFinite(a1), h2 = isFinite(a2);
      if (!h1 && !h2) { a1 = a2 = L / 2; } else { if (!h1) a1 = L > a2 ? L - a2 : a2; if (!h2) a2 = L > a1 ? L - a1 : a1; L = a1 + a2; }
      seen[s] = 1; var v = { s: s, y: y, L: L, L1: a1, L2: a2 }; if (G) v.st = st; V.push(v); } });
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
  function buildSuper(list, G, key) {
    var A = [];
    rows(list).forEach(function (r) { var s = num(r.sta, NaN), v = num(r[key || 'pct'], NaN); if (isFinite(s) && isFinite(v)) A.push({ s: G ? uOf(G, s, r.seg) : s, v: v, i: A.length }); });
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

  // ── 지반고 ──────────────────────────────────────────────────────────────
  //  Station – 지반고 표. 사이는 곧게 잇고, 처음 앞 · 끝 뒤는 끝 값. 표가 없으면 null
  function tableAt(A, S) {
    var n = A.length; if (!n) return null;
    if (S <= A[0].s) return A[0].v; if (S >= A[n - 1].s) return A[n - 1].v;
    var j = 0; while (S > A[j + 1].s) j++;
    var d = A[j + 1].s - A[j].s; return d > 0 ? A[j].v + (A[j + 1].v - A[j].v) * (S - A[j].s) / d : A[j + 1].v;
  }

  // ── 측점 단절 (Broken Chain · 파정) ─────────────────────────────────────
  //  eqs [{ back, ahead }] — 뒤에서 오던 Station 이 back 인 자리에서 Station 을 ahead 로 바꿔 부른다. 선형의 차례대로 적는다.
  //  안에서는 끊기지 않는 Station u (= 시점 Station + 시점에서의 거리)로 계산한다. 구간 k 는 { a 그 구간의 첫 Station, u 그 자리의 u }
  function buildEq(list, sta0) {
    var G = [{ a: sta0, u: sta0 }];
    rows(list).forEach(function (r) { var b = num(r.back, NaN), f = num(r.ahead, NaN), g = G[G.length - 1]; if (isFinite(b) && isFinite(f) && b > g.a) G.push({ a: f, u: g.u + (b - g.a) }); });
    return G;
  }
  //  Station → u.  같은 Station 이 두 구간에 있으면(겹치는 단절) 앞 구간으로 읽는다 — 뒤 구간을 가리키려면 k(구간 번호, 0 부터)를 준다. 어느 구간에도 없는 Station 은 단절점으로 읽는다
  function uSeg(G, sta, k) {
    var n = G.length, i;
    if (n === 1) return [sta, 0];
    if (k != null && isFinite(k)) { i = Math.max(0, Math.min(n - 1, Math.round(k))); return [G[i].u + (sta - G[i].a), i]; }
    if (sta <= G[0].a) return [G[0].u + (sta - G[0].a), 0];
    for (i = 0; i < n; i++) { var end = i < n - 1 ? G[i].a + (G[i + 1].u - G[i].u) : Infinity; if (sta >= G[i].a && sta <= end) return [G[i].u + (sta - G[i].a), i]; }
    for (i = 0; i < n - 1; i++) if (sta < G[i + 1].a) return [G[i + 1].u, i + 1];                // 빈 Station (back 과 ahead 사이)
    return [G[n - 1].u + (sta - G[n - 1].a), n - 1];
  }
  function uOf(G, sta, k) { return uSeg(G, sta, k)[0]; }
  function segOf(G, u) { var i = G.length - 1; while (i > 0 && u < G[i].u) i--; return i; }
  function sOf(G, u) { if (G.length === 1) return u; var i = segOf(G, u); return G[i].a + (u - G[i].u); }

  // ── 선형 하나 ───────────────────────────────────────────────────────────
  function azOf(h) { var d = 90 - h * 180 / Math.PI; d %= 360; return d < 0 ? d + 360 : d; }   // 방향각(동에서 왼쪽, rad) → 방위각(북에서 오른쪽, 도)
  //  d = { axis, sta0, plan, prof, sl, sr, gl, eq } — build() 가 만들거나, elements() 로 내보낸 것을 fromElements() 가 다시 받는다.  prof · sl · sr · gl 의 자리는 u 다
  function wrap(d) {
    var en = d.axis === 'EN', sta0 = d.sta0, pl = d.plan, pf = d.prof, G = d.eq, one = G.length === 1;
    var AL = { axis: en ? 'EN' : 'NE', sta0: sta0, end: sOf(G, sta0 + pl.len), length: pl.len, plan: pl, prof: pf, sl: d.sl, sr: d.sr, gl: d.gl, eqs: G };
    var S = function (u) { return sOf(G, u); };
    var atU = function (u, sta, seg) {
      var p = planAt(pl, u - sta0), v = profAt(pf, u);
      return { sta: sta, X: en ? p.E : p.N, Y: en ? p.N : p.E, E: p.E, N: p.N, az: azOf(p.h), h: p.h, k: p.k, R: Math.abs(p.k) > 1e-12 ? 1 / Math.abs(p.k) : 0,
               el: v.y, g: v.g, sl: superAt(d.sl, u), sr: superAt(d.sr, u), gl: tableAt(d.gl, u), cant: p.c || 0, dist: u - sta0, seg: one ? 0 : (seg == null ? segOf(G, u) : seg) };
    };

    //  중심선 위 Station sta 의 점   (측점 단절로 같은 Station 이 둘이면 k = 구간 번호로 고른다. 비우면 앞 구간)
    //    X · Y  넣은 좌표계 그대로 (axis 'NE' 면 X=북 · Y=동, 'EN' 이면 X=동 · Y=북)      E · N  동 · 북
    //    az 방위각(북에서 오른쪽으로, 도)   h 방향각(동에서 왼쪽으로, rad)   k 곡률(1/m, 왼쪽으로 휘면 +)   R 반경(직선이면 0)
    //    el 계획고   g 종단경사(비율)   sl · sr 왼쪽 · 오른쪽 편경사(비율)   gl 지반고(표가 없으면 null)   cant 캔트(mm, 3차 포물선 IP 에서)
    //    dist 시점에서의 거리   seg 측점 단절로 나뉜 구간 번호
    AL.at = function (sta, k) { sta = num(sta, sta0); var q = uSeg(G, sta, k); return atU(q[0], sta, q[1]); };
    //  중심에서 옆으로 offset(오른쪽 +, 왼쪽 −) 떨어진 점. 높이 = 계획고 + 편경사 × 거리 + dy
    AL.point = function (sta, offset, dy, k) {
      var p = AL.at(sta, k), o = num(offset, 0), E = p.E + Math.sin(p.h) * o, N = p.N - Math.cos(p.h) * o;
      return { sta: p.sta, offset: o, X: en ? E : N, Y: en ? N : E, E: E, N: N, az: p.az, el: p.el + (o < 0 ? -p.sl * o : p.sr * o) + num(dy, 0) };
    };
    //  from 부터 to 까지 step 마다 (끝 Station 은 늘 넣는다). 비우면 선형 처음 ~ 끝, 20 m.  측점 단절이 있으면 구간마다 step 의 배수 Station 에서 다시 센다
    AL.table = function (from, to, step) {
      var a = num(from, sta0), b = num(to, AL.end), st = Math.abs(num(step, 20)) || 20, out = [], n, i;
      if (one) {
        n = Math.min(100000, Math.floor((b - a) / st + 1e-9));
        for (i = 0; i <= n; i++) out.push(AL.at(a + i * st));
        if (b > a && (!out.length || b - out[out.length - 1].sta > 1e-9)) out.push(AL.at(b));
        return out;
      }
      var qa = uSeg(G, a), qb = uSeg(G, b), ua = qa[0], ub = qb[0], ka = qa[1], kb = qb[1], k, s0, s1;
      for (k = ka; k <= kb && out.length < 100000; k++) {
        s0 = k === ka ? a : Math.ceil(G[k].a / st - 1e-9) * st; s1 = k === kb ? b : G[k].a + (G[k + 1].u - G[k].u);
        n = Math.floor((s1 - s0) / st + 1e-9);
        for (i = 0; i <= n && out.length < 100000; i++) out.push(atU(G[k].u + (s0 + i * st - G[k].a), s0 + i * st, k));
      }
      if (ub > ua && (!out.length || ub - (sta0 + out[out.length - 1].dist) > 1e-9)) out.push(atU(ub, b, kb));
      return out;
    };

    //  좌표 → Station.  점 (x, y) 에서 선형에 내린 수선의 발 — 넣은 좌표계(axis)로 준다
    //    angle (도) 를 주면 수선 대신, 선형의 접선과 그 각을 이루는 선이 (x, y) 를 지나는 자리를 찾는다 (접선 방향이 0°, 왼쪽으로 +. 90 이 수선이다) — 사교의 받침선처럼
    //    sta · seg  찾은 Station      offset  중심선에서 그 점까지 (오른쪽 +. angle 을 줬으면 그 선을 따라 잰 거리)      dist  시점에서의 거리
    //    X · Y · az  중심선 위 그 자리      el  점 (x, y) 의 높이 = 수선의 발의 계획고 + 편경사 × 수직 거리      found  수선(그 각의 선)이 닿는 자리가 있었는가 — 없으면 가장 가까운 점이다
    var gAt = function (sv, E, N, al) { var p = planAt(pl, sv), a = p.h + al; return Math.cos(a) * (N - p.N) - Math.sin(a) * (E - p.E); };
    var foot = function (E, N, al) {
      var f = pl.els[0], ext = hyp(E - f.E, N - f.N) + hyp(E - pl.eE, N - pl.eN) + 10, br = [-ext, 0], i, j;
      pl.els.forEach(function (e) { var m = e.type === 'L' ? 1 : Math.max(8, Math.ceil(e.L * Math.max(Math.abs(e.k0), Math.abs(e.k1)) / 0.2)); for (j = 1; j <= m; j++) br.push(e.s0 + e.L * j / m); });
      br.push(pl.len + ext);
      var best = null, bd = Infinity, near = 0, nd = Infinity, g0 = gAt(br[0], E, N, al), g1, lo, hi, gl, gm, mid, p, dd;
      var take = function (sv) { p = planAt(pl, sv); dd = hyp(E - p.E, N - p.N); if (dd < bd) { bd = dd; best = sv; } };
      for (i = 1; i < br.length; i++) {
        p = planAt(pl, br[i]); dd = hyp(E - p.E, N - p.N); if (dd < nd) { nd = dd; near = br[i]; }
        g1 = gAt(br[i], E, N, al);
        if (g0 === 0) take(br[i - 1]);
        else if (g0 * g1 < 0) { lo = br[i - 1]; hi = br[i]; gl = g0; for (j = 0; j < 60 && hi - lo > 1e-11; j++) { mid = (lo + hi) / 2; gm = gAt(mid, E, N, al); if (gl * gm <= 0) hi = mid; else { lo = mid; gl = gm; } } take((lo + hi) / 2); }
        g0 = g1;
      }
      return best == null ? { sv: near, found: false } : { sv: best, found: true };
    };
    AL.locate = function (x, y, angle) {
      x = num(x, 0); y = num(y, 0);
      var E = en ? x : y, N = en ? y : x, f = foot(E, N, Math.PI / 2), c = atU(sta0 + f.sv, S(sta0 + f.sv));
      var perp = (E - c.E) * Math.sin(c.h) - (N - c.N) * Math.cos(c.h), el = c.el + (perp < 0 ? -c.sl * perp : c.sr * perp), r = c, o = perp, fd = f.found;
      if (angle != null && isFinite(num(angle, NaN)) && Math.abs(num(angle, 90) - 90) > 1e-12) {
        var al = num(angle, 90) * Math.PI / 180, q = foot(E, N, al); r = atU(sta0 + q.sv, S(sta0 + q.sv)); fd = q.found;
        o = -((E - r.E) * Math.cos(r.h + al) + (N - r.N) * Math.sin(r.h + al));                    // 왼쪽으로 잰 각의 방향이 − (왼쪽), 그 반대가 + (오른쪽)
      }
      return { sta: r.sta, seg: r.seg, dist: r.dist, offset: o, X: r.X, Y: r.Y, az: r.az, el: el, found: fd };
    };
    //  Station sta 의 중심에서, 접선과 angle(도. 접선 방향이 0°, 왼쪽으로 +)을 이루는 쪽으로 d 만큼 간 점 — 좌표와 높이, 그 점에서 수선을 내린 Station
    AL.polar = function (sta, d, angle, k) {
      var c = AL.at(sta, k), a = c.h + num(angle, 0) * Math.PI / 180, E = c.E + num(d, 0) * Math.cos(a), N = c.N + num(d, 0) * Math.sin(a), X = en ? E : N, Y = en ? N : E, f = AL.locate(X, Y);
      return { X: X, Y: Y, E: E, N: N, az: azOf(a), el: f.el, sta: f.sta, seg: f.seg, offset: f.offset, from: c.sta };
    };

    //  IP 마다의 곡선 제원 — 측점은 Station 으로
    //    IA 교각(도, 왼쪽 +)  R  A1 · A2  L1 · L2 크로소이드 길이  Lc 원곡선 길이  T1 · T2 접선길이  TS · SC · CS · ST 주요점 Station
    //    cut  완화곡선이 교각보다 길어 줄여 넣었다      over  앞 곡선과 겹쳐서 직선 없이 이었다
    //    egg  난형이 든 IP 다 — R2 · AE · LE(난형 길이) · ES · EE(난형 시점 · 종점 Station).   compound  한 IP 에 요소가 여럿이다 (Lc · Lc2 = R · R2 원곡선 길이)
    //         TS 첫 요소 시점 · SC 크로소이드 A1 의 끝 · CS 크로소이드 A2 의 시작 · ST 끝 요소 종점.   dIA = IP 꺾은선의 교각 − 요소들이 도는 각 (도)
    //    mismatch  그 둘이 10 초 넘게 다르다 (입력이 안 맞는다 — 시작 쪽에서 방향이 꺾인다)      ignoredA  3차 포물선 IP 에 같이 넣은 A1 · A2 는 쓰지 않았다
    //    cubic  3차 포물선 IP 다 — X1 · X2 접선을 따라 잰 완화곡선 길이(들어가는 쪽 · 나가는 쪽) · L1 · L2 곡선을 따라 잰 길이 · cant 캔트(mm).  TS · SC · CS · ST = SP · PC · CP · PS
    //    noTrans  반경이 rail.Rmax 를 넘어 완화곡선을 두지 않았다
    AL.ips = function () {
      return pl.rep.map(function (r) {
        var two = r.egg || r.cmp, Rb = two ? r.R2 : r.R, es = r.ES == null ? r.SC : r.ES, ee = r.EE == null ? r.CS : r.EE;
        return { name: r.name, IA: r.D * 180 / Math.PI, R: r.R, A1: r.cubic ? 0 : Math.sqrt(r.L1 * r.R), A2: r.cubic ? 0 : Math.sqrt(r.L2 * Rb), L1: r.L1, L2: r.L2, Lc: r.Lc, T1: r.T1, T2: r.T2,
                 TS: S(sta0 + r.TS), SC: S(sta0 + r.SC), CS: S(sta0 + r.CS), ST: S(sta0 + r.ST), cut: !!r.cut, over: !!r.over,
                 egg: !!r.egg, compound: !!r.cmp, R2: r.R2 || 0, AE: r.AE || 0, LE: r.LE || 0, Lc2: r.Lc2 || 0, ES: S(sta0 + es), EE: S(sta0 + ee), dIA: (r.dA || 0) * 180 / Math.PI, mismatch: !!r.mis, ignoredA: !!r.skipA,
                 cubic: !!r.cubic, X1: r.X1 || 0, X2: r.X2 || 0, cant: r.cant || 0, noTrans: !!r.noTrans };
      });
    };
    //  VIP 마다 — g1 · g2 들어오는 · 나가는 경사(비율)  L 곡선길이 (L1 · L2 앞 · 뒤)  BVC · EVC Station
    AL.vips = function () { return pf.V.map(function (v) { var a1 = v.L1 == null ? v.L / 2 : v.L1; return { name: v.name, sta: v.st == null ? v.s : v.st, el: v.y, L: v.L, L1: a1, L2: v.L - a1, g1: v.g1, g2: v.g2, BVC: S(v.bvc), EVC: S(v.evc) }; }); };
    //  측점 단절 — 자리마다 back(뒤에서 온 Station) · ahead(앞으로 부르는 Station) · dist(시점에서의 거리)
    AL.breaks = function () { return G.slice(1).map(function (g, i) { return { back: G[i].a + (g.u - G[i].u), ahead: g.a, dist: g.u - sta0 }; }); };
    //  요소표 — 숫자만 든 객체. JSON 으로 다른 프로그램(서버)에 넘기고, 받은 쪽은 fromElements() 로 「읽기」만 하면 된다
    AL.elements = function () {
      var o = { v: VERSION, axis: AL.axis, sta0: sta0,
               plan: { len: pl.len, eE: pl.eE, eN: pl.eN, eh: pl.eh, els: pl.els.map(function (e) {
                 var o = { type: e.type, s0: e.s0, L: e.L, E: e.E, N: e.N, h: e.h, k0: e.k0, k1: e.k1 };
                 if (e.type === 'P') { o.R = e.R; o.X1 = e.X1; o.rev = e.rev; o.oE = e.oE; o.oN = e.oN; o.oh = e.oh; }
                 if (e.c) o.c = e.c;
                 return o; }), rep: pl.rep },
               prof: { V: pf.V, g: pf.g }, sl: d.sl, sr: d.sr };
      if (d.gl.length) o.gl = d.gl;
      if (!one) o.eq = G;
      return o;
    };
    return AL;
  }

  //  입력 → 선형
  //    axis  'NE' (X=북 · Y=동 — 측량 좌표, 기본)  또는  'EN' (X=동 · Y=북 — 수학 좌표)
  //    sta0  첫 점(BP)의 Station (m)
  //    ips   [{ x, y, R, A1, A2 }]   첫 줄 = BP, 끝 줄 = EP, 사이 = IP. R · A1 · A2 는 IP 에만 쓴다 (비우면 0)
  //          [{ x, y, R, R2, AE }]   난형 — 반경 R 에서 R2 로 가는 크로소이드 (매개변수 AE).  한 IP 에 A1 · Lc(R 원곡선 길이) · Lc2(R2 원곡선 길이) · A2 를 더 넣을 수 있다
  //          [{ x, y, R, R2, Lc }]   복합곡선 — 두 원이 바로 만난다. Lc(R 쪽) 나 Lc2(R2 쪽) 하나를 주면 다른 쪽이 남는 각을 받는다
  //          [{ x, y, R, X1 }]       3차 포물선 IP (철도) — X1 = 접선을 따라 잰 완화곡선 길이 (나가는 쪽이 다르면 X2 도).  X1 대신 { M, V [, Cmax, Cd] } 를 넣으면 캔트에서 잡는다
  //    rail  { coef, V, M, Cmax, Cd, Rmax }   철도 공통값 — IP 에 안 넣은 칸에 쓴다. M 을 넣으면 R 만 있는 IP 가 모두 3차 포물선 IP 가 된다
  //    vips  [{ sta, el, L }]        L = 종단곡선 길이 (비우면 꺾인 채). 첫 · 끝 VIP 의 L 은 쓰지 않는다
  //          [{ sta, el, L1, L2 }]   비대칭 종단곡선 — VIP 앞 길이 L1 · 뒤 길이 L2
  //    sl · sr  [{ sta, pct }]       왼쪽 · 오른쪽 편경사 (%). 중심에서 바깥으로 오르면 +
  //    gls   [{ sta, el }]           지반고
  //    eqs   [{ back, ahead }]       측점 단절 — Station back 인 자리부터 ahead 로 부른다.  vips · sl · sr · gls 의 줄에 seg(구간 번호)를 넣으면 겹치는 Station 을 가려 읽는다
  function build(input) {
    var a = (input && typeof input === 'object') ? input : {}, sta0 = num(a.sta0, 0), G = buildEq(a.eqs, sta0), g = G.length > 1 ? G : null;   // Station 으로 넣은 것들은 u 로 옮겨 둔다
    var pf = buildProf(a, g), sl = buildSuper(a.sl, g), sr = buildSuper(a.sr, g), gl = buildSuper(a.gls, g, 'el');
    return wrap({ axis: a.axis === 'EN' ? 'EN' : 'NE', sta0: sta0, plan: buildPlan(a), prof: pf, sl: sl, sr: sr, gl: gl, eq: G });
  }
  //  elements() 로 내보낸 요소표 → 선형 (다시 계산하지 않는다 — 읽기만)
  function fromElements(j) {
    j = (j && typeof j === 'object') ? j : {};
    var p = j.plan || {}, pl = { P: [], els: Array.isArray(p.els) ? p.els : [], rep: Array.isArray(p.rep) ? p.rep : [], len: num(p.len, 0), eE: num(p.eE, 0), eN: num(p.eN, 0), eh: num(p.eh, 0) };
    if (!pl.els.length) return build({});
    var f = j.prof || {}, sta0 = num(j.sta0, 0);
    return wrap({ axis: j.axis === 'EN' ? 'EN' : 'NE', sta0: sta0, plan: pl, prof: { V: Array.isArray(f.V) ? f.V : [], g: Array.isArray(f.g) ? f.g : [] }, sl: Array.isArray(j.sl) ? j.sl : [], sr: Array.isArray(j.sr) ? j.sr : [],
                  gl: Array.isArray(j.gl) ? j.gl : [], eq: Array.isArray(j.eq) && j.eq.length ? j.eq : [{ a: sta0, u: sta0 }] });
  }

  // ── 여러 선형 (확폭 · 연결로) ────────────────────────────────────────────
  //  기준 선형 ref 와 딸린 선형 sub.  sub 위의 점의 자리는 sub 의 평면에서, 높이는 mode 로 정한다 :
  //    'ref'     기준 선형의 계획고 · 편경사만 쓴다 — 그 점에서 기준 선형에 수선을 내려, 기준 계획고 + 기준 편경사 × 수직 거리
  //    'refEl'   딸린 선형 중심의 높이는 위와 같이 기준 선형에서, 중심에서 옆으로는 딸린 선형의 편경사
  //    'sub'     딸린 선형의 계획고 · 편경사를 그대로 쓴다
  function onRef(ref, sub, mode) {
    mode = mode === 'sub' || mode === 'refEl' ? mode : 'ref';
    var W = { ref: ref, sub: sub, mode: mode };
    W.point = function (sta, offset, dy, k) {
      var p = sub.point(sta, offset, 0, k), c, f;
      if (mode === 'ref') { f = ref.locate(p.X, p.Y); p.el = f.el; p.refSta = f.sta; p.refOffset = f.offset; }
      else if (mode === 'refEl') { c = sub.at(sta, k); f = ref.locate(c.X, c.Y); p.el = f.el + (p.offset < 0 ? -c.sl * p.offset : c.sr * p.offset); p.refSta = f.sta; p.refOffset = f.offset; }
      p.el += num(dy, 0);
      return p;
    };
    W.at = function (sta, k) { var c = sub.at(sta, k), p = W.point(sta, 0, 0, k); c.el = p.el; if (p.refSta != null) { c.refSta = p.refSta; c.refOffset = p.refOffset; } return c; };
    return W;
  }

  //  Station 을 「1+234.56」 꼴로
  function staText(s, dec) {
    s = num(s, 0); dec = dec == null ? 2 : dec;
    var neg = s < 0, v = Math.abs(s), k = Math.floor(v / 1000), m = v - k * 1000, t = m.toFixed(dec);
    if (parseFloat(t) >= 1000) { k += 1; t = (0).toFixed(dec); }
    return (neg ? '-' : '') + k + '+' + (parseFloat(t) < 100 ? (parseFloat(t) < 10 ? '00' : '0') : '') + t;
  }

  return { version: VERSION, build: build, fromElements: fromElements, onRef: onRef, staText: staText };
});
