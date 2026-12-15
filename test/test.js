//  node test/test.js
//  ① 식 자체가 맞는지 — 다른 길로 구한 값과 견준다 (닫힘 · 교과서 급수식 · 촘촘한 적분 · 세 점의 원 · 종단곡선 · 난형 · 3차 포물선)
//  ② 기준값(test/expected.json)과 같은지 — macroBIM 서버 엔진(PHP)이 같은 입력으로 낸 값이다
const MA = require('../macroalign.js'), cases = require('./cases.js'), fs = require('fs'), path = require('path');
let fail = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fail++; console.log('  ✗ ' + msg); } };
const E = v => v.toExponential(1), numOf = v => parseFloat(String(v).replace(/,/g, ''));

// ── 닫힘 : 선형의 끝이 넣은 EP 좌표에 닿는가 (곡선이 겹친 선형은 닿지 않는다 — over 로 알린다)
cases.forEach(c => { if (!c.a.ips) return; const A = MA.build(c.a), p = A.at(A.end), ep = c.a.ips[c.a.ips.length - 1], d = Math.hypot(p.X - numOf(ep.x), p.Y - numOf(ep.y)), over = A.ips().some(r => r.over);
  if (over) ok(d > 1e-3, c.name + ' : 겹친 선형인데 over 표시와 결과가 안 맞는다'); else ok(d < 1e-9, c.name + ' : 끝이 EP 에서 ' + E(d) + ' m 어긋난다'); });

// ── 대칭 크로소이드 : 접선길이 · 원곡선 길이 — 교과서 급수식
for (const [R, A_, IAdeg] of [[300, 150, 60], [500, 220, 35], [1000, 400, 20], [200, 120, 90]]) {
  const IA = IAdeg * Math.PI / 180, L = A_ * A_ / R, th = L / (2 * R);
  const xs = L * (1 - th * th / 10 + th ** 4 / 216 - th ** 6 / 9360), ys = L * (th / 3 - th ** 3 / 42 + th ** 5 / 1320 - th ** 7 / 75600);
  const p = ys - R * (1 - Math.cos(th)), k = xs - R * Math.sin(th), Ts = (R + p) * Math.tan(IA / 2) + k, Lc = R * (IA - 2 * th), T = 2000;
  const r = MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: T, y: 0, R: R, A1: A_, A2: A_ }, { x: T + T * Math.cos(IA), y: T * Math.sin(IA) }] }).ips()[0];
  ok(Math.abs(Ts - r.T1) < 2e-6 && Math.abs(Ts - r.T2) < 2e-6, 'R ' + R + ' A ' + A_ + ' : 접선길이 ' + r.T1 + ' ↔ 급수식 ' + Ts);
  ok(Math.abs(Lc - r.Lc) < 1e-9, 'R ' + R + ' A ' + A_ + ' : 원곡선 길이 ' + r.Lc + ' ↔ ' + Lc);
  ok(Math.abs(IAdeg - Math.abs(r.IA)) < 1e-9 && Math.abs(r.A1 - A_) < 1e-9, 'R ' + R + ' : 교각 · A 가 넣은 값과 다르다');
}

// ── 크로소이드 끝 좌표 : 24 칸 적분 ↔ 20 만 칸 (접선각 40° 까지 0.05 mm 안)
for (const [R, L, tol] of [[1000, 100, 1e-6], [300, 75, 1e-6], [200, 150, 2e-5], [150, 200, 5e-5]]) {
  const al = MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: 5000, y: 0, R: R, A1: Math.sqrt(R * L), A2: 0 }, { x: 5000, y: 9000 }] }), r = al.ips()[0], p = al.at(r.SC), q = al.at(r.TS);
  let m = 200000, sx = 0, sy = 0, h = L / m; for (let i = 0; i < m; i++) { const t = (i + 0.5) * h, a = t * t / (2 * R * L); sx += Math.cos(a) * h; sy += Math.sin(a) * h; }
  const d = Math.hypot(p.E - q.E - sx, p.N - q.N - sy); ok(d < tol, '크로소이드 R ' + R + ' L ' + L + ' : 적분 오차 ' + E(d) + ' m');
}

// ── 원곡선 구간의 세 점이 만드는 원 = R,  옆으로 뗀 점까지의 거리 = offset,  종단곡선
{ const A = MA.build(cases[4].a);
  A.ips().forEach(r => { if (!(r.Lc > 1)) return; const a = A.at(r.SC), b = A.at((r.SC + r.CS) / 2), d = A.at(r.CS);
    const la = Math.hypot(b.E - d.E, b.N - d.N), lb = Math.hypot(a.E - d.E, a.N - d.N), lc = Math.hypot(a.E - b.E, a.N - b.N), ar = Math.abs((b.E - a.E) * (d.N - a.N) - (d.E - a.E) * (b.N - a.N)) / 2;
    ok(Math.abs(la * lb * lc / (4 * ar) - r.R) < 1e-6, r.name + ' : 세 점의 원 ' + (la * lb * lc / (4 * ar)) + ' ↔ R ' + r.R); });
  let mx = 0; for (let s = A.sta0; s <= A.end; s += 37) for (const o of [-8.5, 3.25]) { const p = A.at(s), q = A.point(s, o); mx = Math.max(mx, Math.abs(Math.hypot(q.E - p.E, q.N - p.N) - Math.abs(o))); }
  ok(mx < 1e-9, '옆으로 뗀 거리의 차 ' + E(mx));
  A.vips().forEach(v => { if (!(v.L > 0)) return; const e = 1e-7, j = s => Math.abs(A.at(s - e).el - A.at(s + e).el), jg = s => Math.abs(A.at(s - e).g - A.at(s + e).g);
    ok(Math.max(j(v.BVC), j(v.EVC)) < 1e-7 && Math.max(jg(v.BVC), jg(v.EVC)) < 1e-9, v.name + ' : BVC · EVC 에서 높이나 경사가 끊긴다');
    ok(Math.abs((A.at(v.sta).el - v.el) - (v.g2 - v.g1) * v.L / 8) < 1e-9, v.name + ' : 가운데 처짐이 (g2−g1)·L/8 과 다르다'); });
  const p = A.at(13000), l = A.point(13000, -5), r = A.point(13000, 5);
  ok(Math.abs(l.el - (p.el + p.sl * 5)) < 1e-12 && Math.abs(r.el - (p.el + p.sr * 5)) < 1e-12, '편경사를 넣은 높이'); }

