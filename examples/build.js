//  node examples/build.js
//  examples/samples.js 의 예제마다 그림(examples/fig/*.svg)과 설명서(examples/README.md)를 만들고, 저장소 README.md 의 「경우별 설명」 표를 고친다.
//  숫자는 모두 여기서 계산한 값이다 — 손으로 적은 것이 없다.
const fs = require('fs'), path = require('path');
const MA = require('../macroalign.js'), S = require('./samples.js');
const dir = __dirname, figDir = path.join(dir, 'fig'); fs.mkdirSync(figDir, { recursive: true });
const COL = { L: '#1f6feb', S: '#d97706', C: '#16a34a', E: '#9333ea', P: '#dc2626' }, NAME = { L: '직선', S: '크로소이드', C: '원', E: '난형', P: '3차 포물선' };
const f = (v, n) => v == null || !isFinite(v) ? '' : v.toFixed(n == null ? 3 : n), st = (v, n) => MA.staText(v, n == null ? 3 : n);
// --check : 쓰지 않고, 지금 있는 파일이 다시 만든 것과 같은지만 본다 (test/test.js 가 부른다)
const CHECK = process.argv[2] === '--check'; let stale = [];
const out = (p, t) => { if (!CHECK) return fs.writeFileSync(p, t); if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== t) stale.push(path.relative(path.join(dir, '..'), p)); };
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ── 평면 그림
function planSvg(s, AL, SUB) {
  const W = 720, H = 300, pad = 34, all = [], AS = [AL].concat(SUB ? [SUB] : []), at = new Map();
  //  그림은 시점에서의 거리로 그린다 (측점 단절과 상관없이) — 평면 요소만 든 선형을 따로 만들어 거리로 묻는다
  AS.forEach(A => { const r = MA.fromElements({ axis: A.axis, sta0: 0, plan: A.elements().plan }); at.set(A, d => r.at(d)); for (let i = 0; i <= 300; i++) all.push(r.at(A.length * i / 300)); A.plan.P.forEach(p => all.push(p)); });
  const ptsOf = (A, e) => { const m = Math.max(2, Math.ceil(e.L / A.length * 400)), q = []; for (let k = 0; k <= m; k++) q.push(at.get(A)(e.s0 + e.L * k / m)); return q; };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; all.forEach(p => { x0 = Math.min(x0, p.E); x1 = Math.max(x1, p.E); y0 = Math.min(y0, p.N); y1 = Math.max(y1, p.N); });
  const sc = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-6), (H - 2 * pad - 14) / Math.max(y1 - y0, 1e-6)), X = e => (W - (x1 - x0) * sc) / 2 + (e - x0) * sc, Y = n => (H - 14) - ((H - 14) - (y1 - y0) * sc) / 2 - (n - y0) * sc;
  const P2 = p => X(p.E).toFixed(1) + ',' + Y(p.N).toFixed(1);
  let h = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" font-family="system-ui, \'Malgun Gothic\', sans-serif" font-size="12"><rect width="' + W + '" height="' + H + '" fill="#ffffff"/><rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (H - 1) + '" fill="none" stroke="#d9dee5"/>';
  const draw = (A, sub) => {
    h += '<polyline fill="none" stroke="#9aa5b1" stroke-dasharray="4 4" points="' + A.plan.P.map(P2).join(' ') + '"/>';
    A.plan.els.forEach(e => { h += '<polyline fill="none" stroke="' + COL[e.type] + '" stroke-width="' + (sub ? 2.2 : 3.2) + '" stroke-linecap="round"' + (sub ? ' opacity="0.75"' : '') + ' points="' + ptsOf(A, e).map(P2).join(' ') + '"/>'; });
    A.plan.els.forEach((e, i) => { if (i) { const p = at.get(A)(e.s0); h += '<circle cx="' + X(p.E).toFixed(1) + '" cy="' + Y(p.N).toFixed(1) + '" r="2.6" fill="#ffffff" stroke="#1c2430" stroke-width="1"/>'; } });
    A.plan.P.forEach(p => { h += '<circle cx="' + X(p.E).toFixed(1) + '" cy="' + Y(p.N).toFixed(1) + '" r="2.4" fill="#5d6b7c"/><text x="' + (X(p.E) + 6).toFixed(1) + '" y="' + (Y(p.N) - 6).toFixed(1) + '" fill="#5d6b7c">' + (sub ? '연결로 ' : '') + p.name + '</text>'; });
  };
  draw(AL, false); if (SUB) draw(SUB, true);
  AL.breaks().forEach(b => { const p = at.get(AL)(b.dist); h += '<circle cx="' + X(p.E).toFixed(1) + '" cy="' + Y(p.N).toFixed(1) + '" r="6" fill="none" stroke="#1c2430" stroke-width="1.4"/><text x="' + (X(p.E) + 10).toFixed(1) + '" y="' + (Y(p.N) + 16).toFixed(1) + '" fill="#1c2430">STA ' + st(b.back, 0) + ' = ' + st(b.ahead, 0) + '</text>'; });
  const used = []; [AL].concat(SUB ? [SUB] : []).forEach(A => A.plan.els.forEach(e => { if (used.indexOf(e.type) < 0) used.push(e.type); }));
  let lx = 12; ['L', 'S', 'C', 'E', 'P'].filter(t => used.indexOf(t) >= 0).forEach(t => { h += '<line x1="' + lx + '" y1="' + (H - 12) + '" x2="' + (lx + 22) + '" y2="' + (H - 12) + '" stroke="' + COL[t] + '" stroke-width="3.2" stroke-linecap="round"/><text x="' + (lx + 28) + '" y="' + (H - 8) + '" fill="#1c2430">' + NAME[t] + '</text>'; lx += 40 + NAME[t].length * 12; });
  h += '<text x="' + (W - 12) + '" y="' + (H - 8) + '" fill="#5d6b7c" text-anchor="end">북 ↑ · 점선 = IP 꺾은선</text>';
  return h + '</svg>';
}
// ── 종단 그림 (가로 = 시점에서의 거리, 세로 = 높이)
function profSvg(AL) {
  const W = 720, H = 260, pl = 46, pr = 14, pt = 30, pb = 50, n = 360, pts = [], el = Object.assign(AL.elements(), { eq: undefined }), R = MA.fromElements(el);   // 단절 없이 — 거리로 묻는다
  for (let i = 0; i <= n; i++) { const d = AL.length * i / n, p = R.at(AL.sta0 + d); pts.push({ d, el: p.el, gl: p.gl }); }
  const V = AL.prof.V, ys = pts.map(p => p.el).concat(V.map(v => v.y), pts.filter(p => p.gl != null).map(p => p.gl)), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), X = d => pl + (W - pl - pr) * d / AL.length, Y = y => pt + (H - pt - pb) * (1 - (y - y0) / Math.max(y1 - y0, 1e-6));
  let h = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" font-family="system-ui, \'Malgun Gothic\', sans-serif" font-size="12"><rect width="' + W + '" height="' + H + '" fill="#ffffff"/><rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (H - 1) + '" fill="none" stroke="#d9dee5"/>';
  for (let k = 0; k <= 4; k++) { const y = y0 + (y1 - y0) * k / 4; h += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(y).toFixed(1) + '" y2="' + Y(y).toFixed(1) + '" stroke="#eef1f4"/><text x="' + (pl - 6) + '" y="' + (Y(y) + 4).toFixed(1) + '" fill="#5d6b7c" text-anchor="end">' + y.toFixed(1) + '</text>'; }
  if (pts.some(p => p.gl != null)) h += '<polyline fill="none" stroke="#8b6f47" stroke-width="1.6" points="' + pts.filter(p => p.gl != null).map(p => X(p.d).toFixed(1) + ',' + Y(p.gl).toFixed(1)).join(' ') + '"/>';
  h += '<polyline fill="none" stroke="#9aa5b1" stroke-dasharray="4 4" points="' + V.map(v => X(v.s - AL.sta0).toFixed(1) + ',' + Y(v.y).toFixed(1)).join(' ') + '"/>';
  h += '<polyline fill="none" stroke="#1f6feb" stroke-width="2.6" points="' + pts.map(p => X(p.d).toFixed(1) + ',' + Y(p.el).toFixed(1)).join(' ') + '"/>';
  AL.vips().forEach((v, i) => { const u = V[i].s, x = X(u - AL.sta0); h += '<circle cx="' + x.toFixed(1) + '" cy="' + Y(v.el).toFixed(1) + '" r="2.4" fill="#5d6b7c"/><text x="' + x.toFixed(1) + '" y="' + (Y(v.el) + (v.g2 != null && v.g1 != null && v.g2 > v.g1 ? 17 : -9)).toFixed(1) + '" fill="#5d6b7c" text-anchor="' + (i === 0 ? 'start' : i === V.length - 1 ? 'end' : 'middle') + '">' + v.name + (v.L ? ' (' + (v.L1 === v.L2 ? 'L ' + f(v.L, 0) : f(v.L1, 0) + ' + ' + f(v.L2, 0)) + ')' : '') + '</text>';
    if (v.L) [V[i].bvc, V[i].evc].forEach(q => { h += '<line x1="' + X(q - AL.sta0).toFixed(1) + '" x2="' + X(q - AL.sta0).toFixed(1) + '" y1="' + (H - 24) + '" y2="' + (H - 31) + '" stroke="#1f6feb" stroke-width="1.4"/>'; }); });
  AL.breaks().forEach(b => { h += '<line x1="' + X(b.dist).toFixed(1) + '" x2="' + X(b.dist).toFixed(1) + '" y1="' + pt + '" y2="' + (H - pb) + '" stroke="#1c2430" stroke-dasharray="2 3"/><text x="' + (X(b.dist) + 5).toFixed(1) + '" y="' + (pt + 12) + '" fill="#1c2430">STA ' + st(b.back, 0) + ' = ' + st(b.ahead, 0) + '</text>'; });
  h += '<text x="' + pl + '" y="' + (H - 9) + '" fill="#5d6b7c">파랑 = 계획고 · 점선 = VIP 꺾은선' + (pts.some(p => p.gl != null) ? ' · 갈색 = 지반고' : '') + ' · 아래 눈금 = BVC · EVC</text>';
  return h + '</svg>';
}
const tbl = (head, rows) => '| ' + head.join(' | ') + ' |\n|' + head.map((_, i) => i ? '---:' : '---').join('|') + '|\n' + rows.map(r => '| ' + r.join(' | ') + ' |').join('\n') + '\n';

