"use strict";

const FILES = ["meta", "coverage", "by_class", "by_subcategory", "by_amc",
               "sip_by_class", "sip_path", "rolling", "funds"];
const CLASSES = ["Equity", "Hybrid", "Debt", "Index"];
const CLASS_VAR = { Equity: "--series-1", Debt: "--series-2", Hybrid: "--series-3", Index: "--series-4" };
const NS = "http://www.w3.org/2000/svg";

const $ = (s, el = document) => el.querySelector(s);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const inr = v => "₹" + Math.round(v).toLocaleString("en-IN");
const lakh = v => v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} crore` : `₹${(v / 1e5).toFixed(1)} lakh`;
const pp = (v, d = 2) => `${v.toFixed(d)} pp`;
const monthName = m => new Date(m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

/* ---------- tooltip ---------- */
const tip = $("#tip");
function showTip(html, x, y) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}
const hideTip = () => { tip.hidden = true; };
const sw = v => `<span class="sw" style="background:${css(v)}"></span>`;

/* ---------- segmented control ---------- */
function segmented(el, options, value, onChange) {
  el.innerHTML = "";
  for (const o of options) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.textContent = o.label;
    b.setAttribute("aria-checked", o.value === value);
    b.addEventListener("click", () => {
      el.querySelectorAll("button").forEach(x => x.setAttribute("aria-checked", x === b));
      onChange(o.value);
    });
    el.appendChild(b);
  }
}

/* ---------- table ---------- */
function table(el, rows, cols) {
  const head = cols.map(c => `<th class="${c.num ? "n" : ""}">${esc(c.label)}</th>`).join("");
  const body = rows.map(r => "<tr>" + cols.map(c =>
    `<td class="${c.num ? "n" : ""}">${c.html ? c.html(r) : esc(c.fmt ? c.fmt(r[c.key], r) : r[c.key])}</td>`
  ).join("") + "</tr>").join("");
  el.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/* ---------- nice ticks ---------- */
function ticks(lo, hi, n = 5) {
  const span = hi - lo || 1;
  const step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

/* ---------- line chart with crosshair ---------- */
function lineChart(el, { series, yFmt, yTickFmt = yFmt, xLabel = monthName, height = 340, zeroBase = true, legend = true }) {
  el.innerHTML = "";
  if (legend) {
    const lg = document.createElement("div");
    lg.className = "legend";
    lg.innerHTML = series.map(s =>
      `<span><i class="${s.dash ? "dash" : ""}" style="background:${css(s.color)}"></i>${esc(s.label)}</span>`).join("");
    el.appendChild(lg);
  }
  const W = Math.max(el.clientWidth, 320), H = height;
  const m = { t: 10, r: W < 560 ? 16 : 120, b: 28, l: 64 };
  const xs = series[0].values.map(v => v.x);
  const all = series.flatMap(s => s.values.map(v => v.y));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (zeroBase) lo = Math.min(0, lo);
  const pad = (hi - lo) * 0.05; hi += pad; if (!zeroBase) lo -= pad;
  const X = i => m.l + (i / Math.max(xs.length - 1, 1)) * (W - m.l - m.r);
  const Y = v => H - m.b - ((v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": series.map(s => s.label).join(", ") + " over time" }, el);

  const g = svgEl("g", { class: "grid" }, svg);
  for (const t of ticks(lo, hi, 5)) {
    svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, g);
    svgEl("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, svg).textContent = yTickFmt(t);
  }
  if (lo < 0 && hi > 0) svgEl("line", { class: "base", x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0) }, svg);
  const nx = Math.min(W < 560 ? 3 : 6, xs.length);
  for (let k = 0; k < nx; k++) {
    const i = Math.round(k * (xs.length - 1) / Math.max(nx - 1, 1));
    svgEl("text", { x: X(i), y: H - 8, "text-anchor": k === 0 ? "start" : k === nx - 1 ? "end" : "middle" }, svg)
      .textContent = xLabel(xs[i]);
  }

  const ends = [];
  for (const s of series) {
    const d = s.values.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v.y).toFixed(1)}`).join("");
    svgEl("path", { d, fill: "none", stroke: css(s.color), "stroke-width": 2,
      "stroke-dasharray": s.dash ? "4 3" : "none", "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const last = s.values[s.values.length - 1];
    ends.push({ s, y: Y(last.y) });
  }
  if (m.r > 40) {   // direct labels at line ends, nudged apart
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
    for (const e of ends) svgEl("text", { x: W - m.r + 8, y: e.y + 4, class: "lab" }, svg).textContent = e.s.short || e.s.label;
  }

  const cross = svgEl("line", { y1: m.t, y2: H - m.b, stroke: css("--line-strong"), visibility: "hidden" }, svg);
  const dots = series.map(s => svgEl("circle", { r: 4.5, fill: css(s.color), stroke: css("--card"),
    "stroke-width": 2, visibility: "hidden" }, svg));
  const hit = svgEl("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  const move = ev => {
    const r = svg.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((px - m.l) / (W - m.l - m.r) * (xs.length - 1))));
    cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
    series.forEach((s, k) => {
      dots[k].setAttribute("cx", X(i)); dots[k].setAttribute("cy", Y(s.values[i].y));
      dots[k].setAttribute("visibility", "visible");
    });
    showTip(`<b>${esc(xLabel(xs[i]))}</b><br>` +
      series.map(s => `${sw(s.color)}${esc(s.label)}: <b>${yFmt(s.values[i].y)}</b>`).join("<br>"),
      ev.clientX, ev.clientY);
  };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerleave", () => {
    hideTip(); cross.setAttribute("visibility", "hidden");
    dots.forEach(d => d.setAttribute("visibility", "hidden"));
  });
}