// ── 요소가 바뀌는 자리에서 좌표 · 방향이 이어지는가 (반경 없이 꺾인 IP 는 뺀다)
cases.forEach(c => { const A = MA.build(c.a), kink = A.ips().filter(r => !(r.R > 0)).map(r => r.TS); let mp = 0, mh = 0;
  A.plan.els.forEach(e => { const s = A.sta0 + e.s0; if (e.s0 <= 0 || kink.some(k => Math.abs(k - s) < 1e-6)) return; const a = A.at(s - 1e-7), b = A.at(s + 1e-7); mp = Math.max(mp, Math.hypot(a.E - b.E, a.N - b.N)); mh = Math.max(mh, Math.abs(Math.atan2(Math.sin(a.h - b.h), Math.cos(a.h - b.h)))); });
  ok(mp < 1e-6 && mh < 1e-8, c.name + ' : 요소 이음에서 끊긴다 (좌표 ' + E(mp) + ' · 방향 ' + E(mh) + ')'); });

// ── 요소표로 내보냈다가 다시 읽어도 같은 값
cases.forEach(c => { const A = MA.build(c.a), B = MA.fromElements(JSON.parse(JSON.stringify(A.elements()))); let mx = 0;
  for (let k = -3; k <= 43; k++) { const s = A.sta0 + A.length * k / 40, p = A.at(s), q = B.at(s); ['X', 'Y', 'az', 'el', 'g', 'sl', 'sr'].forEach(key => { mx = Math.max(mx, Math.abs(p[key] - q[key])); }); }
  ok(mx === 0, c.name + ' : 요소표로 읽은 값이 다르다 (' + E(mx) + ')'); });

// ── 난형 : 원(R1) – 난형 – 원(R2) 을 손으로 이어 놓고, 요소마다의 IP(시작 접선과 끝 접선이 만나는 점)를 넣었을 때 그 사슬이 그대로 나오는가
for (const [R1, R2, AE, a, b, sg] of [[400, 150, 180, 120, 90, 1], [160, 600, 140, 60, 150, -1], [1000, 1500, 570, 200, 100, 1]]) {
  const LE = AE * AE * Math.abs(1 / R1 - 1 / R2), kOf = t => sg * (1 / R1 + (1 / R2 - 1 / R1) * t / LE);
  const arc = (p, R, L) => { const h1 = p.h + sg * L / R; return { E: p.E + sg * R * (Math.sin(h1) - Math.sin(p.h)), N: p.N - sg * R * (Math.cos(h1) - Math.cos(p.h)), h: h1 }; };
  const egg = p => { let m = 400000, E = p.E, N = p.N, st = LE / m; for (let i = 0; i < m; i++) { const t = (i + 0.5) * st, h = p.h + sg * (t / R1 + (1 / R2 - 1 / R1) * t * t / (2 * LE)); E += Math.cos(h) * st; N += Math.sin(h) * st; } return { E, N, h: p.h + sg * LE * (1 / R1 + 1 / R2) / 2 }; };
  const X = (p, q) => { const t = ((q.E - p.E) * Math.sin(q.h) - (q.N - p.N) * Math.cos(q.h)) / (Math.cos(p.h) * Math.sin(q.h) - Math.sin(p.h) * Math.cos(q.h)); return { x: p.E + t * Math.cos(p.h), y: p.N + t * Math.sin(p.h) }; };
  const p0 = { E: 50, N: -20, h: 0.3 }, p1 = arc(p0, R1, a), p2 = egg(p1), p3 = arc(p2, R2, b), tail = 80, tag = '난형 R ' + R1 + ' → ' + R2;
  const mk = ae => MA.build({ axis: 'EN', ips: [{ x: p0.E - 40 * Math.cos(p0.h), y: p0.N - 40 * Math.sin(p0.h) }, Object.assign(X(p0, p1), { R: R1 }), Object.assign(X(p1, p2), { R: R1, R2: R2, AE: ae }), Object.assign(X(p2, p3), { R: R2 }), { x: p3.E + tail * Math.cos(p3.h), y: p3.N + tail * Math.sin(p3.h) }] });
  const A = mk(AE), r = A.ips(), e = A.at(A.end), ty = A.plan.els.filter(q => q.L > 1e-4).map(q => q.type).join('');   // 난형의 좌표는 24 칸 적분이라 이음에 0.01 mm 짜리 직선이 낄 수 있다
  ok(ty === 'LCECL', tag + ' : 요소가 ' + ty + ' (직선 · 원 · 난형 · 원 · 직선이어야 한다)');
  ok(r[1].egg && !r[1].mismatch && Math.abs(r[1].dIA) < 1e-6 && !r.some(q => q.over), tag + ' : 맞는 입력인데 안 맞는다고 한다 (dIA ' + r[1].dIA + ')');
  ok(Math.abs(r[1].LE - LE) < 1e-12 && Math.abs(A.length - (40 + a + LE + b + tail)) < 5e-5, tag + ' : 길이 ' + A.length + ' ↔ ' + (40 + a + LE + b + tail));
  ok(Math.hypot(e.E - (p3.E + tail * Math.cos(p3.h)), e.N - (p3.N + tail * Math.sin(p3.h))) < 5e-5, tag + ' : 끝이 EP 에 안 닿는다 (' + E(Math.hypot(e.E - (p3.E + tail * Math.cos(p3.h)), e.N - (p3.N + tail * Math.sin(p3.h)))) + ')');
  const q1 = A.at(r[1].TS + 1e-9), q2 = A.at(r[1].ST - 1e-9), m = A.at(40 + a + LE / 2);
  if (process.argv[2] === '-v') console.log(tag, '끝 ↔ EP', E(Math.hypot(e.E - (p3.E + tail * Math.cos(p3.h)), e.N - (p3.N + tail * Math.sin(p3.h)))), '난형 종점', E(Math.hypot(q2.E - p2.E, q2.N - p2.N)), '도는 각', (LE * (1 / R1 + 1 / R2) / 2 * 180 / Math.PI).toFixed(1) + '°');
  ok(Math.hypot(q1.E - p1.E, q1.N - p1.N) < 5e-5 && Math.hypot(q2.E - p2.E, q2.N - p2.N) < 5e-5, tag + ' : 난형의 시점 · 종점이 손으로 이은 자리와 다르다');
  ok(Math.abs(q1.k - sg / R1) < 1e-9 && Math.abs(q2.k - sg / R2) < 1e-9 && Math.abs(m.k - kOf(LE / 2)) < 1e-12, tag + ' : 난형 안의 곡률');
  // 안 맞는 입력 (AE 를 바꾼다) — 알리기만 한다. 원호를 채워 넣지 않고, 난형의 끝은 나가는 꺾은선에 접한다
  const B = mk(AE * 0.9), rb = B.ips()[1], LB = AE * AE * 0.81 * Math.abs(1 / R1 - 1 / R2), eb = B.at(rb.ST - 1e-9), i2 = X(p1, p2), i3 = X(p2, p3), ho = Math.atan2(i3.y - i2.y, i3.x - i2.x);
  ok(rb.mismatch && !rb.over && Math.abs(rb.dIA) > 0.01 && Math.abs(rb.LE - LB) < 1e-9, tag + ' : 안 맞는 입력인데 알리지 않는다');
  ok(B.plan.els.filter(q => q.type === 'C').length === 2 && B.plan.els.filter(q => q.type === 'E').length === 1, tag + ' : 안 맞는 입력에 원호를 더 넣었다');
  ok(Math.abs(Math.sin(eb.h - ho)) < 1e-9 && Math.abs((eb.E - i2.x) * Math.sin(ho) - (eb.N - i2.y) * Math.cos(ho)) < 1e-6, tag + ' : 안 맞는 입력에서 난형의 끝이 나가는 꺾은선에 접하지 않는다');
}

