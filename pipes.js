"use strict";
/* Rohrdimensionierung (Freispiegel, Teilfüllung, Prandtl-Colebrook). Annahmen siehe Hinweistext im Reiter. */
(function () {
  const DI = [100, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200];
  const G9 = 9.81;
  let rows = [];
  const defRow = n => ({n: "Leitung " + n, art: "RW", Q: "", J: 1, f: "", di: ""});

  // Teilfüllung: Q (l/s) und v (m/s) für Innendurchmesser di (mm), Füllungsgrad f, Gefälle J (m/m)
  function partial(di, f, J, kb, nu) {
    const d = di / 1000, th = 2 * Math.acos(1 - 2 * Math.min(Math.max(f, 0.01), 1));
    const A = d * d / 8 * (th - Math.sin(th)), U = d * th / 2, dh = 4 * A / U;
    const s = Math.sqrt(2 * G9 * dh * J);
    if (!(s > 0)) return {Q: 0, v: 0};
    const v = -2 * Math.log10(2.51 * nu / (dh * s) + (kb / 1000) / (3.71 * dh)) * s;
    return {Q: A * v * 1000, v};
  }
  function load() { try { const r = JSON.parse($("pipeRows").value || "null"); rows = Array.isArray(r) && r.length ? r : [defRow(1)]; } catch (e) { rows = [defRow(1)]; } }
  function store() { $("pipeRows").value = JSON.stringify(rows); if (typeof save === "function") save(); }
  const esc = s => String(s).replace(/"/g, "&quot;");

  function build() {
    let h = "<tr><th>Nr</th><th>Bezeichnung</th><th>Art</th><th>Q (l/s)</th><th>J (%)</th><th>h/d</th><th>d<sub>i</sub> vorg. (mm)</th>" +
      "<th>d<sub>i</sub> (mm)</th><th>Q<sub>zul</sub> (l/s)</th><th>v (m/s)</th><th>Ausl.</th><th>Prüfung</th><th></th></tr>";
    rows.forEach((x, i) => {
      const inp = k => `<td><input data-i="${i}" data-k="${k}" value="${esc(x[k] === undefined ? "" : x[k])}"></td>`;
      h += `<tr><th>${i + 1}</th><td class="txt"><input data-i="${i}" data-k="n" value="${esc(x.n)}"></td>` +
        `<td><select data-i="${i}" data-k="art">${["RW", "SW", "MW"].map(o => `<option${x.art === o ? " selected" : ""}>${o}</option>`).join("")}</select></td>` +
        inp("Q") + inp("J") + inp("f") + inp("di") +
        ["d", "Qz", "v", "u", "chk"].map(o => `<td data-o="${o}"></td>`).join("") +
        `<td class="delcell"><button type="button" class="rowdel" data-del="${i}" title="Zeile löschen" aria-label="Zeile ${i + 1} löschen">×</button></td></tr>`;
    });
    $("pipeTable").innerHTML = h;
    $("pipeTable").querySelectorAll("input,select").forEach(e => { const f = () => { rows[e.dataset.i][e.dataset.k] = e.value; store(); calc(); }; e.oninput = f; e.onchange = f; });
    $("pipeTable").querySelectorAll("button.rowdel").forEach(b => b.onclick = () => { if (rows.length > 1) rows.splice(+b.dataset.del, 1); else rows[0] = defRow(1); store(); build(); });
    calc();
  }

  function auto() {
    const T = $("pipeT").value, D = Number($("pipeD").value);
    const A = num($("pipeA").value), C = isFinite(num($("pipeC").value)) ? num($("pipeC").value) : 1;
    const r = rv(T, D);
    const q = isFinite(r) && isFinite(A) ? r * A * C / 10000 : NaN;
    $("pipeRout").value = isFinite(r) ? fmt(r, 1) : "";
    $("pipeQout").value = isFinite(q) ? fmt(q, 2) : "";
    return q;
  }

  function calc() {
    auto();
    const kb = num($("pipeKb").value) || 1, nu = num($("pipeNu").value) || 1.31e-6;
    const dmin = num($("pipeMin").value) || 0, vmin = num($("pipeVmin").value) || 0;
    $("pipeTable").querySelectorAll("tr").forEach((tr, ri) => {
      const idx = ri - 1; if (idx < 0 || !rows[idx]) return;
      const x = rows[idx], out = {};
      tr.querySelectorAll("[data-o]").forEach(c => out[c.dataset.o] = c);
      const Q = num(x.Q);
      const J = (num(x.J) || 0) / 100, f = isFinite(num(x.f)) ? num(x.f) : (x.art === "RW" ? 0.7 : 0.5);
      let msg = [], di = NaN, res = null;
      if (!(Q > 0)) msg.push("Q eingeben");
      if (!(J > 0)) msg.push("J > 0 eingeben");
      if (!(f > 0 && f <= 1)) msg.push("h/d 0–1");
      if (!msg.length) {
        const given = num(x.di);
        if (isFinite(given) && given > 0) { di = given; res = partial(di, f, J, kb, nu); }
        else {
          for (const c of DI) { if (c < dmin) continue; const r = partial(c, f, J, kb, nu); if (r.Q >= Q) { di = c; res = r; break; } }
          if (!res) msg.push("größer als " + DI[DI.length - 1] + " mm erforderlich");
        }
      }
      if (res) {
        if (res.Q < Q) msg.push("Q_zul < Q");
        if (res.v < vmin) msg.push("v < v_min");
        out.d.textContent = fmt(di, 0); out.Qz.textContent = fmt(res.Q, 2); out.v.textContent = fmt(res.v, 2);
        out.u.textContent = res.Q > 0 ? fmt(Q / res.Q * 100, 0) + " %" : "–";
      } else ["d", "Qz", "v", "u"].forEach(k => out[k].textContent = "–");
      out.chk.textContent = msg.length ? msg.join("; ") : "OK";
      out.chk.style.color = msg.length ? "#b00020" : "#1b6e2d";
      out.chk.style.textAlign = "left";
    });
  }

  function init() {
    $("pipeT").innerHTML = T_LIST.map(t => `<option value="${t}"${t === 2 ? " selected" : ""}>${t}</option>`).join("");
    $("pipeD").innerHTML = D_LIST.map(d => `<option value="${d}"${d === 5 ? " selected" : ""}>${d}</option>`).join("");
    const i = window.__inputs || {}; ["pipeT", "pipeD", "pipeA", "pipeC"].forEach(k => { if (i[k]) $(k).value = i[k]; });
    load(); build();
    ["pipeT", "pipeD", "pipeA", "pipeC", "pipeKb", "pipeNu", "pipeMin", "pipeVmin"].forEach(id => { $(id).addEventListener("input", () => { calc(); if (typeof save === "function") save(); }); $(id).addEventListener("change", () => { calc(); if (typeof save === "function") save(); }); });
    $("pipeApplyAll").onclick = () => { const q = auto(); if (!isFinite(q)) return; rows.forEach(r => r.Q = fmt(q, 2).replace(",", ".")); store(); build(); };
    $("pipeApplyRow").onclick = () => { const q = auto(); if (!isFinite(q)) return; rows[rows.length - 1].Q = fmt(q, 2).replace(",", "."); store(); build(); };
    $("pipeAdd").onclick = () => { rows.push(defRow(rows.length + 1)); store(); build(); };
    document.querySelector('#tabs button[data-tab="pipe"]').addEventListener("click", calc);
    if (typeof slotApply === "function") { const orig = slotApply; slotApply = function (s) { orig(s); load(); build(); }; }
  }
  init();
})();