/* ---------- horizontal range (p25-p75 + median) chart ---------- */
function rangeChart(el, rows, { label, lo, mid, hi, color, tipHtml }) {
  el.innerHTML = "";
  const W = Math.max(el.clientWidth, 320), row = 40;
  const m = { t: 8, r: 64, b: 26, l: W < 560 ? 110 : 150 };
  const H = m.t + m.b + rows.length * row;
  const max = Math.max(...rows.map(hi)) * 1.08;
  const X = v => m.l + (Math.max(v, 0) / max) * (W - m.l - m.r);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Yearly gap by kind of fund" }, el);
  const g = svgEl("g", { class: "grid" }, svg);
  for (const t of ticks(0, max, 5)) {
    svgEl("line", { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b }, g);
    svgEl("text", { x: X(t), y: H - 8, "text-anchor": "middle" }, svg).textContent = t.toFixed(1) + " pp";
  }
  rows.forEach((r, i) => {
    const cy = m.t + i * row + row / 2;
    svgEl("text", { x: m.l - 12, y: cy + 4, "text-anchor": "end", class: "lab" }, svg).textContent = label(r);
    svgEl("rect", { x: X(lo(r)), y: cy - 4, width: Math.max(X(hi(r)) - X(lo(r)), 2), height: 8, rx: 4,
      fill: css(color(r)), opacity: .35 }, svg);
    svgEl("circle", { cx: X(mid(r)), cy, r: 6, fill: css(color(r)), stroke: css("--card"), "stroke-width": 2 }, svg);
    svgEl("text", { x: X(hi(r)) + 8, y: cy + 4 }, svg).textContent = mid(r).toFixed(2);
    const hit = svgEl("rect", { x: 0, y: cy - row / 2, width: W, height: row, fill: "transparent" }, svg);
    hit.addEventListener("pointermove", ev => showTip(tipHtml(r), ev.clientX, ev.clientY));
    hit.addEventListener("pointerleave", hideTip);
  });
}