// ── 3차 포물선 (철도) : 직선 · 포물선 · 원 · 포물선 · 직선
for (const [R, X1, IAdeg, sg] of [[500, 191.16, 50.7, -1], [600, 120, 35, 1], [1200, 90, 12, 1], [300, 60, 80, -1]]) {
  const IA = IAdeg * Math.PI / 180, T = 1500, tag = '3차 포물선 R ' + R + ' X1 ' + X1;
  const A = MA.build({ axis: 'EN', sta0: 200, ips: [{ x: 0, y: 0 }, { x: T, y: 0, R: R, X1: X1 }, { x: T + T * Math.cos(sg * IA), y: T * Math.sin(sg * IA) }] }), r = A.ips()[0], e = A.at(A.end);
  const tau = Math.atan(X1 / (2 * R)), Lp = X1 + X1 ** 3 / (40 * R * R);
  ok(A.plan.els.map(q => q.type).join('') === 'LPCPL' && r.cubic && !r.cut && !r.over, tag + ' : 요소가 ' + A.plan.els.map(q => q.type).join(''));
  ok(Math.hypot(e.E - (T + T * Math.cos(sg * IA)), e.N - T * Math.sin(sg * IA)) < 1e-9, tag + ' : 끝이 EP 에 안 닿는다 (접선길이)');
  ok(Math.abs(r.L1 - Lp) < 1e-12 && Math.abs(r.Lc - R * (IA - 2 * tau)) < 1e-9 && Math.abs(r.SC - r.TS - Lp) < 1e-9 && Math.abs(r.ST - r.CS - Lp) < 1e-9, tag + ' : 완화곡선 · 원곡선의 길이');
  const sp = A.at(r.TS), pc = A.at(r.SC - 1e-9), x0 = T - r.T1;
  ok(Math.abs(sp.E - x0) < 1e-9 && Math.abs(sp.N) < 1e-9 && Math.abs(pc.E - x0 - X1) < 1e-8 && Math.abs(pc.N - sg * X1 * X1 / (6 * R)) < 1e-8 && Math.abs(pc.h - sg * tau) < 1e-9, tag + ' : PC 가 (X1, X1²/6R) · 접선각 atan(X1/2R) 이 아니다');
  let my = 0, ms = 0, mh = 0; for (let k = 1; k < 20; k++) { const l = Lp * k / 20, p = A.at(r.TS + l), x = p.E - x0; my = Math.max(my, Math.abs(p.N - sg * x ** 3 / (6 * R * X1))); ms = Math.max(ms, Math.abs(l - (x + x ** 5 / (40 * R * R * X1 * X1)))); mh = Math.max(mh, Math.abs(Math.tan(p.h) - sg * x * x / (2 * R * X1))); }
  ok(my < 1e-9 && ms < 1e-9 && mh < 1e-12, tag + ' : 포물선 안의 점 (y ' + E(my) + ' · 길이 ' + E(ms) + ' · 방향 ' + E(mh) + ')');
  // 나가는 포물선은 들어가는 포물선을 IP 의 이등분선에 비춘 것이다
  let mm = 0; const bx = Math.cos((Math.PI + sg * IA) / 2), by = Math.sin((Math.PI + sg * IA) / 2); for (let k = 0; k <= 20; k++) { const l = Lp * k / 20, p = A.at(r.TS + l), q = A.at(r.ST - l), dx = p.E - T, dy = p.N, d = 2 * (dx * bx + dy * by); mm = Math.max(mm, Math.hypot(T + d * bx - dx - q.E, d * by - dy - q.N)); }
  ok(mm < 1e-8, tag + ' : 들어가는 쪽과 나가는 쪽이 대칭이 아니다 (' + E(mm) + ')');
  const a = A.at(r.SC), b = A.at((r.SC + r.CS) / 2), d = A.at(r.CS), la = Math.hypot(b.E - d.E, b.N - d.N), lb = Math.hypot(a.E - d.E, a.N - d.N), lc = Math.hypot(a.E - b.E, a.N - b.N), ar = Math.abs((b.E - a.E) * (d.N - a.N) - (d.E - a.E) * (b.N - a.N)) / 2;
  ok(Math.abs(la * lb * lc / (4 * ar) - R) < 1e-6, tag + ' : 원곡선 세 점의 원 ' + (la * lb * lc / (4 * ar)));
  let mp = 0, mj = 0; [r.TS, r.SC, r.CS, r.ST].forEach(s => { const u = A.at(s - 1e-7), v = A.at(s + 1e-7); mp = Math.max(mp, Math.hypot(u.E - v.E, u.N - v.N)); mj = Math.max(mj, Math.abs(Math.sin(u.h - v.h))); });
  ok(mp < 1e-6 && mj < 1e-8, tag + ' : 요소 이음에서 끊긴다 (좌표 ' + E(mp) + ' · 방향 ' + E(mj) + ')');
  const B = MA.fromElements(JSON.parse(JSON.stringify(A.elements()))); let mx = 0; for (let k = -2; k <= 42; k++) { const s = A.sta0 + A.length * k / 40, p = A.at(s), q = B.at(s); mx = Math.max(mx, Math.abs(p.X - q.X), Math.abs(p.Y - q.Y), Math.abs(p.az - q.az)); }
  ok(mx === 0, tag + ' : 요소표로 읽은 값이 다르다');
}
// ── 3차 포물선 : 들어가는 쪽 · 나가는 쪽 길이가 다를 때 (X1 ≠ X2) — 끝이 EP 에 닿는가, 양쪽 끝이 제 식대로인가
for (const [R, X1, X2, IAdeg, sg] of [[500, 191.16, 90, 50.7, -1], [600, 60, 150, 35, 1], [400, 0, 120, 40, 1], [800, 100, 0, 25, -1]]) {
  const IA = IAdeg * Math.PI / 180, T = 1500, tag = '3차 포물선 R ' + R + ' X1 ' + X1 + ' X2 ' + X2, ex = T + T * Math.cos(sg * IA), ey = T * Math.sin(sg * IA);
  const A = MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: T, y: 0, R: R, X1: X1 || 1e-9, X2: X2 }, { x: ex, y: ey }] }), r = A.ips()[0], e = A.at(A.end), t1 = Math.atan(X1 / (2 * R)), t2 = Math.atan(X2 / (2 * R));
  ok(Math.hypot(e.E - ex, e.N - ey) < 1e-9 && !r.cut && !r.over, tag + ' : 끝이 EP 에 안 닿는다 (' + E(Math.hypot(e.E - ex, e.N - ey)) + ')');
  ok(Math.abs(r.Lc - R * (IA - t1 - t2)) < 1e-9 && Math.abs(r.L1 - (X1 ? X1 + X1 ** 3 / (40 * R * R) : 0)) < 1e-9 && Math.abs(r.L2 - (X2 ? X2 + X2 ** 3 / (40 * R * R) : 0)) < 1e-9, tag + ' : 길이');
  const pc = A.at(r.SC - 1e-9), cp = A.at(r.CS + 1e-9), ps = A.at(r.ST), ux = Math.cos(sg * IA), uy = Math.sin(sg * IA), bx = ps.E - cp.E, by = ps.N - cp.N;   // 나가는 쪽 : PS 에서 거꾸로 X2, 옆으로 X2²/6R
  ok(Math.abs(pc.E - (T - r.T1) - X1) < 1e-8 && Math.abs(pc.N - sg * X1 * X1 / (6 * R)) < 1e-8 && Math.abs(pc.h - sg * t1) < 1e-9, tag + ' : 들어가는 쪽 끝');
  ok(Math.abs(bx * ux + by * uy - X2) < 1e-8 && Math.abs(-bx * uy + by * ux + sg * X2 * X2 / (6 * R)) < 1e-8 && Math.abs(Math.sin(cp.h - (sg * IA - sg * t2))) < 1e-9 && Math.abs(Math.hypot(ps.E - T, ps.N) - r.T2) < 1e-9, tag + ' : 나가는 쪽 끝');
  let mp = 0, mj = 0; [r.TS, r.SC, r.CS, r.ST].forEach(s => { const u = A.at(s - 1e-7), v = A.at(s + 1e-7); mp = Math.max(mp, Math.hypot(u.E - v.E, u.N - v.N)); mj = Math.max(mj, Math.abs(Math.sin(u.h - v.h))); });
  ok(mp < 1e-6 && mj < 1e-8, tag + ' : 요소 이음에서 끊긴다');
}

