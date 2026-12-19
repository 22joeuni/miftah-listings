/* ==========================================================================
   مفتاح — single listing page
   ========================================================================== */
(function () {
  "use strict";
  const M = window.MIFTAH;
  const client = M.client;
  const $ = (s) => document.querySelector(s);

  const slug = new URLSearchParams(location.search).get("id");

  function metaCell(label, value) {
    return `<div class="meta-cell"><span>${label}</span><b>${value}</b></div>`;
  }

  function render(l, area, similar) {
    const median = area && area.median_sale_sqm;
    const perSqm = Number(l.price_per_sqm);
    const delta = median && l.purpose === "sale" ? ((perSqm - median) / median) * 100 : null;
    const deltaText = delta === null ? "" :
      (delta <= 0
        ? `<span style="color:#9deee6">أرخص من وسيط ${area.name_ar} بنسبة ${Math.abs(delta).toFixed(0)}%</span>`
        : `<span style="color:#ffc4ad">أغلى من وسيط ${area.name_ar} بنسبة ${delta.toFixed(0)}%</span>`);

    $("#page").innerHTML = `
      <div class="tiny muted" style="margin-bottom:14px">
        <a href="index.html">الرئيسية</a> › <a href="index.html?area=${l.area_id}">${l.area_name_ar}</a> › ${M.PURPOSE_AR[l.purpose]}
      </div>

      <div style="display:grid;grid-template-columns:1.25fr .75fr;gap:22px;align-items:start" class="detail-grid">
        <div>
          <div class="listing-media" style="margin:0;border-radius:22px;aspect-ratio:16/9">
            ${M.art(l.art_seed, l.purpose)}
            <div class="badges">
              <span class="pill ${l.purpose}">${M.PURPOSE_AR[l.purpose]}</span>
              <span class="pill">${M.TYPE_AR[l.property_type] || "شقة"}</span>
              ${l.is_demo ? '<span class="pill demo">بيانات تجريبية</span>' : ""}
            </div>
          </div>

          <div style="margin-top:24px">
            <h1 style="font-size:clamp(22px,3vw,30px)">${l.title_ar}</h1>
            <div class="muted" style="margin-top:6px">${l.area_name_ar} · ${l.city_ar} · أضيفت ${M.timeAgo(l.posted_at)}</div>
          </div>

          <div class="price-line" style="margin-top:18px">
            <b style="font-size:30px">${M.price(l.price)}</b>
            <span>${l.purpose === "rent" ? "ج.م / شهر" : "ج.م"}</span>
            <span class="price-sqm" style="margin-inline-start:10px">${M.num(perSqm)} ج.م / م²</span>
          </div>
          ${deltaText ? `<div class="tiny" style="margin-top:4px">${deltaText}</div>` : ""}

          <div class="meta-grid" style="margin-top:22px;grid-template-columns:repeat(3,1fr)">
            ${metaCell("المساحة", M.num(l.size_sqm) + " م²")}
            ${metaCell("الغرف", l.rooms)}
            ${metaCell("الحمامات", l.bathrooms)}
            ${metaCell("الدور", l.floor === 0 ? "أرضي" : (l.floor || "—"))}
            ${metaCell("التشطيب", l.finishing || "—")}
            ${metaCell("مفروشة", l.furnished ? "نعم" : "لا")}
            ${metaCell("سنة التسليم", l.delivery_year || "جاهزة")}
            ${metaCell("النوع", M.TYPE_AR[l.property_type] || "شقة")}
            ${metaCell("الكود", l.slug)}
          </div>

          <h4 style="margin:26px 0 8px;color:var(--muted);font-size:13px">الوصف</h4>
          <p style="color:#c8d2e4;font-size:14.5px;line-height:1.9">${l.description_ar || ""}</p>

          <h4 style="margin:22px 0 10px;color:var(--muted);font-size:13px">المميزات</h4>
          <div class="card-tags">${(l.features || []).map((f) => `<span class="tag-pill cat">${f}</span>`).join("")}</div>

          ${l.is_demo ? `
          <div class="banner-demo" style="margin-top:26px">
            <span>⚠️</span>
            <div><b>الوحدة دي تجريبية.</b> مش إعلان حقيقي ومفيش مالك وراها. الغرض منها إنها توضّح شكل المنصة وطريقة الفلترة والتنبيهات.
              <a href="data.html" style="color:#ffc4ad;text-decoration:underline">التفاصيل</a></div>
          </div>` : ""}
        </div>

        <aside>
          <div class="dash-card">
            <h3>المنطقة: ${l.area_name_ar}</h3>
            <div class="tiny muted">أرقام حقيقية من OpenStreetMap</div>
            <div class="amen" style="margin-top:12px">
              <span>🏫 ${area ? area.schools : "—"} مدارس</span>
              <span>🏥 ${area ? area.hospitals : "—"} عيادات ومستشفيات</span>
              <span>💊 ${area ? area.pharmacies : "—"} صيدليات</span>
              <span>🚇 ${area ? area.metro_stations : "—"} محطات مترو</span>
              <span>🛒 ${area ? area.supermarkets : "—"} سوبرماركت</span>
              <span>☕ ${area ? area.cafes : "—"} كافيهات</span>
            </div>
            <div class="stat-strip" style="grid-template-columns:1fr 1fr;margin-top:16px">
              <div class="cell"><b>${area && area.median_sale_sqm ? M.num(area.median_sale_sqm) : "—"}</b><span>وسيط سعر المتر (بيع)</span></div>
              <div class="cell"><b>${area && area.median_rent ? M.num(area.median_rent) : "—"}</b><span>وسيط الإيجار الشهري</span></div>
            </div>
            <a class="btn btn-ghost btn-block" style="margin-top:14px" href="index.html?area=${l.area_id}">كل وحدات ${l.area_name_ar}</a>
          </div>

          <div class="dash-card" style="margin-top:16px">
            <h3>عايز تنبيه لوحدة زي دي؟</h3>
            <p class="tiny muted">احفظ فلتر زي ده من الرئيسية، والتنبيه هيظهر هنا وفي لوحة التحكم أول ما تنزل وحدة مطابقة.</p>
            <button class="btn btn-primary btn-block" id="askSave">احفظ بحث زي ده</button>
          </div>
        </aside>
      </div>

      <h2 style="margin:44px 0 16px;font-size:22px">وحدات قريبة من نفس المنطقة</h2>
      <div class="listing-grid" id="similar">
        ${similar.map((s) => `
          <article class="listing-card" data-slug="${s.slug}">
            <div class="listing-media">${M.art(s.art_seed, s.purpose)}
              <div class="badges"><span class="pill ${s.purpose}">${M.PURPOSE_AR[s.purpose]}</span>${s.is_demo ? '<span class="pill demo">تجريبي</span>' : ""}</div>
            </div>
            <div class="card-title">${s.title_ar}</div>
            <div class="price-line"><b>${M.price(s.price)}</b><span>${s.purpose === "rent" ? "ج.م/شهر" : "ج.م"}</span></div>
            <div class="meta-row"><i><b>${s.size_sqm}</b> م²</i><i><b>${s.rooms}</b> غرف</i></div>
          </article>`).join("")}
      </div>`;

    document.querySelectorAll("#similar .listing-card").forEach((el) => {
      el.addEventListener("click", () => { location.href = "listing.html?id=" + encodeURIComponent(el.dataset.slug); });
    });
    $("#askSave").addEventListener("click", () => { location.href = "index.html?area=" + l.area_id + "&purpose=" + l.purpose; });
    if (window.innerWidth < 1100) {
      const g = document.querySelector(".detail-grid");
      if (g) g.style.gridTemplateColumns = "1fr";
    }
  }

  async function init() {
    M.renderHeader("");
    if (!slug) { location.replace("index.html"); return; }
    const { data, error } = await client.from("listings").select("*").eq("slug", slug).maybeSingle();
    if (error || !data) {
      $("#page").innerHTML = `<div class="empty"><h3>الوحدة مش موجودة</h3><p>يمكن اتشالت أو اللينك غلط.</p><a class="btn btn-ghost" href="index.html">رجوع للوحدات</a></div>`;
      M.paintAuth();
      return;
    }
    document.title = data.title_ar + " — مفتاح";
    const [{ data: areaRows }, { data: similar }] = await Promise.all([
      client.from("area_market").select("*").eq("id", data.area_id).limit(1),
      client.from("listings").select("slug,title_ar,purpose,price,size_sqm,rooms,art_seed,is_demo")
        .eq("status", "active").eq("area_id", data.area_id).neq("id", data.id).limit(3)
    ]);
    render(data, (areaRows || [])[0], similar || []);
    M.paintAuth();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