/* ---------- horizontal bar chart ---------- */
function barChart(el, rows, { label, value, color, tipHtml, fmt }) {
  el.innerHTML = "";
  const W = Math.max(el.clientWidth, 320), row = 26;
  const m = { t: 4, r: 56, b: 24, l: W < 560 ? 150 : 230 };
  const H = m.t + m.b + rows.length * row;
  const max = Math.max(...rows.map(value), 0.1) * 1.05;
  const X = v => m.l + (Math.max(v, 0) / max) * (W - m.l - m.r);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Median yearly gap by category" }, el);
  const g = svgEl("g", { class: "grid" }, svg);
  for (const t of ticks(0, max, 5)) {
    svgEl("line", { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b }, g);
    svgEl("text", { x: X(t), y: H - 6, "text-anchor": "middle" }, svg).textContent = t.toFixed(1) + " pp";
  }
  rows.forEach((r, i) => {
    const y = m.t + i * row;
    const w = Math.max(X(value(r)) - m.l, 1);
    svgEl("text", { x: m.l - 10, y: y + row / 2 + 4, "text-anchor": "end", class: "lab" }, svg).textContent =
      label(r).length > 34 ? label(r).slice(0, 33) + "…" : label(r);
    // bar anchored to the baseline, 4px rounded data end
    svgEl("path", { d: `M${m.l},${y + 5}h${Math.max(w - 4, 0)}a4,4 0 0 1 4,4v${row - 18}a4,4 0 0 1 -4,4h${-Math.max(w - 4, 0)}z`,
      fill: css(color(r)) }, svg);
    svgEl("text", { x: m.l + w + 6, y: y + row / 2 + 4 }, svg).textContent = fmt(value(r));
    const hit = svgEl("rect", { x: 0, y, width: W, height: row, fill: "transparent" }, svg);
    hit.addEventListener("pointermove", ev => showTip(tipHtml(r), ev.clientX, ev.clientY));
    hit.addEventListener("pointerleave", hideTip);
  });
  svgEl("line", { class: "base", x1: m.l, x2: m.l, y1: m.t, y2: H - m.b }, svg);
}

/* ---------- sparkline for one fund ---------- */
function sparkline(el, path, since, last) {
  el.innerHTML = "";
  const W = Math.max(el.clientWidth, 280), H = 150, m = { t: 10, r: 52, b: 22, l: 44 };
  const lo = Math.min(...path, 99), hi = 100.5;
  const X = i => m.l + (i / Math.max(path.length - 1, 1)) * (W - m.l - m.r);
  const Y = v => H - m.b - ((v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": `Regular plan value per 100 rupees in the direct plan, from ${since} to ${last}` }, el);
  const g = svgEl("g", { class: "grid" }, svg);
  for (const t of ticks(lo, hi, 4)) {
    svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, g);
    svgEl("text", { x: m.l - 6, y: Y(t) + 4, "text-anchor": "end" }, svg).textContent = Number.isInteger(t) ? t : t.toFixed(1);
  }
  svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(100), y2: Y(100), stroke: css("--series-1"), "stroke-width": 2 }, svg);
  svgEl("path", { d: path.map((v, i) => `${i ? "L" : "M"}${X(i)},${Y(v)}`).join(""), fill: "none",
    stroke: css("--series-2"), "stroke-width": 2, "stroke-linejoin": "round" }, svg);
  svgEl("text", { x: W - m.r + 6, y: Y(100) + 4, class: "lab" }, svg).textContent = "Direct";
  svgEl("text", { x: W - m.r + 6, y: Math.max(Y(path[path.length - 1]) + 4, Y(100) + 18), class: "lab" }, svg).textContent = "Regular";
  svgEl("text", { x: m.l, y: H - 4 }, svg).textContent = monthName(since);
  svgEl("text", { x: W - m.r, y: H - 4, "text-anchor": "end" }, svg).textContent = monthName(last);
}

