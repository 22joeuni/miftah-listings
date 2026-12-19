/* ==========================================================================
   مفتاح — shared runtime: Supabase client, formatting, header, auth, art
   ========================================================================== */
(function () {
  "use strict";

  const cfg = window.MIFTAH_CONFIG;
  const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  // A magic link lands on the site root with the session in the hash; hand it
  // to the dashboard, keeping the hash so supabase-js can read it there.
  if (location.hash.indexOf("access_token=") !== -1 && !/dashboard\.html$/.test(location.pathname)) {
    location.replace("dashboard.html" + location.hash);
  }

  // ---------------------------------------------------------------- format --
  const nf = new Intl.NumberFormat("en-US");
  function num(n) { return nf.format(Math.round(Number(n) || 0)); }

  function price(n) {
    const v = Number(n) || 0;
    if (v >= 1000000) {
      const m = v / 1000000;
      return (m >= 10 ? m.toFixed(1) : m.toFixed(2)).replace(/\.0+$/, "") + " مليون";
    }
    return num(v);
  }

  function money(listing) {
    const v = price(listing.price);
    return listing.purpose === "rent" ? v + " ج.م/شهر" : v + " ج.م";
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    const then = new Date(iso).getTime();
    const mins = Math.max(1, Math.round((Date.now() - then) / 60000));
    if (mins < 60) return "منذ " + mins + " دقيقة";
    const hours = Math.round(mins / 60);
    if (hours < 24) return "منذ " + hours + " ساعة";
    const days = Math.round(hours / 24);
    if (days === 1) return "منذ يوم";
    if (days < 30) return "منذ " + days + " يوم";
    const months = Math.round(days / 30);
    return months <= 1 ? "منذ شهر" : "منذ " + months + " شهر";
  }

  function dateShort(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" });
  }

  const TYPE_AR = { apartment: "شقة", duplex: "دوبلكس", penthouse: "بنتهاوس", studio: "استوديو" };
  const PURPOSE_AR = { sale: "للبيع", rent: "للإيجار" };

  // ----------------------------------------------------------------- toast --
  function toast(msg, kind) {
    let stack = document.querySelector(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    const el = document.createElement("div");
    el.className = "toast";
    if (kind === "warn") el.style.borderColor = "rgba(255,143,107,.5)";
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(8px)"; }, 3200);
    setTimeout(() => el.remove(), 3800);
  }

  // ------------------------------------------------------------------- art --
  // Deterministic cover art: a generated facade, seeded per listing, so the
  // catalogue never pretends to have photos it does not have.
  const PALETTES = [
    { sky: ["#0b1424", "#16243c"], build: ["#1d2f4d", "#274064", "#16253c"], glow: "#f5c451", win: "#ffe1a0" },
    { sky: ["#14101f", "#241a33"], build: ["#2c2340", "#3a2d54", "#221a31"], glow: "#ff8f6b", win: "#ffd0bd" },
    { sky: ["#0d1a18", "#142a26"], build: ["#1d3a34", "#285248", "#162b27"], glow: "#2dd4bf", win: "#9deee6" },
    { sky: ["#1a1510", "#2a2015"], build: ["#3a2f20", "#4d3e2a", "#2b2318"], glow: "#f5c451", win: "#fff0c9" }
  ];

  function rngFrom(seed) {
    let s = (Number(seed) || 1) % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  function art(seed, purpose) {
    const r = rngFrom(seed || 7);
    const p = PALETTES[Math.floor(r() * PALETTES.length) % PALETTES.length];
    const W = 400, H = 250;
    const horizon = 205;
    let s = "";
    s += `<defs><linearGradient id="sky${seed}" x1="0" y1="0" x2="0" y2="1">` +
         `<stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient>` +
         `<radialGradient id="glow${seed}" cx="50%" cy="88%" r="70%">` +
         `<stop offset="0" stop-color="${p.glow}" stop-opacity=".34"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient></defs>`;
    s += `<rect width="${W}" height="${H}" fill="url(#sky${seed})"/>`;
    s += `<circle cx="${60 + r() * 280}" cy="${40 + r() * 40}" r="${16 + r() * 10}" fill="${p.glow}" opacity=".18"/>`;
    s += `<rect y="${horizon}" width="${W}" height="${H - horizon}" fill="${p.build[2]}" opacity=".55"/>`;
    s += `<rect width="${W}" height="${H}" fill="url(#glow${seed})"/>`;

    // skyline behind
    for (let i = 0; i < 7; i++) {
      const bw = 34 + r() * 46;
      const bh = 50 + r() * 90;
      const x = r() * (W - bw);
      s += `<rect x="${x.toFixed(1)}" y="${(horizon - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${p.build[0]}" opacity=".55"/>`;
    }

    // the building in front
    const fw = 150 + r() * 90;
    const fh = 120 + r() * 70;
    const fx = (W - fw) / 2 + (r() - 0.5) * 40;
    const fy = horizon - fh;
    s += `<rect x="${fx.toFixed(1)}" y="${fy.toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}" rx="4" fill="${p.build[1]}"/>`;
    s += `<rect x="${(fx + 10).toFixed(1)}" y="${(fy - 10).toFixed(1)}" width="${(fw - 20).toFixed(1)}" height="10" rx="3" fill="${p.build[2]}"/>`;

    // windows
    const cols = Math.max(3, Math.floor(fw / 30));
    const rows = Math.max(3, Math.floor(fh / 30));
    const gapX = fw / cols, gapY = fh / rows;
    for (let c = 0; c < cols; c++) {
      for (let w = 0; w < rows; w++) {
        const lit = r() > 0.62;
        const x = fx + c * gapX + gapX * 0.22;
        const y = fy + w * gapY + gapY * 0.22;
        s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(gapX * 0.56).toFixed(1)}" height="${(gapY * 0.46).toFixed(1)}" rx="1.5" fill="${lit ? p.win : "#0a1220"}" opacity="${lit ? (0.55 + r() * 0.45).toFixed(2) : 0.55}"/>`;
      }
    }
    // balcony rail
    s += `<rect x="${fx.toFixed(1)}" y="${(fy + fh * 0.46).toFixed(1)}" width="${fw.toFixed(1)}" height="3" fill="#0a1220" opacity=".65"/>`;

    // palms / street
    for (let i = 0; i < 3; i++) {
      const px = r() * W;
      const ph = 26 + r() * 26;
      s += `<rect x="${px.toFixed(1)}" y="${(horizon + 6 - ph).toFixed(1)}" width="2" height="${ph.toFixed(1)}" fill="#0a1220" opacity=".7"/>`;
      s += `<circle cx="${px.toFixed(1)}" cy="${(horizon + 4 - ph).toFixed(1)}" r="${(6 + r() * 5).toFixed(1)}" fill="#0a1220" opacity=".55"/>`;
    }
    if (purpose === "rent") {
      s += `<rect y="${H - 26}" width="${W}" height="26" fill="#060b14" opacity=".5"/>`;
      s += `<rect y="${H - 26}" width="${W}" height="1" fill="${p.glow}" opacity=".25"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="صورة توضيحية مولّدة للوحدة">${s}</svg>`;
  }

  // ---------------------------------------------------------------- header --
  const NAV = [
    ["index.html", "الرئيسية"],
    ["index.html#areas", "المناطق"],
    ["index.html#compare", "أسعار المتر"],
    ["dashboard.html", "لوحة التحكم"],
    ["plans.html", "الخطط"],
    ["data.html", "شفافية البيانات"]
  ];

  function renderHeader(active) {
    const host = document.querySelector("[data-header]");
    if (!host) return;
    host.innerHTML = `
      <header class="site-header">
        <div class="container">
          <a class="brand" href="index.html">
            <span class="brand-mark"><span>م</span></span>
            <span>مفتاح<span class="brand-sub">MIFTAH · عقارات مصر</span></span>
          </a>
          <nav class="nav" id="nav">
            ${NAV.map(([href, label]) =>
              `<a href="${href}" class="${active === label ? "active" : ""}">${label}</a>`).join("")}
          </nav>
          <div class="header-cta">
            <a class="btn btn-ghost btn-sm" data-auth-link href="dashboard.html">دخول</a>
            <a class="btn btn-primary btn-sm" href="index.html#listings">اتفرج على الوحدات</a>
            <button class="menu-toggle" id="menuToggle" aria-label="القائمة">☰</button>
          </div>
        </div>
      </header>`;
    const toggle = document.getElementById("menuToggle");
    if (toggle) toggle.addEventListener("click", () => document.getElementById("nav").classList.toggle("open"));
  }

  async function currentSession() {
    let { data } = await client.auth.getSession();
    if (!data.session) {
      // supabase-js can still be reading the stored session on a fresh load
      await new Promise((r) => setTimeout(r, 450));
      ({ data } = await client.auth.getSession());
    }
    return data.session || null;
  }

  async function paintAuth() {
    const session = await currentSession();
    document.querySelectorAll("[data-auth-link]").forEach((el) => {
      if (session) {
        el.textContent = (session.user.email || "").split("@")[0];
        el.href = "dashboard.html";
        el.title = session.user.email;
      } else {
        el.textContent = "دخول";
        el.href = "#";
        el.onclick = (e) => { e.preventDefault(); openAuth(); };
      }
    });
    document.querySelectorAll("[data-when=signed-in]").forEach((el) => el.hidden = !session);
    document.querySelectorAll("[data-when=signed-out]").forEach((el) => el.hidden = !!session);
    return session;
  }

  // ------------------------------------------------------------- auth modal --
  function ensureModal() {
    let m = document.getElementById("authModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "authModal";
    m.className = "modal-backdrop";
    m.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="authTitle">
        <h3 id="authTitle">دخول بحسابك</h3>
        <p>اكتب بريدك وهنبعتلك رابط دخول سريع (magic link) من غير كلمة سر.</p>
        <form id="authForm">
          <div class="field">
            <label for="authEmail">البريد الإلكتروني</label>
            <input class="input" id="authEmail" type="email" required placeholder="you@example.com" dir="ltr">
          </div>
          <div class="foot">
            <button class="btn btn-primary btn-block" type="submit" id="authSubmit">ابعتلي الرابط</button>
          </div>
        </form>
        <div class="note" id="authNote">
          الرابط بيوديك على لوحة التحكم، وهتلاقي بحثك المحفوظ مستني هناك.
        </div>
        <div class="foot"><button class="btn btn-ghost btn-block" type="button" id="authClose">إلغاء</button></div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener("click", (e) => { if (e.target === m) closeAuth(); });
    m.querySelector("#authClose").addEventListener("click", closeAuth);
    m.querySelector("#authForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = m.querySelector("#authEmail").value.trim();
      const btn = m.querySelector("#authSubmit");
      const note = m.querySelector("#authNote");
      btn.disabled = true;
      btn.textContent = "بنجهز الرابط…";
      const redirect = cfg.siteUrl;
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirect, shouldCreateUser: true }
      });
      btn.disabled = false;
      btn.textContent = "ابعتلي الرابط";
      if (error) {
        note.textContent = "مش عارفين نبعت الرابط: " + error.message;
        note.style.color = "#ffb0c0";
      } else {
        note.innerHTML = "بعتنالك رابط على <b dir=ltr>" + email + "</b>. افتحه من نفس الجهاز وهتدخل على طول.";
        note.style.color = "#ffe1a0";
        m.querySelector("#authForm").reset();
      }
    });
    return m;
  }

  function openAuth() { ensureModal().classList.add("open"); }
  function closeAuth() { const m = document.getElementById("authModal"); if (m) m.classList.remove("open"); }

  // ---------------------------------------------------------------- boot ----
  window.MIFTAH = {
    client, num, price, money, timeAgo, dateShort, toast, art,
    TYPE_AR, PURPOSE_AR, renderHeader, paintAuth, currentSession, openAuth, closeAuth, cfg
  };
})();