{ // 캔트에서 X1 을 잡는다 : C = 11.8·V²/R (mm),  X1 = M × C.   Cmax 를 넣으면 그보다 크지 않게.   교각보다 길면 줄인다
  const mk = o => MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, Object.assign({ x: 1500, y: 0, R: 500 }, o), { x: 2500, y: 1200 }] }).ips()[0];
  const a = mk({ M: 1000, V: 90 }), b = mk({ M: 1000, V: 90, Cmax: 160 }), c = mk({ M: 600, V: 90, Cd: 31.16 }), d = mk({ X1: 191.16 }), z = mk({ X1: 900 });
  ok(Math.abs(a.cant - 191.16) < 1e-9 && Math.abs(a.X1 - 191.16) < 1e-9 && Math.abs(a.T1 - d.T1) < 1e-12, '캔트에서 잡은 X1 ' + a.X1 + ' (191.16 이어야 한다)');
  ok(Math.abs(b.X1 - 160) < 1e-9 && Math.abs(c.X1 - 96) < 1e-9, 'Cmax · Cd 를 넣었을 때의 X1 ' + b.X1 + ' · ' + c.X1);
  ok(z.cut && z.Lc < 1e-9 && Math.abs(z.X1 - 2 * 500 * Math.tan(Math.abs(z.IA) * Math.PI / 360)) < 1e-9, '교각보다 긴 완화곡선을 줄여 넣지 않았다');
}

