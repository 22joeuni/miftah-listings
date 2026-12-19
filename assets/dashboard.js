/* ==========================================================================
   مفتاح — dashboard: saved searches + alerts, straight from Supabase
   ========================================================================== */
(function () {
  "use strict";
  const M = window.MIFTAH;
  const client = M.client;
  const $ = (s) => document.querySelector(s);

  function filtersText(s) {
    const bits = [];
    if (s.purpose) bits.push(M.PURPOSE_AR[s.purpose]);
    if (s.filters && s.filters.area) bits.push("منطقة محددة");
    if (s.rooms) bits.push(s.rooms + "+ غرف");
    if (s.min_size) bits.push("من " + s.min_size + " م²");
    if (s.min_price) bits.push("من " + M.price(s.min_price) + " ج.م");
    if (s.max_price) bits.push("لحد " + M.price(s.max_price) + " ج.م");
    return bits.length ? bits.join(" · ") : "كل الوحدات";
  }

  function searchLink(s) {
    const p = new URLSearchParams();
    if (s.purpose) p.set("purpose", s.purpose);
    if (s.area_id) p.set("area", s.area_id);
    if (s.rooms) p.set("rooms", s.rooms);
    if (s.min_size) p.set("size", s.min_size);
    if (s.min_price && s.max_price) p.set("price", s.min_price + "-" + s.max_price);
    else if (s.min_price) p.set("price", s.min_price + "-");
    else if (s.max_price) p.set("price", "0-" + s.max_price);
    return "index.html?" + p.toString() + "#listings";
  }

  async function load(session) {
    $("#signedOut").hidden = true;
    $("#signedIn").hidden = false;
    const email = session.user.email || "";
    $("#whoami").textContent = email.split("@")[0];
    $("#sinceLine").textContent = "الحساب: " + email + " · مسجّل دخول عبر Supabase Auth";

    const [{ data: searches }, { data: alerts }, { data: subs }] = await Promise.all([
      client.from("saved_searches").select("*").order("created_at", { ascending: false }),
      client.from("alerts").select("id,created_at,read_at,listing_id,listings(slug,title_ar,area_name_ar,price,purpose,size_sqm,rooms)").order("created_at", { ascending: false }).limit(20),
      client.from("subscribers").select("*").order("created_at", { ascending: false }).limit(1)
    ]);

    const unread = (alerts || []).filter((a) => !a.read_at).length;
    $("#dashStats").innerHTML = `
      <div class="cell"><b>${M.num((searches || []).length)}</b><span>بحث محفوظ</span></div>
      <div class="cell"><b>${M.num((alerts || []).length)}</b><span>تنبيه</span></div>
      <div class="cell"><b>${M.num(unread)}</b><span>غير مقروء</span></div>
      <div class="cell"><b>${subs && subs[0] ? subs[0].plan : "free"}</b><span>الخطة</span></div>`;

    $("#savedList").innerHTML = (searches || []).length
      ? searches.map((s) => `
        <div class="saved-item" data-id="${s.id}">
          <div class="txt">
            <b>${s.name}</b>
            <small>${filtersText(s)} · اتحفظ ${M.timeAgo(s.created_at)}</small>
            <small>آخر مطابقة: ${s.last_matched_at ? M.timeAgo(s.last_matched_at) : "لسه"}</small>
          </div>
          <a class="icon-btn" href="${searchLink(s)}" title="شوف النتائج" style="text-decoration:none">↗</a>
          <button class="icon-btn del" title="احذف البحث">✕</button>
        </div>`).join("")
      : `<div class="note">لسه مفيش بحوث محفوظة. اعمل فلتر من <a href="index.html#listings" style="color:#ffe1a0">الرئيسية</a> واضغط «احفظ البحث».</div>`;

    document.querySelectorAll("#savedList .del").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const row = btn.closest(".saved-item");
        const { error } = await client.from("saved_searches").delete().eq("id", row.dataset.id);
        if (error) { M.toast(error.message, "warn"); return; }
        row.remove();
        M.toast("اتحذف البحث");
      });
    });

    $("#alertList").innerHTML = (alerts || []).length
      ? alerts.map((a) => {
        const l = a.listings || {};
        return `<div class="alert-row ${a.read_at ? "" : "unread"}">
          ${a.read_at ? "" : '<span class="dot"></span>'}
          <div class="body">
            <b>${l.title_ar || "وحدة"}</b>
            <small>${l.area_name_ar || ""} · ${l.price ? M.price(l.price) + (l.purpose === "rent" ? " ج.م/شهر" : " ج.م") : ""} · ${M.timeAgo(a.created_at)}</small>
          </div>
          <a class="icon-btn" href="listing.html?id=${encodeURIComponent(l.slug || "")}" style="text-decoration:none">↗</a>
        </div>`;
      }).join("")
      : `<div class="note">مفيش تنبيهات لسه. أول ما المُجمِّع يلاقي وحدة مطابقة لبحث محفوظ، هتلاقيها هنا.</div>`;

    $("#markRead").hidden = unread === 0;
    $("#markRead").onclick = async () => {
      const ids = (alerts || []).filter((a) => !a.read_at).map((a) => a.id);
      if (!ids.length) return;
      const { error } = await client.from("alerts").update({ read_at: new Date().toISOString() }).in("id", ids);
      if (error) { M.toast(error.message, "warn"); return; }
      M.toast("تم");
      load(session);
    };

    $("#planBox").innerHTML = subs && subs[0]
      ? `خطة <b style="color:#ffe1a0">${subs[0].plan}</b> · ${subs[0].billing === "yearly" ? "سنوي" : "شهري"} · الحالة: ${subs[0].status}`
      : `مفيش خطة مسجّلة لحسابك — إنت على الخطة المجانية. <a href="plans.html" style="color:#ffe1a0">اشترك</a>`;
  }

  async function init() {
    M.renderHeader("لوحة التحكم");
    const session = await M.currentSession();
    if (!session) {
      $("#signedOut").hidden = false;
      $("#signInBtn").addEventListener("click", () => M.openAuth());
    } else {
      await load(session);
    }
    $("#signOutBtn").addEventListener("click", async () => {
      await client.auth.signOut();
      location.reload();
    });
    M.paintAuth();
    client.auth.onAuthStateChange((_e, s) => { if (s) load(s); });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