/* ================= page ================= */
async function main() {
  const D = Object.fromEntries(await Promise.all(FILES.map(async f =>
    [f, await (await fetch(`data/${f}.json`)).json()])));
  const meta = D.meta[0];
  document.querySelectorAll(".last-month").forEach(e => e.textContent = monthName(meta.last_month));
  $("#span-months").textContent = `· ${monthName(meta.first_month)} to ${monthName(meta.last_month)}`;
  $("#n-funds").textContent = `${meta.funds.toLocaleString("en-IN")} funds from ${meta.amcs} fund houses`;

  /* heroes */
  const sip = (cls, h) => D.sip_by_class.find(r => r.asset_class === cls && r.horizon === h);
  const cls = c => D.by_class.find(r => r.asset_class === c);
  const eq10 = sip("Equity", 10), eq = cls("Equity"), debt = cls("Debt");
  const heroes = [
    eq10 && { num: inr(eq10.median_shortfall), lbl: "less in the regular plan after a 10-year, ₹10,000-a-month SIP in the median equity fund",
      ctx: `${lakh(eq10.median_value_regular)} vs ${lakh(eq10.median_value_direct)} · ${eq10.median_shortfall_pct.toFixed(1)}% of the corpus` },
    eq && { num: pp(eq.median_gap_pp), lbl: "a year: how far the median equity fund's regular plan trails its direct plan",
      ctx: `middle half of funds: ${eq.p25_gap_pp.toFixed(2)} to ${eq.p75_gap_pp.toFixed(2)} pp · ${eq.funds} funds` },
    debt && { num: pp(debt.median_gap_pp), lbl: "a year for the median debt fund, where returns are smaller to begin with",
      ctx: `median returns: direct ${debt.median_cagr_direct.toFixed(2)}%, regular ${debt.median_cagr_regular.toFixed(2)}% a year · ${debt.funds} funds` },
  ].filter(Boolean);
  $("#heroes").innerHTML = heroes.map(h =>
    `<div class="hero"><div class="num">${h.num}</div><div class="lbl">${h.lbl}</div><div class="ctx">${h.ctx}</div></div>`).join("");

  /* SIP chart */
  let sipClass = "Equity", sipH = 10;
  const sipClasses = CLASSES.filter(c => D.sip_path.some(r => r.asset_class === c));
  const drawSip = () => {
    const rows = D.sip_path.filter(r => r.asset_class === sipClass && r.horizon === sipH);
    const s = sip(sipClass, sipH);
    if (!rows.length) { $("#sip-chart").textContent = "No funds with a full history for this choice."; return; }
    const mk = (key) => rows.map(r => ({ x: r.month, y: r[key] }));
    lineChart($("#sip-chart"), {
      series: [
        { label: "Direct plan", short: "Direct", color: "--series-1", values: mk("direct") },
        { label: "Regular plan", short: "Regular", color: "--series-2", values: mk("regular") },
        { label: "Amount invested", short: "Invested", color: "--invested", dash: true, values: mk("invested") },
      ],
      yFmt: inr, yTickFmt: v => v >= 1e5 ? `₹${v / 1e5}L` : inr(v),
    });
    $("#sip-note").innerHTML = s ? `Across ${s.funds} ${sipClass.toLowerCase()} funds with ${sipH} full years of prices, ` +
      `the median regular-plan SIP ended <b>${inr(s.median_shortfall)}</b> behind its direct twin ` +
      `(${s.median_shortfall_pct.toFixed(1)}% of the direct plan's value) on ${inr(s.invested)} invested. ` +
      `Each line is the median across funds month by month, so the gap is not exactly the difference of the two lines.` : "";
    table($("#sip-table"), D.sip_by_class.filter(r => r.horizon === sipH), [
      { key: "asset_class", label: "Kind" }, { key: "funds", label: "Funds", num: true },
      { key: "invested", label: "Invested", num: true, fmt: inr },
      { key: "median_value_direct", label: "Median direct", num: true, fmt: inr },
      { key: "median_value_regular", label: "Median regular", num: true, fmt: inr },
      { key: "median_shortfall", label: "Median shortfall", num: true, fmt: inr },
      { key: "median_shortfall_pct", label: "Shortfall %", num: true, fmt: v => v.toFixed(2) + "%" },
    ]);
  };
  segmented($("#sip-class"), sipClasses.map(c => ({ label: c, value: c })), sipClass, v => { sipClass = v; drawSip(); });
  segmented($("#sip-horizon"), [5, 10].map(h => ({ label: `${h} yrs`, value: h })), sipH, v => { sipH = v; drawSip(); });

  /* by class */
  const classRows = D.by_class.filter(r => CLASS_VAR[r.asset_class] || r.funds >= 20)
    .sort((a, b) => b.median_gap_pp - a.median_gap_pp);
  const drawClass = () => rangeChart($("#class-chart"), classRows, {
    label: r => r.asset_class, lo: r => r.p25_gap_pp, mid: r => r.median_gap_pp, hi: r => r.p75_gap_pp,
    color: r => CLASS_VAR[r.asset_class] || "--invested",
    tipHtml: r => `<b>${esc(r.asset_class)}</b> · ${r.funds} funds<br>Median gap: <b>${pp(r.median_gap_pp)}</b> a year<br>` +
      `Middle half: ${r.p25_gap_pp.toFixed(2)} to ${r.p75_gap_pp.toFixed(2)} pp<br>` +
      `Median return: direct ${r.median_cagr_direct.toFixed(2)}%, regular ${r.median_cagr_regular.toFixed(2)}%`,
  });
  table($("#class-table"), classRows, [
    { key: "asset_class", label: "Kind" }, { key: "funds", label: "Funds", num: true },
    { key: "median_gap_pp", label: "Median gap (pp/yr)", num: true, fmt: v => v.toFixed(2) },
    { key: "p25_gap_pp", label: "25th pct", num: true, fmt: v => v.toFixed(2) },
    { key: "p75_gap_pp", label: "75th pct", num: true, fmt: v => v.toFixed(2) },
    { key: "median_cagr_direct", label: "Median direct return %", num: true, fmt: v => v.toFixed(2) },
    { key: "median_cagr_regular", label: "Median regular return %", num: true, fmt: v => v.toFixed(2) },
  ]);

  /* by sub-category */
  let subClass = "Equity";
  const subClasses = CLASSES.filter(c => D.by_subcategory.some(r => r.asset_class === c));
  const drawSub = () => {
    const rows = D.by_subcategory.filter(r => r.asset_class === subClass).sort((a, b) => b.median_gap_pp - a.median_gap_pp);
    barChart($("#sub-chart"), rows, {
      label: r => r.sub_category, value: r => r.median_gap_pp, color: () => CLASS_VAR[subClass], fmt: v => v.toFixed(2),
      tipHtml: r => `<b>${esc(r.sub_category)}</b> · ${r.funds} funds<br>Median gap: <b>${pp(r.median_gap_pp)}</b><br>` +
        `Middle half: ${r.p25_gap_pp.toFixed(2)} to ${r.p75_gap_pp.toFixed(2)} pp`,
    });
    table($("#sub-table"), rows, [
      { key: "sub_category", label: "Category" }, { key: "funds", label: "Funds", num: true },
      { key: "median_gap_pp", label: "Median gap (pp/yr)", num: true, fmt: v => v.toFixed(2) },
      { key: "p25_gap_pp", label: "25th pct", num: true, fmt: v => v.toFixed(2) },
      { key: "p75_gap_pp", label: "75th pct", num: true, fmt: v => v.toFixed(2) },
    ]);
  };
  segmented($("#sub-class"), subClasses.map(c => ({ label: c, value: c })), subClass, v => { subClass = v; drawSub(); });

  /* rolling */
  const rollClasses = CLASSES.filter(c => D.rolling.some(r => r.asset_class === c));
  const months = [...new Set(D.rolling.map(r => r.month))].sort()
    .filter(m => rollClasses.every(c => D.rolling.some(r => r.asset_class === c && r.month === m)));
  const rollIdx = Object.fromEntries(D.rolling.map(r => [r.asset_class + r.month, r]));
  const drawRoll = () => lineChart($("#roll-chart"), {
    series: rollClasses.map(c => ({ label: c, color: CLASS_VAR[c],
      values: months.map(m => ({ x: m, y: rollIdx[c + m].median_gap_pp })) })),
    yFmt: v => pp(v), yTickFmt: v => v.toFixed(1), height: 300,
  });
  if (months.length) {
    const f = months[0], l = months[months.length - 1];
    $("#roll-note").textContent = rollClasses.map(c =>
      `${c}: ${rollIdx[c + f].median_gap_pp.toFixed(2)} pp in the three years to ${monthName(f)}, ` +
      `${rollIdx[c + l].median_gap_pp.toFixed(2)} pp in the three years to ${monthName(l)}`).join(". ") + ".";
  }
  table($("#roll-table"), months.filter((m, i) => i % 12 === 0 || i === months.length - 1).map(m =>
    Object.fromEntries([["month", monthName(m)], ...rollClasses.map(c => [c, rollIdx[c + m].median_gap_pp])])),
    [{ key: "month", label: "3 years to" }, ...rollClasses.map(c => ({ key: c, label: `${c} (pp)`, num: true, fmt: v => v.toFixed(2) }))]);

  /* fund houses */
  let amcClass = "Equity";
  const amcClasses = ["Equity", "Hybrid", "Debt"].filter(c => D.by_amc.some(r => r.asset_class === c));
  const drawAmc = () => {
    const rows = D.by_amc.filter(r => r.asset_class === amcClass).sort((a, b) => b.median_gap_pp - a.median_gap_pp);
    const max = Math.max(...rows.map(r => r.median_gap_pp));
    table($("#amc-table"), rows, [
      { key: "rank_in_class", label: "#", num: true },
      { key: "amc", label: "Fund house" }, { key: "funds", label: "Funds", num: true },
      { key: "median_gap_pp", label: "Median gap (pp/yr)", num: true,
        html: r => `<div class="bar-cell"><span class="b" style="width:${Math.max(r.median_gap_pp, 0) / max * 120}px"></span>${r.median_gap_pp.toFixed(2)}</div>` },
    ]);
  };
  segmented($("#amc-class"), amcClasses.map(c => ({ label: c, value: c })), amcClass, v => { amcClass = v; drawAmc(); });
  drawAmc();

  /* look-up */
  const funds = D.funds.map(f => ({ ...f, hay: (f.name + " " + f.amc).toLowerCase() }));
  const q = $("#q"), list = $("#results"), card = $("#fund-card");
  const showFund = f => {
    list.innerHTML = "";
    q.value = f.name;
    const sipStat = (short, d, h) => short == null ? "" :
      `<div class="stat"><div class="v">${inr(short)}</div><div class="l">less after a ${h}-year ₹10k SIP (direct: ${lakh(d)})</div></div>`;
    card.innerHTML = `<div class="fund"><h3>${esc(f.name)}</h3>
      <p class="meta">${esc(f.amc)} · ${esc(f.cls)} · ${esc(f.sub)} · ${f.years} years of paired prices since ${monthName(f.since)}</p>
      <div class="stats">
        <div class="stat"><div class="v">${pp(f.gap)}</div><div class="l">gap a year (direct ${f.cagr_d.toFixed(2)}% vs regular ${f.cagr_r.toFixed(2)}%)</div></div>
        ${sipStat(f.sip10_short, f.sip10_d, 10)}${sipStat(f.sip5_short, f.sip5_d, 5)}
      </div>
      <p class="sub">Value of the regular plan for every ₹100 in the direct plan, both bought in ${monthName(f.since)}:</p>
      <div class="chart" id="spark"></div></div>`;
    sparkline($("#spark"), f.path, f.since, meta.last_month);
  };
  let hits = [];
  const search = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits = words.length ? funds.filter(f => words.every(w => f.hay.includes(w))).slice(0, 30) : [];
    list.innerHTML = hits.map((f, i) =>
      `<li role="option" tabindex="0" data-i="${i}">${esc(f.name)}<small>${esc(f.amc)} · ${esc(f.sub)} · gap ${f.gap.toFixed(2)} pp</small></li>`).join("");
  };
  q.addEventListener("input", search);
  q.addEventListener("keydown", e => { if (e.key === "Enter" && hits[0]) showFund(hits[0]); });
  list.addEventListener("click", e => { const li = e.target.closest("li"); if (li) showFund(hits[+li.dataset.i]); });
  list.addEventListener("keydown", e => { const li = e.target.closest("li"); if (li && e.key === "Enter") showFund(hits[+li.dataset.i]); });

  /* coverage */
  table($("#coverage"), D.coverage, [{ key: "step", label: "Step" }, { key: "n", label: "Count", num: true, fmt: v => v.toLocaleString("en-IN") }]);

  const drawAll = () => { drawSip(); drawClass(); drawSub(); drawRoll(); };
  drawAll();
  let t;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(drawAll, 150); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", drawAll);
}

main().catch(err => {
  document.querySelector("main").insertAdjacentHTML("afterbegin",
    `<p class="card">Could not load the data files (${esc(err.message)}).</p>`);
});