// ── 비대칭 종단곡선 : BVC · VIP · EVC 에서 높이 · 경사가 이어지는가,  VIP 자리의 높이 · 경사,  L1 = L2 면 대칭과 같은가
for (const [L1, L2, e0, e1, e2] of [[80, 160, 50, 41, 49], [200, 60, 10, 22, 15], [30, 30.5, 0, 3, 3.2]]) {
  const mk = v => MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: 1200, y: 0 }], vips: [{ sta: 0, el: e0 }, Object.assign({ sta: 400, el: e1 }, v), { sta: 1000, el: e2 }] });
  const A = mk({ L1, L2 }), v = A.vips()[1], g1 = (e1 - e0) / 400, g2 = (e2 - e1) / 600, tag = '비대칭 종단곡선 ' + L1 + ' + ' + L2, d = 1e-7;
  ok(Math.abs(v.BVC - (400 - L1)) < 1e-12 && Math.abs(v.EVC - (400 + L2)) < 1e-12 && v.L === L1 + L2 && v.L1 === L1 && v.L2 === L2, tag + ' : BVC · EVC');
  let mj = 0, mg = 0; [v.BVC, 400, v.EVC].forEach(s => { mj = Math.max(mj, Math.abs(A.at(s - d).el - A.at(s + d).el)); mg = Math.max(mg, Math.abs(A.at(s - d).g - A.at(s + d).g)); });
  ok(mj < 1e-7 && mg < 1e-8, tag + ' : 높이나 경사가 끊긴다 (' + E(mj) + ' · ' + E(mg) + ')');
  ok(Math.abs(A.at(v.BVC).el - (e1 - g1 * L1)) < 1e-12 && Math.abs(A.at(v.EVC).el - (e1 + g2 * L2)) < 1e-12 && Math.abs(A.at(v.BVC).g - g1) < 1e-15 && Math.abs(A.at(v.EVC).g - g2) < 1e-15, tag + ' : BVC · EVC 의 높이 · 경사가 접선과 다르다');
  ok(Math.abs(A.at(400).el - e1 - (g2 - g1) * L1 * L2 / (2 * (L1 + L2))) < 1e-12 && Math.abs(A.at(400).g - (g1 * L1 + g2 * L2) / (L1 + L2)) < 1e-12, tag + ' : VIP 자리의 높이 · 경사');
  let mc = 0; for (const [a, b] of [[v.BVC, 400], [400, v.EVC]]) for (let k = 1; k < 9; k++) { const s = a + (b - a) * k / 9, h = (b - a) / 20; mc = Math.max(mc, Math.abs((A.at(s + h).g - A.at(s).g) - (A.at(s).g - A.at(s - h).g))); }
  ok(mc < 1e-12, tag + ' : 구간 안에서 경사가 곧게 변하지 않는다');
  const B = MA.fromElements(JSON.parse(JSON.stringify(A.elements()))); let mx = 0; for (let s = -50; s <= 1250; s += 12.5) mx = Math.max(mx, Math.abs(A.at(s).el - B.at(s).el), Math.abs(A.at(s).g - B.at(s).g));
  ok(mx === 0, tag + ' : 요소표로 읽은 값이 다르다');
}
{ const mk = v => MA.build({ axis: 'EN', ips: [{ x: 0, y: 0 }, { x: 1200, y: 0 }], vips: [{ sta: 0, el: 50 }, Object.assign({ sta: 400, el: 41 }, v), { sta: 1000, el: 49 }] });
  const S = mk({ L: 240 }), same = (A, t) => { let mx = 0; for (let s = 0; s <= 1000; s += 7) mx = Math.max(mx, Math.abs(A.at(s).el - S.at(s).el), Math.abs(A.at(s).g - S.at(s).g)); ok(mx === 0, t + ' (' + E(mx) + ')'); };
  same(mk({ L1: 120, L2: 120 }), 'L1 = L2 = 120 이 L 240 과 다르다'); same(mk({ L1: 120 }), 'L1 만 넣은 것(다른 쪽도 같은 값)이 L 240 과 다르다');
  const h = mk({ L: 240, L1: 80 }).vips()[1]; ok(h.L1 === 80 && h.L2 === 160 && h.BVC === 320 && h.EVC === 560, 'L 240 · L1 80 → L2 160'); }

