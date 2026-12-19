/* ==========================================================================
   مفتاح — plans page (sign-up writes to public.subscribers)
   ========================================================================== */
(function () {
  "use strict";
  const M = window.MIFTAH;
  const client = M.client;
  const $ = (s) => document.querySelector(s);

  let billing = "monthly";

  const PLANS = [
    {
      id: "free", name: "مجاني", monthly: 0, tag: null,
      features: [["تصفح كل الوحدات", true], ["مقارنة سعر المتر", true], ["٢ بحث محفوظ", true], ["تنبيه أسبوعي", true], ["تصدير CSV", false]]
    },
    {
      id: "pro", name: "احترافي", monthly: 249, tag: "الأكثر اختيارًا",
      features: [["تصفح كل الوحدات", true], ["مقارنة سعر المتر", true], ["١٥ بحث محفوظ", true], ["تنبيه كل ٦ ساعات", true], ["تصدير CSV", true]]
    },
    {
      id: "business", name: "أعمال", monthly: 699, tag: null,
      features: [["كل ميزات الاحترافي", true], ["بحوث غير محدودة", true], ["تنبيهات + تصدير تلقائي", true], ["٥ حسابات فريق", true], ["دعم واتساب", true]]
    }
  ];

  function money(n) { return n === 0 ? "0" : M.num(n); }

  function render() {
    $("#plans").innerHTML = PLANS.map((p) => {
      const price = billing === "yearly" ? Math.round(p.monthly * 10) : p.monthly;
      return `
        <div class="plan ${p.id === "pro" ? "featured" : ""}">
          ${p.tag ? `<span class="ribbon">${p.tag}</span>` : ""}
          <h3>${p.name}</h3>
          <div class="price"><b>${money(price)}</b><small>ج.م / ${billing === "yearly" ? "سنة" : "شهر"}</small></div>
          <div class="tiny muted">${p.monthly === 0 ? "مجانًا للأبد" : (billing === "yearly" ? "بتدفع سنويًا — شهرين مجانًا" : "بتدفع شهريًا")}</div>
          <ul>
            ${p.features.map(([f, on]) => `<li class="${on ? "" : "off"}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                ${on ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M18 6L6 18M6 6l12 12"/>'}
              </svg>${f}</li>`).join("")}
          </ul>
          <button class="btn ${p.id === "pro" ? "btn-primary" : "btn-ghost"} btn-block" data-plan="${p.id}">
            ${p.id === "free" ? "ابدأ مجانًا" : "اشترك في " + p.name}
          </button>
        </div>`;
    }).join("");
    document.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => subscribe(b.dataset.plan)));
  }

  async function subscribe(planId) {
    const session = await M.currentSession();
    let email = session ? session.user.email : null;
    if (!email) {
      M.openAuth();
      M.toast("سجّل دخول الأول (أو اكتب بريدك) وبعدين اشترك", "warn");
      return;
    }
    const { error } = await client.from("subscribers").insert({
      user_id: session.user.id, email, plan: planId, billing, status: "demo"
    });
    if (error) { M.toast("مش قادرين نسجل الاشتراك: " + error.message, "warn"); return; }
    M.toast("اتسجل اشتراكك في " + (planId === "free" ? "الخطة المجانية" : "خطة " + (PLANS.find((p) => p.id === planId) || {}).name) + " (demo، بدون دفع)");
  }

  function init() {
    M.renderHeader("الخطط");
    render();
    document.querySelectorAll("#billingToggle button").forEach((b) => b.addEventListener("click", () => {
      billing = b.dataset.billing;
      document.querySelectorAll("#billingToggle button").forEach((x) => x.classList.toggle("active", x === b));
      render();
    }));
    M.paintAuth();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
