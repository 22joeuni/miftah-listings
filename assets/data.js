/* ==========================================================================
   مفتاح — transparency page: live collector runs + catalogue counts
   ========================================================================== */
(function () {
  "use strict";
  const M = window.MIFTAH;
  const client = M.client;
  const $ = (s) => document.querySelector(s);

  const STATUS = { ok: "تمام", partial: "جزئي", failed: "فشل", running: "شغال" };

  async function init() {
    M.renderHeader("شفافية البيانات");
    M.paintAuth();

    const [{ data: stats }, { data: runs }, { data: inds }] = await Promise.all([
      client.from("public_stats").select("*").single(),
      client.from("collector_runs").select("*").order("started_at", { ascending: false }).limit(8),
      client.from("market_indicators").select("*").order("indicator")
    ]);

    const box = document.getElementById("indicatorStrip");
    if (box) {
      box.innerHTML = (inds || []).length
        ? (inds || []).map((i) => {
            const v = Number(i.value);
            const shown = i.unit === "US$" ? "$" + M.num(v) : (v > 1000 ? M.num(v) : v.toFixed(1));
            return `<div class="cell"><b>${shown}</b><span>${i.name_ar} · ${i.year}${i.unit && i.unit !== "US$" ? " · " + i.unit : ""}</span></div>`;
          }).join("")
        : `<div class="cell" style="grid-column:1/-1"><b>—</b><span>مؤشرات البنك الدولي هتظهر بعد أول تشغيل ناجح</span></div>`;
    }

    if (stats) {
      $("#dataStats").innerHTML = `
        <div class="cell"><b>${M.num(stats.active_listings)}</b><span>وحدة نشطة</span></div>
        <div class="cell"><b>${M.num(stats.runs)}</b><span>تشغيل للمُجمِّع</span></div>
        <div class="cell"><b>${M.num(stats.saved_searches)}</b><span>بحث محفوظ</span></div>
        <div class="cell"><b>${stats.last_refresh ? M.timeAgo(stats.last_refresh) : "—"}</b><span>آخر تحديث</span></div>`;
    }

    if (runs && runs.length) {
      $("#runsTable").querySelector("tbody").innerHTML = runs.map((r) => `
        <tr>
          <td class="mono">${M.dateShort(r.started_at)}</td>
          <td><span class="pill ${r.status === "ok" ? "rent" : r.status === "failed" ? "demo" : ""}">${STATUS[r.status] || r.status}</span></td>
          <td class="mono">${r.listings_inserted}</td>
          <td class="mono">${r.alerts_created}</td>
          <td class="mono">${r.areas_updated}</td>
          <td class="mono">${r.indicators}</td>
          <td class="tiny muted">${r.note || "—"}</td>
        </tr>`).join("");
    } else {
      $("#runsTable").querySelector("tbody").innerHTML = `<tr><td colspan="7">مفيش تشغيلات مسجلة لسه.</td></tr>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