// ── 한 IP 에 요소 여럿 : 크로소이드 A1 – 원 R – 난형 – 원 R2 – 크로소이드 A2.  IP = 첫 접선과 끝 접선이 만나는 점
for (const [R1, R2, AE, A1, A2, a, b, sg] of [[400, 150, 180, 160, 90, 120, 90, 1], [160, 600, 140, 80, 200, 60, 150, -1], [500, 250, 0, 0, 0, 180, 140, 1], [300, 700, 0, 120, 0, 90, 200, -1]]) {
  const N = 200000, run = (p, L, k0, k1) => { let E = p.E, Nn = p.N, st = L / N; if (L > 0) for (let i = 0; i < N; i++) { const t = (i + 0.5) * st, h = p.h + sg * (k0 * t + (k1 - k0) * t * t / (2 * L)); E += Math.cos(h) * st; Nn += Math.sin(h) * st; } return { E, N: Nn, h: p.h + sg * L * (k0 + k1) / 2 }; };
  const LE = AE * AE * Math.abs(1 / R1 - 1 / R2), La = A1 * A1 / R1, Lb = A2 * A2 / R2, p0 = { E: 10, N: 20, h: -0.4 }, pe = [[La, 0, 1 / R1], [a, 1 / R1, 1 / R1], [LE, 1 / R1, 1 / R2], [b, 1 / R2, 1 / R2], [Lb, 1 / R2, 0]].reduce((p, c) => run(p, c[0], c[1], c[2]), p0);
  const t = ((pe.E - p0.E) * Math.sin(pe.h) - (pe.N - p0.N) * Math.cos(pe.h)) / (Math.cos(p0.h) * Math.sin(pe.h) - Math.sin(p0.h) * Math.cos(pe.h)), ip = { x: p0.E + t * Math.cos(p0.h), y: p0.N + t * Math.sin(p0.h) }, tail = 70, lead = 50, tot = lead + La + a + LE + b + Lb + tail;
  const mk = o => MA.build({ axis: 'EN', ips: [{ x: p0.E - lead * Math.cos(p0.h), y: p0.N - lead * Math.sin(p0.h) }, Object.assign({ R: R1, R2: R2, AE: AE, A1: A1, A2: A2 }, ip, o), { x: pe.E + tail * Math.cos(pe.h), y: pe.N + tail * Math.sin(pe.h) }] });
  const tag = '한 IP ' + (A1 ? 'A1 ' : '') + 'R ' + R1 + (AE ? ' 난형 ' : ' ') + 'R ' + R2 + (A2 ? ' A2' : '');
  for (const [o, nm] of [[{ Lc: a }, 'Lc 만'], [{ Lc2: b }, 'Lc2 만'], [{ Lc: a, Lc2: b }, '둘 다']]) {
    const A = mk(o), r = A.ips()[0], e = A.at(A.end);
    ok(!r.mismatch && !r.over && Math.abs(r.Lc - a) < 2e-5 && Math.abs(r.Lc2 - b) < 2e-5 && Math.abs(A.length - tot) < 1e-4, tag + ' (' + nm + ') : 원곡선 길이 ' + r.Lc + ' · ' + r.Lc2 + ' ↔ ' + a + ' · ' + b);
    ok(Math.hypot(e.E - (pe.E + tail * Math.cos(pe.h)), e.N - (pe.N + tail * Math.sin(pe.h))) < 5e-5 && Math.abs(r.T1 - t) < 5e-5, tag + ' (' + nm + ') : 끝이 EP 에 안 닿는다');
    ok(r.compound && r.egg === (AE > 0) && Math.abs(r.A1 - A1) < 1e-9 && Math.abs(r.A2 - A2) < 1e-9 && Math.abs(r.ES - r.SC - a) < 2e-5 && Math.abs(r.EE - r.ES - LE) < 1e-9, tag + ' (' + nm + ') : 제원');
  }
  const B = mk({ Lc: a, Lc2: b * 0.8 }), rb = B.ips()[0]; ok(rb.mismatch && Math.abs(rb.Lc2 - b * 0.8) < 1e-12 && B.plan.els.filter(q => q.type === 'C').length === 2, tag + ' : 안 맞는 입력 (Lc · Lc2 를 다 줬는데 각이 모자란다) 을 알리지 않거나 원호를 더 넣었다');
  if (!AE && !A1 && !A2) { const D1 = a / R1, D2 = b / R2, D = D1 + D2, r = mk({ Lc: a }).ips()[0];   // 교과서의 복합곡선 접선길이
    ok(Math.abs(r.T1 - (R2 - R1 * Math.cos(D) + (R1 - R2) * Math.cos(D2)) / Math.sin(D)) < 1e-9 && Math.abs(r.T2 - (R1 - R2 * Math.cos(D) - (R1 - R2) * Math.cos(D1)) / Math.sin(D)) < 1e-9, tag + ' : 복합곡선의 접선길이가 교과서 식과 다르다'); }
}

// ── 철도 공통값(rail) · 캔트
{ const ips = [{ x: 0, y: 0 }, { x: 1500, y: 0, R: 500 }, { x: 2500, y: 1200, R: 3000 }, { x: 4000, y: 1300, R: 400, A1: 150, A2: 150 }, { x: 5000, y: 2500 }];
  const A = MA.build({ axis: 'EN', rail: { M: 1000, V: 90, Rmax: 2000 }, ips }), r = A.ips();
  ok(r[0].cubic && Math.abs(r[0].X1 - 191.16) < 1e-9 && !r[1].cubic && r[1].noTrans && r[1].Lc > 0 && !r[2].cubic && Math.abs(r[2].A1 - 150) < 1e-9, 'rail 공통값 : R 만 있는 IP 는 3차 포물선, Rmax 를 넘으면 원곡선만, A1 · A2 가 있으면 크로소이드');
  const c = s => A.at(s).cant, mid = A.at(r[0].TS + r[0].L1 / 2), x = Math.hypot(mid.E - A.at(r[0].TS).E, mid.N - A.at(r[0].TS).N);
  ok(c(r[0].TS - 1) === 0 && Math.abs(c(r[0].SC + 1) - 191.16) < 1e-9 && Math.abs(c((r[0].SC + r[0].CS) / 2) - 191.16) < 1e-9 && c(r[0].ST + 1) === 0 && Math.abs(c(r[0].SC - 1e-9) - 191.16) < 1e-6 && Math.abs(c(r[0].CS + 1e-9) - 191.16) < 1e-6, '캔트 : 원곡선에서 C, 직선에서 0');
  ok(Math.abs(mid.cant - 191.16 * (mid.E - A.at(r[0].TS).E) / 191.16) < 1e-9 && x > 0, '캔트 : 완화곡선 안에서 x 에 비례하지 않는다');
  const B = MA.build({ axis: 'EN', rail: { M: 600, V: 90, coef: 8, Cmax: 100, Cd: 20 }, ips: [ips[0], { x: 1500, y: 0, R: 500 }, { x: 2500, y: 1200, R: 800, V: 120, Cmax: 0, Cd: 0, M: 1000 }, ips[4]] }).ips();
  ok(Math.abs(B[0].cant - 100) < 1e-9 && Math.abs(B[0].X1 - 60) < 1e-9 && Math.abs(B[1].cant - 144) < 1e-9 && Math.abs(B[1].X1 - 144) < 1e-9, 'rail : coef · Cmax · Cd 와 IP 에 따로 넣은 값 (' + B[0].cant + ' · ' + B[1].cant + ')');
  const C = MA.build({ axis: 'EN', ips: [ips[0], { x: 1500, y: 0, R: 500, X1: 120, M: 800 }, ips[4]] }).ips()[0]; ok(Math.abs(C.cant - 150) < 1e-9, 'X1 을 바로 넣고 M 이 있으면 캔트 = X1 / M'); }

