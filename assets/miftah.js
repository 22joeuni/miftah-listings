/* مفتاح — منطق الموقع. البيانات من data/listings.json، كل حاجة محسوبة في المتصفح. */
(function () {
  "use strict";

  var DATA_URL = "data/listings.json";
  var LS_SEARCHES = "miftah.searches.v1";
  var LS_LAST_SEEN = "miftah.lastSeen.v1";
  var MAX_COMPARE = 3;

  var state = {
    listings: [],
    updatedAt: null,
    note: "",
    compare: [],
    filters: { purpose: "", area: "", min: "", max: "", size: "", rooms: "", finish: "", sort: "new" }
  };

  var $ = function (s) { return document.querySelector(s); };
  var esc = function (v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---------- helpers ---------- */
  function nfmt(n) {
    if (n == null || isNaN(n)) return "—";
    return new Intl.NumberFormat("en-US").format(Math.round(n));
  }
  function egp(n, purpose) {
    if (n == null || isNaN(n)) return "—";
    var base = nfmt(n) + " ج.م";
    return purpose === "rent" ? base + " / شهر" : base;
  }
  function ppm(l) {
    if (!l.price || !l.size) return null;
    return l.price / l.size;
  }
  function ppmTxt(l) {
    var v = ppm(l);
    if (v == null) return "—";
    return nfmt(v) + " ج.م/م²" + (l.purpose === "rent" ? " شهريًا" : "");
  }
  function median(arr) {
    if (!arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function fmtDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d)) return esc(iso);
    return d.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
  }
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }

  /* ---------- filters <-> url ---------- */
  var KEYS = { purpose: "p", area: "a", min: "mn", max: "mx", size: "sz", rooms: "r", finish: "f", sort: "s" };
  function filtersFromHash() {
    var out = { purpose: "", area: "", min: "", max: "", size: "", rooms: "", finish: "", sort: "new" };
    var h = location.hash.replace(/^#/, "");
    if (!h) return out;
    new URLSearchParams(h).forEach(function (v, k) {
      for (var key in KEYS) if (KEYS[key] === k && v !== "") out[key] = v;
    });
    return out;
  }
  function hashFromFilters(f) {
    var p = new URLSearchParams();
    for (var key in KEYS) if (f[key] && !(key === "sort" && f[key] === "new")) p.set(KEYS[key], f[key]);
    var s = p.toString();
    return s ? "#" + s : "";
  }
  function syncFormFromState() {
    var f = state.filters;
    $("#fPurpose").value = f.purpose || "";
    $("#fArea").value = f.area || "";
    $("#fMin").value = f.min || "";
    $("#fMax").value = f.max || "";
    $("#fSize").value = f.size || "";
    $("#fRooms").value = f.rooms || "";
    $("#fFinish").value = f.finish || "";
    $("#fSort").value = f.sort || "new";
  }
  function readForm() {
    state.filters = {
      purpose: $("#fPurpose").value,
      area: $("#fArea").value,
      min: $("#fMin").value,
      max: $("#fMax").value,
      size: $("#fSize").value,
      rooms: $("#fRooms").value,
      finish: $("#fFinish").value,
      sort: $("#fSort").value
    };
  }

  /* ---------- filtering ---------- */
  function matches(l, f) {
    if (f.purpose && l.purpose !== f.purpose) return false;
    if (f.area && l.area !== f.area) return false;
    if (f.min && Number(l.price) < Number(f.min)) return false;
    if (f.max && Number(l.price) > Number(f.max)) return false;
    if (f.size && Number(l.size) < Number(f.size)) return false;
    if (f.rooms && Number(l.rooms) < Number(f.rooms)) return false;
    if (f.finish && l.finishing !== f.finish) return false;
    return true;
  }
  function sortListings(arr, sort) {
    var a = arr.slice();
    if (sort === "price_asc") a.sort(function (x, y) { return x.price - y.price; });
    else if (sort === "price_desc") a.sort(function (x, y) { return y.price - x.price; });
    else if (sort === "size_desc") a.sort(function (x, y) { return y.size - x.size; });
    else if (sort === "ppm_asc") a.sort(function (x, y) { return (ppm(x) || 1e12) - (ppm(y) || 1e12); });
    else if (sort === "ppm_desc") a.sort(function (x, y) { return (ppm(y) || 0) - (ppm(x) || 0); });
    else a.sort(function (x, y) { return String(y.added_at).localeCompare(String(x.added_at)); });
    return a;
  }
  function visible() {
    return sortListings(state.listings.filter(function (l) { return matches(l, state.filters); }), state.filters.sort);
  }

  /* ---------- render ---------- */
  function renderStats() {
    var sale = state.listings.filter(function (l) { return l.purpose === "sale" && ppm(l); });
    var areas = {};
    state.listings.forEach(function (l) { if (l.area) areas[l.area] = 1; });
    $("#statUnits").textContent = nfmt(state.listings.length);
    $("#statAreas").textContent = nfmt(Object.keys(areas).length);
    var m = median(sale.map(ppm));
    $("#statMedian").textContent = m ? nfmt(m) + " ج.م" : "—";
    var d = state.updatedAt ? fmtDate(state.updatedAt) : "—";
    $("#statUpdated").textContent = d;
    $("#footUpdated").textContent = "آخر تحديث للبيانات: " + d;
  }

  function renderAreaOptions() {
    var sel = $("#fArea");
    var areas = Array.from(new Set(state.listings.map(function (l) { return l.area; }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b, "ar"); });
    var keep = sel.value;
    sel.innerHTML = '<option value="">كل المناطق</option>' + areas.map(function (a) {
      return '<option value="' + esc(a) + '">' + esc(a) + "</option>";
    }).join("");
    sel.value = keep || "";
  }

  function card(l) {
    var photo = l.photo
      ? '<img src="' + esc(l.photo) + '" alt="' + esc(l.title || l.area) + '" loading="lazy">'
      : '<img src="assets/placeholder.svg" alt="صورة افتراضية" loading="lazy">';
    var badges = '<div class="badges">' +
      '<span class="badge purpose">' + (l.purpose === "rent" ? "إيجار" : "بيع") + "</span>" +
      (l.example ? '<span class="badge example">مثال توضيحي</span>' : "") +
      "</div>";
    var specs = [];
    if (l.size) specs.push('<li>' + nfmt(l.size) + " م²</li>");
    if (l.rooms) specs.push("<li>" + nfmt(l.rooms) + " غرف</li>");
    if (l.baths) specs.push("<li>" + nfmt(l.baths) + " حمام</li>");
    if (l.floor) specs.push("<li>دور " + esc(l.floor) + "</li>");
    if (l.finishing) specs.push("<li>" + esc(l.finishing) + "</li>");
    var src = l.source_url
      ? '<a class="link-src" href="' + esc(l.source_url) + '" target="_blank" rel="noopener nofollow">افتح الإعلان الأصلي ↗</a>' +
        (l.source_name ? '<span class="added">المصدر: ' + esc(l.source_name) + "</span>" : "")
      : '<span class="no-src">مفيش لينك مصدر — الوحدة مضافة مباشرة</span>';
    var checked = state.compare.indexOf(l.id) !== -1 ? " checked" : "";
    return '<article class="card" data-id="' + esc(l.id) + '">' +
      '<div class="card-media">' + photo + badges + "</div>" +
      '<div class="card-body">' +
        '<div class="card-top"><div class="price">' + egp(l.price, l.purpose) + "<small>سعر المتر: " + ppmTxt(l) + "</small></div></div>" +
        '<h3 class="card-title">' + esc(l.title || "وحدة في " + l.area) + "</h3>" +
        '<p class="card-loc">' + esc(l.area || "") + (l.city ? " · " + esc(l.city) : "") + (l.property_type ? " · " + esc(l.property_type) : "") + "</p>" +
        '<ul class="specs">' + specs.join("") + "</ul>" +
        '<div class="card-foot">' + src +
          '<label class="cmp"><input type="checkbox" data-cmp="' + esc(l.id) + '"' + checked + "> قارن</label>" +
        "</div>" +
        '<span class="added">أضيفت: ' + fmtDate(l.added_at) + "</span>" +
      "</div></article>";
  }

  function renderGrid() {
    var list = visible();
    var grid = $("#grid");
    grid.innerHTML = list.map(card).join("");
    $("#empty").hidden = list.length > 0;
    var total = state.listings.length;
    $("#resultCount").textContent = list.length === total
      ? total + " وحدة معروضة"
      : list.length + " من " + total + " وحدة";
  }

  function renderAreas() {
    var byArea = {};
    state.listings.forEach(function (l) {
      if (!l.area) return;
      (byArea[l.area] = byArea[l.area] || []).push(l);
    });
    var rows = Object.keys(byArea).map(function (a) {
      var list = byArea[a];
      var sale = list.filter(function (l) { return l.purpose === "sale" && ppm(l); });
      var p = sale.map(ppm);
      return {
        area: a,
        count: list.length,
        med: median(p),
        min: p.length ? Math.min.apply(null, p) : null,
        max: p.length ? Math.max.apply(null, p) : null
      };
    }).filter(function (r) { return r.med != null; }).sort(function (x, y) { return x.med - y.med; });
    var top = rows.length ? rows[rows.length - 1].med : 1;
    $("#areasTable").querySelector("tbody").innerHTML = rows.map(function (r) {
      return '<tr data-area="' + esc(r.area) + '">' +
        '<td class="area-name">' + esc(r.area) + "</td>" +
        "<td>" + r.count + "</td>" +
        '<td><div style="display:flex;align-items:center;gap:10px"><b>' + nfmt(r.med) + ' ج.م</b>' +
          '<div class="bar" style="flex:1"><span style="width:' + Math.max(6, (r.med / top) * 100).toFixed(1) + '%"></span></div></div></td>' +
        "<td>" + (r.min ? nfmt(r.min) : "—") + "</td>" +
        "<td>" + (r.max ? nfmt(r.max) : "—") + "</td>" +
      "</tr>";
    }).join("");
    $("#areasTable").querySelector("tbody").addEventListener("click", function (e) {
      var tr = e.target.closest("tr[data-area]");
      if (!tr) return;
      state.filters.area = tr.getAttribute("data-area");
      state.filters.purpose = state.filters.purpose || "sale";
      syncFormFromState(); pushUrl(); renderGrid();
      document.getElementById("listings").scrollIntoView({ behavior: "smooth" });
    });
  }

  /* ---------- compare ---------- */
  function renderTray() {
    var tray = $("#tray");
    tray.hidden = state.compare.length === 0;
    $("#trayCount").textContent = state.compare.length;
    $("#openCompare").disabled = state.compare.length < 2;
    $("#trayItems").innerHTML = state.compare.map(function (id) {
      var l = state.listings.find(function (x) { return x.id === id; });
      if (!l) return "";
      return "<span>" + esc((l.title || l.area || "").slice(0, 34)) + "</span>";
    }).join("");
  }

  function openCompare() {
    var picks = state.compare.map(function (id) {
      return state.listings.find(function (x) { return x.id === id; });
    }).filter(Boolean);
    if (picks.length < 2) return;
    var rows = [
      { k: "السعر", v: function (l) { return egp(l.price, l.purpose); } },
      { k: "سعر المتر", v: ppmTxt, best: function (l) { return ppm(l); }, low: true },
      { k: "المساحة", v: function (l) { return l.size ? nfmt(l.size) + " م²" : "—"; } },
      { k: "الغرف", v: function (l) { return l.rooms || "—"; } },
      { k: "الحمامات", v: function (l) { return l.baths || "—"; } },
      { k: "الدور", v: function (l) { return l.floor || "—"; } },
      { k: "التشطيب", v: function (l) { return l.finishing || "—"; } },
      { k: "النوع", v: function (l) { return l.property_type || "—"; } },
      { k: "المنطقة", v: function (l) { return (l.area || "—") + (l.city ? " · " + l.city : ""); } },
      { k: "الغرض", v: function (l) { return l.purpose === "rent" ? "إيجار" : "بيع"; } },
      { k: "أضيفت", v: function (l) { return fmtDate(l.added_at); } },
      { k: "المصدر", v: function (l) { return l.source_url ? "لينك متاح" : "مباشر"; } }
    ];
    var bestVal = {};
    rows.forEach(function (r) {
      if (!r.best) return;
      var vals = picks.map(r.best).filter(function (v) { return v != null; });
      if (vals.length > 1) bestVal[r.k] = Math.min.apply(null, vals);
    });
    var head = picks.map(function (l) {
      var img = l.photo ? '<img class="cmp-thumb" src="' + esc(l.photo) + '" alt="">' : '<img class="cmp-thumb" src="assets/placeholder.svg" alt="">';
      return "<th>" + img + esc(l.title || l.area) + "<br><span style='font-weight:500;color:var(--ink-3);font-size:12px'>" + esc(l.area || "") + "</span></th>";
    }).join("");
    var body = rows.map(function (r) {
      var tds = picks.map(function (l) {
        var v = r.v(l);
        var isBest = bestVal[r.k] != null && r.best && r.best(l) === bestVal[r.k];
        return '<td class="' + (isBest ? "best" : "") + '">' + (isBest ? esc(v) + " ✓" : esc(v)) + "</td>";
      }).join("");
      return '<tr><td class="rowlabel">' + r.k + "</td>" + tds + "</tr>";
    }).join("");
    $("#compareBody").innerHTML = '<table class="cmp-table"><thead><tr><th></th>' + head + "</tr></thead><tbody>" + body + "</tbody></table>" +
      '<p class="muted" style="font-size:12.5px;margin:14px 0 0">المقارنة محسوبة من الأرقام المكتوبة في كل وحدة. لو رقم مش مكتوب، بيظهر — ومش بيتخمّن.</p>';
    $("#compareModal").hidden = false;
  }

  /* ---------- saved searches ---------- */
  function loadSearches() {
    try { return JSON.parse(localStorage.getItem(LS_SEARCHES) || "[]"); } catch (e) { return []; }
  }
  function saveSearches(list) { localStorage.setItem(LS_SEARCHES, JSON.stringify(list)); }

  function renderSaved() {
    var list = loadSearches();
    var bar = $("#savedBar");
    bar.hidden = list.length === 0;
    var lastSeen = localStorage.getItem(LS_LAST_SEEN);
    $("#savedChips").innerHTML = list.map(function (s, i) {
      var fresh = lastSeen ? state.listings.filter(function (l) {
        return matches(l, s.filters) && l.added_at && new Date(l.added_at) > new Date(lastSeen);
      }).length : 0;
      return '<span class="chip" data-i="' + i + '">' + esc(s.name) +
        (fresh ? ' <b class="n">' + fresh + " جديد</b>" : "") +
        '<button class="rm" data-rm="' + i + '" title="امسح البحث">✕</button></span>';
    }).join("");
  }

  /* ---------- url ---------- */
  function pushUrl() {
    var h = hashFromFilters(state.filters);
    history.replaceState(null, "", h || location.pathname + location.search);
  }

  /* ---------- events ---------- */
  function bind() {
    $("#filters").addEventListener("input", function () {
      readForm(); pushUrl(); renderGrid();
    });
    $("#filters").addEventListener("submit", function (e) { e.preventDefault(); });
    $("#resetFilters").addEventListener("click", function () {
      setTimeout(function () {
        state.filters = { purpose: "", area: "", min: "", max: "", size: "", rooms: "", finish: "", sort: "new" };
        syncFormFromState(); pushUrl(); renderGrid();
      }, 0);
    });

    $("#grid").addEventListener("change", function (e) {
      var cb = e.target.closest("input[data-cmp]");
      if (!cb) return;
      var id = cb.getAttribute("data-cmp");
      if (cb.checked) {
        if (state.compare.length >= MAX_COMPARE) {
          cb.checked = false;
          toast("تقدر تقارن " + MAX_COMPARE + " وحدات كتير كده");
          return;
        }
        if (state.compare.indexOf(id) === -1) state.compare.push(id);
      } else {
        state.compare = state.compare.filter(function (x) { return x !== id; });
      }
      renderTray();
    });
    $("#openCompare").addEventListener("click", openCompare);
    $("#clearCompare").addEventListener("click", function () {
      state.compare = [];
      document.querySelectorAll("input[data-cmp]").forEach(function (c) { c.checked = false; });
      renderTray();
    });
    $("#closeCompare").addEventListener("click", function () { $("#compareModal").hidden = true; });
    $("#compareModal").addEventListener("click", function (e) {
      if (e.target === $("#compareModal")) $("#compareModal").hidden = true;
    });

    $("#saveSearch").addEventListener("click", function () {
      readForm();
      $("#saveName").value = describeFilters(state.filters);
      $("#saveModal").hidden = false;
      $("#saveName").focus();
    });
    $("#cancelSave").addEventListener("click", function () { $("#saveModal").hidden = true; });
    $("#confirmSave").addEventListener("click", function () {
      var name = ($("#saveName").value || "").trim() || describeFilters(state.filters);
      var list = loadSearches();
      list.push({ name: name, filters: state.filters, ts: new Date().toISOString() });
      saveSearches(list);
      $("#saveModal").hidden = true;
      renderSaved();
      toast("البحث اتحفظ في المتصفح");
    });

    $("#savedChips").addEventListener("click", function (e) {
      var rm = e.target.closest("[data-rm]");
      var list = loadSearches();
      if (rm) {
        list.splice(Number(rm.getAttribute("data-rm")), 1);
        saveSearches(list); renderSaved();
        return;
      }
      var chip = e.target.closest(".chip");
      if (!chip) return;
      var s = list[Number(chip.getAttribute("data-i"))];
      if (!s) return;
      state.filters = Object.assign({ purpose: "", area: "", min: "", max: "", size: "", rooms: "", finish: "", sort: "new" }, s.filters);
      syncFormFromState(); pushUrl(); renderGrid();
      document.getElementById("listings").scrollIntoView({ behavior: "smooth" });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { $("#compareModal").hidden = true; $("#saveModal").hidden = true; }
    });
    window.addEventListener("hashchange", function () {
      state.filters = filtersFromHash();
      syncFormFromState(); renderGrid();
    });
  }

  function describeFilters(f) {
    var parts = [];
    if (f.purpose) parts.push(f.purpose === "rent" ? "إيجار" : "بيع");
    if (f.area) parts.push(f.area);
    if (f.max) parts.push("لحد " + nfmt(f.max));
    if (f.size) parts.push(f.size + "م²+");
    if (f.rooms) parts.push(f.rooms + "+ غرف");
    return parts.length ? parts.join(" · ") : "كل الوحدات";
  }

  /* ---------- boot ---------- */
  fetch(DATA_URL, { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      state.listings = (data.listings || []).filter(function (l) { return l && l.id; });
      state.updatedAt = data.updated_at || null;
      state.note = data.note || "";
      state.filters = filtersFromHash();
      renderStats(); renderAreaOptions(); syncFormFromState(); renderGrid(); renderAreas(); renderSaved();
      bind();
      // علّم آخر زيارة بعد ما نحسب الجديد
      setTimeout(function () { localStorage.setItem(LS_LAST_SEEN, new Date().toISOString()); }, 1500);
    })
    .catch(function (err) {
      $("#grid").innerHTML = '<p class="empty">البيانات مش راضية تحمّل (' + esc(err.message) + "). جرّب تعمل ريفريش.</p>";
      $("#empty").hidden = true;
    });
})();
