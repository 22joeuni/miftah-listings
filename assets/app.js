/* ==========================================================================
   مفتاح — home page: filters, listing grid, price comparison, area cards
   ========================================================================== */
(function () {
  "use strict";
  const M = window.MIFTAH;
  const client = M.client;

  const state = {
    purpose: "",
    area: "",
    price: "",
    size: "",
    rooms: "",
    q: "",
    sort: "newest",
    page: 0,
    pageSize: 9
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const PRICE_RANGES = {
    sale: [
      ["", "أي سعر"],
      ["0-2000000", "أقل من ٢ مليون"],
      ["2000000-4000000", "٢ – ٤ مليون"],
      ["4000000-7000000", "٤ – ٧ مليون"],
      ["7000000-12000000", "٧ – ١٢ مليون"],
      ["12000000-", "أكتر من ١٢ مليون"]
    ],
    rent: [
      ["", "أي سعر"],
      ["0-8000", "أقل من ٨ آلاف"],
      ["8000-15000", "٨ – ١٥ ألف"],
      ["15000-25000", "١٥ – ٢٥ ألف"],
      ["25000-", "أكتر من ٢٥ ألف"]
    ]
  };

  // ------------------------------------------------------------- data load --
  async function loadAreas() {
    const { data, error } = await client.from("areas").select("id,name_ar,city_ar").order("name_ar");
    if (error) { console.error(error); return []; }
    const opts = data.map((a) => `<option value="${a.id}">${a.name_ar} — ${a.city_ar}</option>`).join("");
    $("#areaSel").insertAdjacentHTML("beforeend", opts);
    $("#heroArea").insertAdjacentHTML("beforeend", opts);
    return data;
  }

  async function loadStats() {
    const { data } = await client.from("public_stats").select("*").single();
    if (!data) return;
    $$("[data-stat]").forEach((el) => {
      const v = data[el.dataset.stat];
      if (typeof v === "number") el.textContent = M.num(v);
    });
    if (data.last_refresh) {
      $("#lastRefresh").textContent = "آخر تحديث للبيانات: " + M.timeAgo(data.last_refresh);
    }
  }

  function priceFilter() {
    if (!state.price) return null;
    const [lo, hi] = state.price.split("-");
    return { lo: lo ? Number(lo) : null, hi: hi ? Number(hi) : null };
  }

  function buildQuery() {
    let q = client.from("listings")
      .select("id,slug,title_ar,purpose,property_type,area_id,area_name_ar,city_ar,price,size_sqm,price_per_sqm,rooms,bathrooms,finishing,art_seed,posted_at,is_demo", { count: "exact" })
      .eq("status", "active");
    if (state.purpose) q = q.eq("purpose", state.purpose);
    if (state.area) q = q.eq("area_id", state.area);
    if (state.rooms) q = q.gte("rooms", Number(state.rooms));
    if (state.size) q = q.gte("size_sqm", Number(state.size));
    const p = priceFilter();
    if (p) {
      if (p.lo !== null) q = q.gte("price", p.lo);
      if (p.hi !== null) q = q.lte("price", p.hi);
    }
    if (state.q) q = q.or(`title_ar.ilike.%${state.q}%,area_name_ar.ilike.%${state.q}%,description_ar.ilike.%${state.q}%`);
    const sorts = {
      newest: ["posted_at", false],
      price_asc: ["price", true],
      price_desc: ["price", false],
      sqm_asc: ["price_per_sqm", true]
    };
    const [col, asc] = sorts[state.sort] || sorts.newest;
    q = q.order(col, { ascending: asc, nullsFirst: false });
    const from = state.page * state.pageSize;
    return q.range(from, from + state.pageSize - 1);
  }

  function card(l) {
    return `
      <article class="listing-card" tabindex="0" data-slug="${l.slug}">
        <div class="listing-media">
          ${M.art(l.art_seed, l.purpose)}
          <div class="badges">
            <span class="pill ${l.purpose}">${M.PURPOSE_AR[l.purpose]}</span>
            <span class="pill">${M.TYPE_AR[l.property_type] || "شقة"}</span>
            ${l.is_demo ? '<span class="pill demo">تجريبي</span>' : ""}
          </div>
        </div>
        <div class="card-top">
          <div>
            <div class="card-title">${l.title_ar}</div>
            <div class="card-company">${l.area_name_ar} · ${l.city_ar}</div>
          </div>
        </div>
        <div class="price-line">
          <b>${M.price(l.price)}</b>
          <span>${l.purpose === "rent" ? "ج.م / شهر" : "ج.م"}</span>
        </div>
        <div class="price-sqm">${M.num(l.price_per_sqm)} ج.م للمتر</div>
        <div class="meta-row">
          <i><b>${l.size_sqm}</b> م²</i>
          <i><b>${l.rooms}</b> غرف</i>
          <i><b>${l.bathrooms}</b> حمام</i>
        </div>
        <div class="card-foot">
          <span>${M.timeAgo(l.posted_at)}</span>
          <span class="dot"></span>
          <span>${l.finishing || "—"}</span>
          <span class="source-badge">${l.is_demo ? "demo" : "live"}</span>
        </div>
      </article>`;
  }

  let loading = false;
  async function loadListings(reset) {
    if (loading) return;
    loading = true;
    if (reset) { state.page = 0; $("#grid").innerHTML = '<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>'; }
    const { data, error, count } = await buildQuery();
    loading = false;
    if (error) {
      console.error(error);
      $("#grid").innerHTML = `<div class="empty"><h3>حصلت مشكلة في تحميل الوحدات</h3><p>${error.message}</p></div>`;
      return;
    }
    if (reset) $("#grid").innerHTML = "";
    if (!data.length && reset) {
      $("#grid").innerHTML = `<div class="empty"><h3>مفيش وحدات بالفلتر ده</h3><p>جرّب توسّع السعر أو تشيل فلتر المنطقة.</p></div>`;
    }
    $("#grid").insertAdjacentHTML("beforeend", data.map(card).join(""));
    $("#resultCount").textContent = M.num(count || 0);
    $("#moreBtn").hidden = !count || (state.page + 1) * state.pageSize >= count;
    $$("#grid .listing-card").forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = "1";
      const go = () => { location.href = "listing.html?id=" + encodeURIComponent(el.dataset.slug); };
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    });
    syncUrl();
  }

  // ------------------------------------------------------------------ chart --
  async function loadMarket() {
    const { data, error } = await client.from("area_market").select("*").order("median_sale_sqm", { ascending: false });
    if (error) { console.error(error); return; }
    const rows = (data || []).filter((r) => r.median_sale_sqm);
    const max = Math.max(...rows.map((r) => Number(r.median_sale_sqm)), 1);
    $("#chart").innerHTML = rows.map((r) => `
      <div class="bar-row" data-area="${r.id}">
        <span class="name">${r.name_ar}</span>
        <span class="bar-track"><span class="bar-fill" data-w="${(Number(r.median_sale_sqm) / max * 100).toFixed(1)}"></span></span>
        <span class="val">${M.num(r.median_sale_sqm)} ج/م²</span>
      </div>`).join("");
    requestAnimationFrame(() => {
      $$(".bar-fill").forEach((el) => { el.style.width = el.dataset.w + "%"; });
    });
    $$(".bar-row").forEach((row) => row.addEventListener("click", () => {
      state.area = row.dataset.area;
      state.purpose = "sale";
      $("#areaSel").value = state.area;
      setPurpose("sale");
      $$(".bar-row").forEach((r) => r.classList.toggle("active", r === row));
      loadListings(true);
      document.getElementById("listings").scrollIntoView({ behavior: "smooth" });
    }));

    // hero chips
    const maadi = rows.find((r) => r.id === "maadi") || rows[0];
    if (maadi) $("#chipMedian").textContent = M.num(maadi.median_sale_sqm);
    const totalAmenities = (data || []).reduce((s, r) => s + (r.schools || 0) + (r.hospitals || 0) + (r.pharmacies || 0), 0);
    $("#chipAreas").textContent = M.num(totalAmenities);

    // area cards
    $("#areaGrid").innerHTML = (data || []).slice(0, 12).map((r) => `
      <div class="area-card" data-area="${r.id}">
        <h3>${r.name_ar}</h3>
        <div class="city">${r.city_ar} · ${M.num(r.sale_count)} للبيع · ${M.num(r.rent_count)} للإيجار</div>
        <div class="med">${r.median_sale_sqm ? M.num(r.median_sale_sqm) : "—"} <small>ج.م / م² وسيط</small></div>
        <div class="amen">
          <span>🏫 ${r.schools}</span><span>🏥 ${r.hospitals}</span><span>💊 ${r.pharmacies}</span>
          <span>🚇 ${r.metro_stations}</span><span>🛒 ${r.supermarkets}</span><span>☕ ${r.cafes}</span>
        </div>
      </div>`).join("");
    $$(".area-card").forEach((c) => c.addEventListener("click", () => {
      state.area = c.dataset.area;
      $("#areaSel").value = state.area;
      state.purpose = "";
      setPurpose("");
      loadListings(true);
      document.getElementById("listings").scrollIntoView({ behavior: "smooth" });
    }));
  }

  // ------------------------------------------------------------------- feed --
  async function loadFeed() {
    const { data } = await client.from("listings")
      .select("slug,title_ar,area_name_ar,price,purpose,art_seed")
      .eq("status", "active").order("posted_at", { ascending: false }).limit(4);
    if (!data) return;
    $("#feedRows").innerHTML = data.map((l, i) => `
      <div class="feed-row" style="animation-delay:${i * 90}ms">
        <span class="av" style="background:${["#f5c451", "#2dd4bf", "#ff8f6b", "#9deee6"][i % 4]}">${l.area_name_ar.slice(0, 1)}</span>
        <span class="txt"><b>${l.title_ar}</b><small>${l.area_name_ar}</small></span>
        <span class="tag">${M.price(l.price)}</span>
      </div>`).join("");
  }

  // ---------------------------------------------------------------- filters --
  function setPurpose(v) {
    state.purpose = v;
    $$("#purposeSeg button").forEach((b) => b.classList.toggle("active", b.dataset.purpose === v));
    $$("#heroPurpose button").forEach((b) => b.classList.toggle("active", b.dataset.purpose === v));
    const ranges = PRICE_RANGES[v || "sale"];
    $("#priceSel").innerHTML = ranges.map(([val, label]) => `<option value="${val}">${label}</option>`).join("");
    state.price = "";
  }

  function syncUrl() {
    const p = new URLSearchParams();
    ["purpose", "area", "price", "size", "rooms", "q", "sort"].forEach((k) => { if (state[k]) p.set(k, state[k]); });
    const s = p.toString();
    history.replaceState(null, "", s ? "?" + s : location.pathname);
  }

  function readUrl() {
    const p = new URLSearchParams(location.search);
    ["purpose", "area", "price", "size", "rooms", "q", "sort"].forEach((k) => { if (p.get(k)) state[k] = p.get(k); });
  }

  function bind() {
    $$("#purposeSeg button, #heroPurpose button").forEach((b) => b.addEventListener("click", () => {
      setPurpose(b.dataset.purpose);
      loadListings(true);
    }));
    $("#areaSel").addEventListener("change", (e) => { state.area = e.target.value; loadListings(true); });
    $("#heroArea").addEventListener("change", (e) => { state.area = e.target.value; $("#areaSel").value = state.area; });
    $("#heroGo").addEventListener("click", () => { loadListings(true); });
    $("#priceSel").addEventListener("change", (e) => { state.price = e.target.value; loadListings(true); });
    $("#sizeSel").addEventListener("change", (e) => { state.size = e.target.value; loadListings(true); });
    $("#sortSel").addEventListener("change", (e) => { state.sort = e.target.value; loadListings(true); });
    $("#roomChips").addEventListener("click", (e) => {
      const b = e.target.closest(".chip"); if (!b) return;
      $$("#roomChips .chip").forEach((c) => c.classList.remove("active"));
      b.classList.add("active");
      state.rooms = b.dataset.rooms;
      loadListings(true);
    });
    let t;
    $("#q").addEventListener("input", (e) => {
      clearTimeout(t);
      t = setTimeout(() => { state.q = e.target.value.trim(); loadListings(true); }, 350);
    });
    $("#moreBtn").addEventListener("click", () => { state.page++; loadListings(false); });
    $("#resetBtn").addEventListener("click", () => {
      Object.assign(state, { purpose: "", area: "", price: "", size: "", rooms: "", q: "", sort: "newest", page: 0 });
      $("#q").value = ""; $("#areaSel").value = ""; $("#sizeSel").value = ""; $("#sortSel").value = "newest";
      $$("#roomChips .chip").forEach((c, i) => c.classList.toggle("active", i === 0));
      setPurpose("");
      loadListings(true);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT") { e.preventDefault(); $("#q").focus(); }
    });

    // save search -> needs a session
    $("#saveSearchBtn").addEventListener("click", async () => {
      const session = await M.currentSession();
      if (!session) {
        M.toast("سجّل دخول الأول عشان نحفظ البحث", "warn");
        M.openAuth();
        return;
      }
      const label = [
        state.purpose ? M.PURPOSE_AR[state.purpose] : "كل الوحدات",
        state.area ? ($("#areaSel").selectedOptions[0]?.textContent || "").split(" — ")[0] : "كل المناطق",
        state.rooms ? state.rooms + "+ غرف" : "",
        state.price ? ($("#priceSel").selectedOptions[0]?.textContent || "") : ""
      ].filter(Boolean).join(" · ");
      const p = priceFilter();
      const { error } = await client.from("saved_searches").insert({
        user_id: session.user.id,
        name: label,
        purpose: state.purpose || null,
        area_id: state.area || null,
        min_price: p && p.lo, max_price: p && p.hi,
        min_size: state.size ? Number(state.size) : null,
        rooms: state.rooms ? Number(state.rooms) : null,
        filters: { ...state }
      });
      if (error) { M.toast("مش قادرين نحفظ البحث: " + error.message, "warn"); return; }
      M.toast("اتحفظ البحث ✓ هتلاقيه في لوحة التحكم");
    });
  }

  async function init() {
    M.renderHeader("الرئيسية");
    readUrl();
    bind();
    await loadAreas();
    if (state.area) $("#areaSel").value = state.area;
    if (state.q) $("#q").value = state.q;
    setPurpose(state.purpose);
    await Promise.all([loadStats(), loadListings(true), loadMarket(), loadFeed()]);
    M.paintAuth();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