// ── 좌표 → Station (수선의 발) · 거리와 각으로 찾는 점
cases.concat([{ name: '3차 포물선 · 난형', a: { axis: 'NE', sta0: 300, ips: [{ x: 0, y: 0 }, { x: 600, y: 0, R: 500, M: 1000, V: 90 }, { x: 1100, y: 500, R: 400 }, { x: 1900, y: 400, R: 300, A1: 120, A2: 100 }, { x: 2300, y: 900 }], vips: [{ sta: 300, el: 10 }, { sta: 900, el: 25, L1: 100, L2: 180 }, { sta: 2400, el: 5 }], sl: [{ sta: 300, pct: -2 }, { sta: 1500, pct: 5 }], sr: [{ sta: 300, pct: -2 }, { sta: 1500, pct: -5 }] } }]).forEach(c => {
  if (!c.a.ips) return; const A = MA.build(c.a); if (A.ips().some(r => r.over || !(r.R > 0))) return;     // 겹친 선형 · 꺾인 선형은 수선의 발이 하나로 정해지지 않는다
  let ms = 0, mo = 0, me = 0, bad = 0, mq = 0;
  for (let k = 0; k <= 60; k++) for (const o of [-12, 0, 4.5, 30]) { const s = A.sta0 + A.length * (k / 60 * 1.1 - 0.05), p = A.point(s, o), f = A.locate(p.X, p.Y); if (!f.found) bad++; ms = Math.max(ms, Math.abs(f.sta - s)); mo = Math.max(mo, Math.abs(f.offset - o)); me = Math.max(me, Math.abs(f.el - p.el));
    for (const ang of [60, 115]) { const q = A.polar(s, o || 7, ang), g = A.locate(q.X, q.Y, ang), h = A.locate(q.X, q.Y); mq = Math.max(mq, Math.abs(g.sta - s), Math.abs(Math.abs(g.offset) - Math.abs(o || 7)), Math.abs(q.sta - h.sta), Math.abs(q.el - h.el)); } }
  ok(!bad && ms < 1e-7 && mo < 1e-7 && me < 1e-8, c.name + ' : 옆으로 뗀 점에서 Station 을 되찾지 못한다 (Station ' + E(ms) + ' · 거리 ' + E(mo) + ' · 높이 ' + E(me) + ')');
  ok(mq < 1e-6, c.name + ' : 각을 주고 찾은 Station 이 다르다 (' + E(mq) + ')'); });

// ── 측점 단절 · 지반고
{ const base = { axis: 'EN', sta0: 500, ips: [{ x: 0, y: 0 }, { x: 600, y: 0, R: 300, A1: 150, A2: 150 }, { x: 900, y: 700 }], vips: [{ sta: 500, el: 10 }, { sta: 900, el: 22, L: 200 }, { sta: 1700, el: 14 }], sl: [{ sta: 500, pct: -2 }, { sta: 900, pct: 6 }, { sta: 1600, pct: 3 }], sr: [{ sta: 500, pct: -2 }, { sta: 900, pct: -6 }], gls: [{ sta: 500, el: 5 }, { sta: 1000, el: 9 }, { sta: 1500, el: 4 }] };
  const A = MA.build(base), g = A.at(750);
  ok(Math.abs(g.gl - 7) < 1e-12 && A.at(100).gl === 5 && A.at(9000).gl === 4 && MA.build({}).at(0).gl === null && g.seg === 0 && g.dist === 250, '지반고 · dist');
  for (const [back, ahead, nm] of [[1020, 1000, '겹침'], [1020, 1100, '건너뜀']]) {
    const sh = ahead - back, mv = s => s > back ? s + sh : s, B = MA.build(Object.assign({}, base, { eqs: [{ back, ahead }], vips: base.vips.map(v => ({ sta: mv(v.sta), el: v.el, L: v.L })), sl: base.sl.map(v => ({ sta: mv(v.sta), pct: v.pct })), sr: base.sr, gls: base.gls.map(v => ({ sta: mv(v.sta), el: v.el })) }));
    let mx = 0; for (let d = 0; d <= A.length; d += 13.7) { const s = A.sta0 + d, p = A.at(s), q = d > 520 ? B.at(s + sh, 1) : B.at(s, 0); mx = Math.max(mx, Math.abs(p.X - q.X), Math.abs(p.Y - q.Y), Math.abs(p.el - q.el), Math.abs(p.g - q.g), Math.abs(p.sl - q.sl), Math.abs(p.gl - q.gl), Math.abs(p.dist - q.dist)); }
    ok(mx < 1e-9, '측점 단절(' + nm + ') : 같은 자리의 값이 단절 없는 선형과 다르다 (' + E(mx) + ')');
    const br = B.breaks()[0], t = B.table(980, ahead + 40, 20).map(p => p.sta + ':' + p.seg).join(' ');
    ok(br.back === back && br.ahead === ahead && br.dist === 520 && Math.abs(B.end - (A.end + sh)) < 1e-9 && Math.abs(B.ips()[0].ST - (A.ips()[0].ST + sh)) < 1e-9 && B.vips()[2].sta === 1700 + sh && Math.abs(B.vips()[1].EVC - 1000) < 1e-9, '측점 단절(' + nm + ') : 끝 Station · 곡선 종점 · VIP');
    ok(t === (sh < 0 ? '980:0 1000:0 1020:0 1000:1 1020:1 1040:1' : '980:0 1000:0 1020:0 1100:1 1120:1 1140:1'), '측점 단절(' + nm + ') : 표의 Station ' + t);
    ok(sh < 0 ? (B.at(1010).dist === 510 && B.at(1010, 1).dist === 530) : (B.at(1050).dist === 520 && B.at(1050).seg === 1), '측점 단절(' + nm + ') : 겹치는 · 없는 Station 읽기');
    const C = MA.fromElements(JSON.parse(JSON.stringify(B.elements()))); let my = 0; B.table().forEach(p => { const q = C.at(p.sta, p.seg); my = Math.max(my, Math.abs(p.X - q.X), Math.abs(p.el - q.el), Math.abs(p.gl - q.gl)); });
    ok(my === 0 && C.breaks()[0].ahead === ahead, '측점 단절(' + nm + ') : 요소표로 읽은 값이 다르다');
    const f = B.locate(B.at(1200 + sh, 1).X, B.at(1200 + sh, 1).Y); ok(Math.abs(f.sta - (1200 + sh)) < 1e-7 && f.seg === 1, '측점 단절(' + nm + ') : 좌표에서 찾은 Station'); } }