let doc = '# macroAlign — 입력 예제\n\n경우마다 **입력을 그대로** 적었다. `MacroAlign.build( 입력 )` 에 넣으면 아래 결과가 나온다.\n입력은 [`samples.js`](samples.js) 에 있고, 저장소의 [`example.html`](../example.html) 을 열면 골라서 고쳐 볼 수 있다.\n이 문서와 그림은 `node examples/build.js` 가 만든다 — 숫자는 모두 계산한 값이다.\n\n';
doc += tbl(['예제', '묶음', '무엇'], S.map(s => ['[' + s.id + '](#' + s.id + ')', s.group, s.title])) + '\n';
let cases = '', grp = '';
for (const s of S) {
  const AL = MA.build(s.input), SUB = s.subInput ? MA.build(s.subInput) : null, ips = AL.ips(), vips = AL.vips(), hasProf = (s.input.vips || []).length > 1;
  out(path.join(figDir, s.id + '.svg'), planSvg(s, AL, SUB));
  if (hasProf) out(path.join(figDir, s.id + '-profile.svg'), profSvg(AL));
  const mainFig = s.id === 'profile' ? s.id + '-profile.svg' : s.id + '.svg';
  if (s.group !== grp) { grp = s.group; cases += '\n**' + grp + '**\n\n| | |\n|---|---|\n'; }
  cases += '| <a href="examples/README.md#' + s.id + '"><img src="examples/fig/' + mainFig + '" width="330" alt="' + esc(s.title) + '"></a> | **' + s.title + '**<br>' + s.note + '<br>→ [입력과 결과](examples/README.md#' + s.id + ') |\n';
  doc += '---\n\n<a id="' + s.id + '"></a>\n\n## ' + s.title + '\n\n' + s.note + '\n\n';
  if (s.id !== 'profile') doc += '![' + s.title + '](fig/' + s.id + '.svg)\n\n';
  if (hasProf) doc += '![종단](fig/' + s.id + '-profile.svg)\n\n';
  doc += '**입력**\n\n```js\n' + (SUB ? '// 본선\n' : '') + s.src + '\n```\n\n';
  if (SUB) doc += '```js\n// 연결로\n' + s.sub + '\n```\n\n';
  doc += '**결과** — 선형 길이 ' + f(AL.length) + ' m, Station ' + st(AL.sta0) + ' ~ ' + st(AL.end) + '\n\n';
  if (ips.length) {
    doc += '`AL.ips()`\n\n' + tbl(['IP', '종류', 'IA (°)', 'R', '완화곡선 길이', '원곡선 길이', 'T1', 'T2', '곡선 시점', '곡선 종점', '알림'], ips.map(r => [r.name,
      r.cubic ? '3차 포물선' : r.egg ? (r.compound ? '난형 (한 IP)' : '난형') : r.compound ? '복합곡선' : r.R > 0 ? (r.L1 > 0 || r.L2 > 0 ? '크로소이드' : '원곡선') : '꺾임',
      f(r.IA, 4), r.R ? f(r.R, 0) + (r.R2 ? ' → ' + f(r.R2, 0) : '') : '', r.egg && !r.compound ? '난형 ' + f(r.LE) : [r.L1 ? f(r.L1) : '', r.LE ? '난형 ' + f(r.LE) : '', r.L2 ? f(r.L2) : ''].filter(Boolean).join(' · ') + (r.cubic && r.cant ? ' (캔트 ' + f(r.cant, 1) + ' mm)' : ''),
      r.compound ? [r.Lc ? f(r.Lc) : '', r.Lc2 ? f(r.Lc2) : ''].filter(Boolean).join(' · ') : (r.Lc ? f(r.Lc) : ''), f(r.T1), f(r.T2), st(r.TS), st(r.ST),
      [r.cut ? '`cut`' : '', r.over ? '`over`' : '', r.mismatch ? '`mismatch` (dIA ' + f(r.dIA, 4) + '°)' : '', r.noTrans ? '`noTrans`' : ''].filter(Boolean).join(' ')])) + '\n';
  }
  if (hasProf) doc += '`AL.vips()`\n\n' + tbl(['VIP', 'Station', '계획고', 'L1 + L2', 'g1 (%)', 'g2 (%)', 'BVC', 'EVC'], vips.map(v => [v.name, st(v.sta), f(v.el), v.L ? f(v.L1, 0) + ' + ' + f(v.L2, 0) : '', v.g1 == null ? '' : f(v.g1 * 100, 4), v.g2 == null ? '' : f(v.g2 * 100, 4), st(v.BVC), st(v.EVC)])) + '\n';
  if (AL.breaks().length) doc += '`AL.breaks()`\n\n' + tbl(['back', 'ahead', '시점에서의 거리'], AL.breaks().map(b => [st(b.back), st(b.ahead), f(b.dist)])) + '\n';
  // 표 : 주요점과 그 사이
  const step = AL.length > 2500 ? 500 : AL.length > 1200 ? 200 : 100, rows = AL.table(AL.sta0, AL.end, step), cant = rows.some(p => p.cant), gl = rows.some(p => p.gl != null), el = hasProf, sup = (s.input.sl || []).length || (s.input.sr || []).length, seg = AL.breaks().length;
  doc += '`AL.table(' + f(AL.sta0, 0) + ', ' + f(AL.end, 3) + ', ' + step + ')`\n\n' + tbl(['Station'].concat(seg ? ['구간'] : [], ['X', 'Y', '방위각 (°)', 'R'], el ? ['계획고', '종단경사 (%)'] : [], sup ? ['편경사 좌 (%)', '편경사 우 (%)'] : [], gl ? ['지반고'] : [], cant ? ['캔트 (mm)'] : []),
    rows.map(p => [st(p.sta)].concat(seg ? [p.seg] : [], [f(p.X, 4), f(p.Y, 4), f(p.az, 5), p.R ? f(p.R, 1) : '∞'], el ? [f(p.el), f(p.g * 100, 4)] : [], sup ? [f(p.sl * 100, 2), f(p.sr * 100, 2)] : [], gl ? [f(p.gl)] : [], cant ? [f(p.cant, 1)] : []))) + '\n';
  if (s.id === 'all' || s.id === 'super') { const s0 = s.id === 'all' ? 500 : 500, p = AL.point(s0, 5.5), q = AL.point(s0, -5.5), lo = AL.locate(p.X, p.Y), po = AL.polar(s0, 12, 60);
    doc += '옆으로 뗀 점 · 되찾기\n\n```js\nAL.point(' + s0 + ', 5.5)     // 오른쪽 5.5 m → X ' + f(p.X, 4) + '  Y ' + f(p.Y, 4) + '  높이 ' + f(p.el, 4) + '\nAL.point(' + s0 + ', -5.5)    // 왼쪽 5.5 m   → X ' + f(q.X, 4) + '  Y ' + f(q.Y, 4) + '  높이 ' + f(q.el, 4) + '\nAL.locate(' + f(p.X, 4) + ', ' + f(p.Y, 4) + ')     // 좌표 → Station ' + f(lo.sta, 4) + ' · 옆 거리 ' + f(lo.offset, 4) + ' · 높이 ' + f(lo.el, 4) + '\nAL.polar(' + s0 + ', 12, 60)   // 접선에서 왼쪽 60° 로 12 m → X ' + f(po.X, 4) + '  Y ' + f(po.Y, 4) + '  (수선의 발 Station ' + f(po.sta, 4) + ' · 옆 거리 ' + f(po.offset, 4) + ')\n```\n\n'; }
  if (s.id === 'break') { const a = AL.at(490), b = AL.at(490, 1); doc += '겹치는 Station\n\n```js\nAL.at(490)       // 앞 구간 — 시점에서 ' + f(a.dist) + ' m,  X ' + f(a.X, 4) + '  Y ' + f(a.Y, 4) + '\nAL.at(490, 1)    // 뒤 구간 — 시점에서 ' + f(b.dist) + ' m,  X ' + f(b.X, 4) + '  Y ' + f(b.Y, 4) + '\n```\n\n'; }
  if (SUB) { doc += '`MacroAlign.onRef(본선, 연결로, mode).point(Station, 옆 거리)` — 연결로 위의 점. 자리는 같고 높이만 mode 에 따라 다르다\n\n';
    const stas = [0, 100, 200, 300], W = ['ref', 'refEl', 'sub'].map(m => MA.onRef(AL, SUB, m)), rr = []; stas.forEach(x => [0, 3].forEach(o => { const p = W.map(w => w.point(x, o)); rr.push([st(x), f(o, 1), f(p[0].X, 4), f(p[0].Y, 4), st(p[0].refSta), f(p[0].refOffset), f(p[0].el), f(p[1].el), f(p[2].el)]); }));
    doc += tbl(['연결로 Station', '옆 거리', 'X', 'Y', '본선 Station', '본선에서의 거리', "높이 `'ref'`", "높이 `'refEl'`", "높이 `'sub'`"], rr) + '\n연결로에 종단(vips)을 넣지 않았으므로 `\'sub\'` 의 높이는 편경사 몫뿐이다.\n\n'; }
}
out(path.join(dir, 'README.md'), doc);
const rp = path.join(dir, '..', 'README.md'), rd = fs.readFileSync(rp, 'utf8'), a = '<!-- cases:start -->', b = '<!-- cases:end -->';
if (rd.indexOf(a) >= 0 && rd.indexOf(b) > rd.indexOf(a)) out(rp, rd.slice(0, rd.indexOf(a) + a.length) + '\n' + cases + '\n' + rd.slice(rd.indexOf(b)));
if (CHECK) { if (stale.length) { console.log('다시 만들어야 한다 (node examples/build.js) : ' + stale.join(' · ')); process.exit(1); } console.log('예제 ' + S.length + ' 개 — 그림 · 설명서가 입력과 맞는다'); }
else console.log('예제 ' + S.length + ' 개 — 그림 ' + fs.readdirSync(figDir).length + ' 장 · examples/README.md');