// ── 여러 선형 : 기준 선형과 나란한 딸린 선형 (오른쪽 6 m) — 높이를 기준 선형에서 받는다
{ const main = MA.build({ axis: 'EN', sta0: 0, ips: [{ x: 0, y: 0 }, { x: 800, y: 0, R: 400, A1: 150, A2: 150 }, { x: 1200, y: 700 }], vips: [{ sta: 0, el: 30 }, { sta: 700, el: 44, L: 300 }, { sta: 1700, el: 38 }], sl: [{ sta: 0, pct: -2 }, { sta: 700, pct: -5 }], sr: [{ sta: 0, pct: -2 }, { sta: 700, pct: 5 }] });
  const rp = [0, 300, 500, 650, 800, 1000, 1500].map(s => main.point(s, 6)), ramp = MA.build({ axis: 'EN', sta0: 1000, ips: [{ x: rp[0].X, y: rp[0].Y }, { x: rp[2].X, y: rp[2].Y }], vips: [{ sta: 1000, el: 0 }, { sta: 1500, el: 5 }], sl: [{ sta: 1000, pct: -3 }], sr: [{ sta: 1000, pct: -4 }] });
  const W = MA.onRef(main, ramp, 'ref'), V = MA.onRef(main, ramp, 'refEl'), U = MA.onRef(main, ramp, 'sub'); let mx = 0;
  for (const s of [1000, 1123.4, 1300, 1499]) for (const o of [-2, 0, 3]) { const d = s - 1000, p = W.point(s, o), q = V.point(s, o), u = U.point(s, o), c = main.at(d);
    mx = Math.max(mx, Math.abs(p.el - main.point(d, 6 + o).el), Math.abs(p.refSta - d), Math.abs(p.refOffset - (6 + o)), Math.abs(q.el - (main.point(d, 6).el + (o < 0 ? 0.03 * o : -0.04 * o))), Math.abs(u.el - ramp.point(s, o).el), Math.abs(W.at(s).el - main.point(d, 6).el)); }
  ok(mx < 1e-7, '여러 선형 : 딸린 선형의 높이 (' + E(mx) + ')'); }

// ── 예제 (examples/samples.js) : 다 만들어지고, 일부러 낸 알림만 나고, 끝이 EP 에 닿는다
{ const SM = require('../examples/samples.js'), ids = {};
  SM.forEach(s => { const A = MA.build(s.input), got = {}, P = A.plan.P, ep = P[P.length - 1], e = A.at(A.end);
    A.ips().forEach(r => { const fl = ['cut', 'over', 'mismatch'].filter(k => r[k]); if (fl.length) got[r.name] = fl; });
    ok(!ids[s.id] && s.title && s.note && s.group, '예제 ' + s.id + ' : 이름 · 제목 · 설명'); ids[s.id] = 1;
    ok(JSON.stringify(got) === JSON.stringify(s.flags || {}), '예제 ' + s.id + ' : 알림 ' + JSON.stringify(got) + ' ↔ 적어 둔 것 ' + JSON.stringify(s.flags || {}));
    const miss = Math.hypot(e.E - ep.E, e.N - ep.N), over = Object.keys(got).some(k => got[k].indexOf('over') >= 0);
    ok(A.length > 0 && (over ? miss > 1 : miss < 1e-4), '예제 ' + s.id + ' : 끝이 EP 에서 ' + E(miss));
    ok(A.table().every(p => [p.X, p.Y, p.az, p.el, p.sl, p.sr].every(isFinite)), '예제 ' + s.id + ' : 표에 숫자가 아닌 것');
    if (s.sub) { const B = MA.build(s.subInput), o = MA.onRef(A, B, s.mode), q = o.at(B.sta0 + B.length / 2); ok([q.X, q.el, q.refSta, q.refOffset].every(isFinite) && o.mode === s.mode, '예제 ' + s.id + ' : 딸린 선형'); } });
  const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'examples', 'build.js'), '--check'], { encoding: 'utf8' });
  ok(r.status === 0, '예제 그림 · 설명서 : ' + String(r.stdout).trim()); }

// ── 기준값
const stasOf = A => { const st = []; for (let k = -2; k <= 22; k++) st.push(A.sta0 + A.length * k / 20); A.ips().forEach(r => st.push(r.TS, r.SC, r.CS, r.ST)); A.vips().forEach(v => st.push(v.BVC, v.sta, v.EVC)); return st; };
const file = path.join(__dirname, 'expected.json');
if (process.argv[2] === '--stations') { process.stdout.write(JSON.stringify(cases.map(c => ({ name: c.name, a: c.a, stas: stasOf(MA.build(c.a)) })))); process.exit(0); }
const exp = JSON.parse(fs.readFileSync(file, 'utf8')); let mxAll = 0, pts = 0;
cases.forEach((c, i) => { const A = MA.build(c.a), st = stasOf(A), ref = exp[i]; ok(ref && ref.name === c.name && ref.pts.length === st.length, c.name + ' : 기준값의 점 수가 다르다'); if (!ref) return;
  ok(Math.abs(ref.len - A.length) < 1e-9, c.name + ' : 선형 길이 ' + A.length + ' ↔ 기준 ' + ref.len);
  let mx = 0; st.forEach((s, k) => { const p = A.at(s), q = ref.pts[k]; if (!q) return; [p.E, p.N, p.h, p.k, p.el, p.g, p.sl, p.sr].forEach((v, j) => { mx = Math.max(mx, Math.abs(v - q[j])); }); pts++; });
  mxAll = Math.max(mxAll, mx); ok(mx < 1e-9, c.name + ' : 기준값과 ' + E(mx) + ' 다르다'); });

console.log((fail ? '실패 ' + fail + ' / ' : '모두 통과 — ') + n + ' 항목 · 기준값과 견준 점 ' + pts + ' (차 최대 ' + E(mxAll) + ')');
process.exit(fail ? 1 : 0);
