/* ZipRide — bike taxi / auto / cab booking demo (front-end only, simulated backend). */
(() => {
  "use strict";
  const D = window.ZIP_DATA;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  // ---------------- Storage ----------------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("zipride." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("zipride." + k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem("zipride." + k); } catch {} },
  };

  const state = {
    user: store.get("user", null),
    wallet: store.get("wallet", 200),
    history: store.get("history", []),
    capStats: store.get("capStats", { day: today(), earnings: 0, trips: 0 }),
    mode: "rider",
    pickup: null,
    drop: null,
    activeInput: "drop",
    vehicle: "bike",
    pay: "Cash",
    coupon: null,
    route: null,
    ride: null,
    rating: 0,
    tip: 0,
    timers: [],
    anim: null,
  };
  if (state.capStats.day !== today()) state.capStats = { day: today(), earnings: 0, trips: 0 };

  function today() { return new Date().toISOString().slice(0, 10); }
  function persist() {
    store.set("wallet", state.wallet);
    store.set("history", state.history);
    store.set("capStats", state.capStats);
  }
  const rupee = (n) => "₹" + Math.round(n);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // ---------------- Toast / timers ----------------
  let toastT;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function later(fn, ms) { const id = setTimeout(fn, ms); state.timers.push(id); return id; }
  function clearAll() {
    state.timers.forEach(clearTimeout);
    state.timers = [];
    if (state.anim) { cancelAnimationFrame(state.anim.raf); state.anim = null; }
  }

  // ---------------- Geo helpers ----------------
  function haversine(a, b) {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // A plausible "road-like" path: a curved line with small jitter.
  function makePath(a, b, n = 48) {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const dx = b[1] - a[1], dy = b[0] - a[0];
    const bend = rand(-0.18, 0.18);
    const ctrl = [mid[0] - dx * bend, mid[1] + dy * bend];
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      let lat = u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0];
      let lng = u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1];
      if (i > 0 && i < n) { lat += rand(-1, 1) * 0.00025; lng += rand(-1, 1) * 0.00025; }
      pts.push([lat, lng]);
    }
    return pts;
  }
  function pathKm(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]); return d * 1.12; }
  function nearestPlaceName(ll) {
    let best = null, bd = Infinity;
    D.places.forEach((p) => { const d = haversine(ll, [p.lat, p.lng]); if (d < bd) { bd = d; best = p; } });
    return bd < 0.6 ? best.name : "Near " + best.area;
  }

  // ---------------- Pricing ----------------
  function fareFor(v, km, min) {
    const surge = surgeMultiplier();
    let f = (v.base + v.perKm * km + v.perMin * min) * surge;
    return Math.max(f, v.base + 10);
  }
  function surgeMultiplier() {
    const h = new Date().getHours();
    return (h >= 8 && h <= 10) || (h >= 17 && h <= 20) ? 1.2 : 1;
  }
  function applyCoupon(f) {
    const c = state.coupon && D.coupons[state.coupon];
    if (!c) return { final: f, off: 0 };
    const off = c.type === "pct" ? Math.min(f * c.value / 100, c.max) : Math.min(c.value, f - 10);
    return { final: f - off, off };
  }

  // ---------------- Map ----------------
  let map, layers = {};
  function initMap() {
    if (map) return;
    map = L.map("map", { zoomControl: false, attributionControl: true }).setView(D.city.center, 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "© OpenStreetMap",
    }).addTo(map);
    map.on("click", (e) => {
      if (state.mode !== "rider" || $("#sheet-home").classList.contains("hidden")) return;
      const ll = [e.latlng.lat, e.latlng.lng];
      setPlace(state.activeInput, { name: nearestPlaceName(ll), lat: ll[0], lng: ll[1] });
    });
  }
  const pinIcon = (cls) => L.divIcon({ className: "", html: `<div class="pin ${cls}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9] });
  const vehIcon = (emoji) => L.divIcon({ className: "", html: `<div class="veh-marker">${emoji}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  function clearLayer(k) { if (layers[k]) { map.removeLayer(layers[k]); delete layers[k]; } }
  function clearMap() { Object.keys(layers).forEach(clearLayer); }

  function drawPins() {
    clearLayer("pickup"); clearLayer("drop");
    if (state.pickup) layers.pickup = L.marker([state.pickup.lat, state.pickup.lng], { icon: pinIcon("green") }).addTo(map);
    if (state.drop) layers.drop = L.marker([state.drop.lat, state.drop.lng], { icon: pinIcon("red") }).addTo(map);
  }
  // Fit points into the part of the map not covered by the open bottom sheet.
  function fitTo(pts) {
    requestAnimationFrame(() => {
      const sheet = $$(".sheet").find((s) => !s.classList.contains("hidden"));
      const h = sheet ? sheet.offsetHeight : 0;
      map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 80], paddingBottomRight: [40, h + 30], maxZoom: 16 });
    });
  }
  const centerOn = (ll) => fitTo([[ll[0] - 0.004, ll[1] - 0.004], [ll[0] + 0.004, ll[1] + 0.004]]);

  // Idle bikes around the user for that "live" feel.
  function showNearbyVehicles(center) {
    clearLayer("nearby");
    const g = L.layerGroup();
    for (let i = 0; i < 6; i++) {
      L.marker([center[0] + rand(-0.012, 0.012), center[1] + rand(-0.012, 0.012)], { icon: vehIcon(pick(["🛵", "🛵", "🛺"])) }).addTo(g);
    }
    layers.nearby = g.addTo(map);
  }

  function animateAlong(marker, pts, ms, onProgress, onDone) {
    if (state.anim) cancelAnimationFrame(state.anim.raf);
    const start = performance.now();
    const step = (now) => {
      // rAF timestamps can precede `start` slightly, so clamp to [0, 1].
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      const fi = t * (pts.length - 1), i = Math.floor(fi), f = fi - i;
      const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
      marker.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      onProgress && onProgress(t);
      if (t < 1) state.anim = { raf: requestAnimationFrame(step) };
      else { state.anim = null; onDone && onDone(); }
    };
    state.anim = { raf: requestAnimationFrame(step) };
  }

  // ---------------- Screens / sheets ----------------
  const SHEETS = ["home", "select", "search", "ride", "done", "captain"];
  function showSheet(name) { SHEETS.forEach((s) => $("#sheet-" + s).classList.toggle("hidden", s !== name)); }
  function showScreen(id) { $$(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); }

  // ---------------- Login ----------------
  let demoOtp = "";
  function initLogin() {
    const phone = $("#phone"), name = $("#name"), btn = $("#btn-send-otp");
    const validate = () => {
      phone.value = phone.value.replace(/\D/g, "");
      btn.disabled = !(/^[6-9]\d{9}$/.test(phone.value) && name.value.trim().length > 1);
    };
    phone.addEventListener("input", validate);
    name.addEventListener("input", validate);
    btn.addEventListener("click", () => {
      demoOtp = String(Math.floor(1000 + Math.random() * 9000));
      $("#otp-phone").textContent = "+91 " + phone.value;
      $("#demo-otp").textContent = demoOtp;
      $("#login-step-phone").classList.add("hidden");
      $("#login-step-otp").classList.remove("hidden");
      $(".otp-boxes input").focus();
    });
    const boxes = $$(".otp-boxes input");
    boxes.forEach((b, i) => {
      b.addEventListener("input", () => {
        b.value = b.value.replace(/\D/g, "");
        if (b.value && boxes[i + 1]) boxes[i + 1].focus();
      });
      b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
    });
    $("#btn-verify").addEventListener("click", () => {
      const code = boxes.map((b) => b.value).join("");
      if (code !== demoOtp) { $("#otp-error").classList.remove("hidden"); return; }
      state.user = { name: name.value.trim(), phone: phone.value };
      store.set("user", state.user);
      enterApp();
    });
    $("#btn-change-number").addEventListener("click", () => {
      $("#login-step-otp").classList.add("hidden");
      $("#login-step-phone").classList.remove("hidden");
      boxes.forEach((b) => (b.value = ""));
      $("#otp-error").classList.add("hidden");
    });
  }

  function enterApp() {
    showScreen("screen-main");
    initMap();
    setTimeout(() => map.invalidateSize(), 50);
    const first = state.user.name.split(" ")[0];
    $("#greet-name").textContent = first;
    $("#drawer-name").textContent = state.user.name;
    $("#drawer-phone").textContent = "+91 " + state.user.phone;
    $("#drawer-avatar").textContent = first[0].toUpperCase();
    updateWalletBadge();
    goHome();
  }

  // ---------------- Rider: home ----------------
  function goHome() {
    clearAll();
    clearMap();
    state.mode = "rider";
    $("#mode-pill").textContent = "Rider";
    $("#btn-switch-mode").textContent = "🏍️ Switch to Captain mode";
    state.drop = null; state.route = null; state.ride = null; state.coupon = null;
    $("#drop-input").value = "";
    $("#coupon").value = ""; $("#coupon-msg").textContent = "";
    if (!state.pickup) {
      const p = D.places[0];
      state.pickup = { name: "Current location · " + p.area, lat: p.lat + 0.001, lng: p.lng - 0.001 };
    }
    $("#pickup-input").value = state.pickup.name;
    drawPins();
    showNearbyVehicles([state.pickup.lat, state.pickup.lng]);
    renderQuickPlaces();
    $("#suggestions").innerHTML = "";
    showSheet("home");
    centerOn([state.pickup.lat, state.pickup.lng]);
  }

  function renderQuickPlaces() {
    const recent = [];
    state.history.forEach((h) => { if (!recent.find((r) => r.name === h.drop.name)) recent.push(h.drop); });
    const items = (recent.length ? recent.slice(0, 3) : []).concat(D.places.slice(1, 5)).slice(0, 6);
    $("#quick-places").innerHTML = items.map((p, i) => `<button class="chip" data-i="${i}">${recent.includes(p) ? "🕘" : "📍"} ${p.name}</button>`).join("");
    $$("#quick-places .chip").forEach((c) => c.addEventListener("click", () => setPlace("drop", items[+c.dataset.i])));
  }

  function renderSuggestions(q) {
    q = q.trim().toLowerCase();
    const list = D.places.filter((p) => !q || p.name.toLowerCase().includes(q) || p.area.toLowerCase().includes(q)).slice(0, 6);
    $("#suggestions").innerHTML = list.map((p, i) =>
      `<li data-i="${D.places.indexOf(p)}"><span>📍</span><div><div class="s-name">${p.name}</div><div class="s-area">${p.area}, ${D.city.name}</div></div></li>`
    ).join("") || `<li class="muted">No matches — tap on the map instead</li>`;
    $$("#suggestions li[data-i]").forEach((li) => li.addEventListener("click", () => setPlace(state.activeInput, D.places[+li.dataset.i])));
  }

  function setPlace(which, p) {
    state[which] = { name: p.name, lat: p.lat, lng: p.lng };
    $("#" + which + "-input").value = p.name;
    $("#suggestions").innerHTML = "";
    drawPins();
    if (which === "pickup") { showNearbyVehicles([p.lat, p.lng]); state.activeInput = "drop"; $("#drop-input").focus(); }
    if (state.pickup && state.drop) {
      if (haversine([state.pickup.lat, state.pickup.lng], [state.drop.lat, state.drop.lng]) < 0.3) {
        toast("Pickup and drop are too close");
        return;
      }
      goSelect();
    } else centerOn([p.lat, p.lng]);
  }

  // ---------------- Rider: select vehicle ----------------
  function goSelect() {
    const a = [state.pickup.lat, state.pickup.lng], b = [state.drop.lat, state.drop.lng];
    const pts = makePath(a, b);
    const km = pathKm(pts);
    state.route = { pts, km };
    clearLayer("route"); clearLayer("nearby");
    layers.route = L.polyline(pts, { color: "#111", weight: 5, opacity: 0.85 }).addTo(map);
    drawPins();
    fitTo(pts);
    $("#route-summary").textContent = `${short(state.pickup.name)} → ${short(state.drop.name)}`;
    $("#route-meta").textContent = `${km.toFixed(1)} km` + (surgeMultiplier() > 1 ? " · ⚡ High demand, fares slightly higher" : "");
    renderVehicles();
    showSheet("select");
  }
  const short = (s) => (s.length > 22 ? s.slice(0, 21) + "…" : s);

  function tripMinutes(v) { return Math.max(4, Math.round((state.route.km / v.speed) * 60)); }

  function renderVehicles() {
    $("#vehicle-list").innerHTML = D.vehicles.map((v) => {
      const min = tripMinutes(v);
      const base = fareFor(v, state.route.km, min);
      const { final, off } = applyCoupon(base);
      const eta = Math.round(rand(2, 6));
      return `<button class="vehicle ${v.id === state.vehicle ? "on" : ""}" data-v="${v.id}">
        <div class="v-icon">${v.icon}</div>
        <div class="v-main"><div class="v-name">${v.name}${v.seats ? ` <span class="muted small">· 👤${v.seats}</span>` : ""}</div>
        <div class="v-desc">${eta} min away · ${v.desc}</div></div>
        <div class="v-price">${rupee(final)}${off ? `<div class="v-old">${rupee(base)}</div>` : ""}</div></button>`;
    }).join("");
    $$(".vehicle").forEach((el) => el.addEventListener("click", () => { state.vehicle = el.dataset.v; renderVehicles(); }));
    const v = D.vehicles.find((x) => x.id === state.vehicle);
    $("#btn-book").textContent = `Book ${v.name}`;
  }

  function currentQuote() {
    const v = D.vehicles.find((x) => x.id === state.vehicle);
    const min = tripMinutes(v);
    const base = fareFor(v, state.route.km, min);
    const { final, off } = applyCoupon(base);
    return { v, min, base, final: Math.round(final), off: Math.round(off) };
  }

  // ---------------- Rider: booking flow ----------------
  function book() {
    const q = currentQuote();
    if (state.pay === "Wallet" && state.wallet < q.final) { toast(`Wallet balance ${rupee(state.wallet)} is low — add money or pick Cash/UPI`); return; }
    state.ride = { ...q, otp: String(Math.floor(1000 + Math.random() * 9000)), pay: state.pay, coupon: state.coupon };
    $(".pulse span").textContent = q.v.icon;
    showSheet("search");
    later(assignCaptain, rand(2500, 4000));
  }

  function assignCaptain() {
    const r = state.ride;
    r.captain = pick(D.captains);
    const a = [state.pickup.lat, state.pickup.lng];
    const start = [a[0] + rand(-0.012, 0.012), a[1] + rand(-0.012, 0.012)];
    const approach = makePath(start, a, 30);
    r.approachMin = Math.max(2, Math.round(pathKm(approach) / r.v.speed * 60));

    $("#cap-name").textContent = r.captain.name;
    $("#cap-avatar").textContent = r.captain.name[0];
    $("#cap-meta").textContent = `★ ${r.captain.rating} · ${r.captain.trips.toLocaleString()} trips · ${r.v.id === "bike" || r.v.id === "parcel" ? r.captain.model : r.v.name}`;
    $("#cap-plate").textContent = r.captain.plate;
    $("#ride-otp").textContent = r.otp;
    $("#otp-tag").classList.remove("hidden");
    $("#ride-fare").textContent = `${rupee(r.final)} · ${r.pay}`;
    $("#btn-cancel-ride").classList.remove("hidden");
    showSheet("ride");
    toast(`${r.captain.name.split(" ")[0]} accepted your ride`);

    clearLayer("captain");
    layers.captain = L.marker(start, { icon: vehIcon(r.v.icon), zIndexOffset: 1000 }).addTo(map);
    clearLayer("approach");
    layers.approach = L.polyline(approach, { color: "#18a058", weight: 4, dashArray: "6 8" }).addTo(map);
    fitTo(approach.concat(state.route.pts));

    animateAlong(layers.captain, approach, 9000, (t) => {
      const left = Math.max(1, Math.ceil(r.approachMin * (1 - t)));
      $("#ride-status").textContent = `Captain arriving in ${left} min`;
      $("#eta-progress").style.width = t * 100 + "%";
    }, captainArrived);
  }

  function captainArrived() {
    clearLayer("approach");
    $("#ride-status").textContent = "Captain has arrived · share OTP " + state.ride.otp;
    toast("Your captain is at the pickup point");
    later(startTrip, 3000);
  }

  function startTrip() {
    const r = state.ride;
    r.startedAt = Date.now();
    $("#otp-tag").classList.add("hidden");
    $("#btn-cancel-ride").classList.add("hidden");
    toast("OTP verified · Ride started");
    $("#eta-progress").style.width = "0%";
    animateAlong(layers.captain, state.route.pts, 14000, (t) => {
      const left = Math.max(1, Math.ceil(r.min * (1 - t)));
      $("#ride-status").textContent = `On the way · ${left} min to drop`;
      $("#eta-progress").style.width = t * 100 + "%";
    }, finishTrip);
  }

  function finishTrip() {
    const r = state.ride;
    if (r.pay === "Wallet") { state.wallet -= r.final; updateWalletBadge(); }
    state.rating = 0; state.tip = 0;
    $$("#stars span").forEach((s) => s.classList.remove("on"));
    $$("#tip-row button").forEach((b) => b.classList.toggle("on", b.dataset.tip === "0"));
    renderReceipt();
    showSheet("done");
  }

  function renderReceipt() {
    const r = state.ride;
    const rows = [
      ["Ride fare", rupee(r.base)],
      ...(r.off ? [[`Coupon ${r.coupon}`, "−" + rupee(r.off)]] : []),
      ...(state.tip ? [["Tip for captain", rupee(state.tip)]] : []),
    ];
    $("#receipt").innerHTML =
      `<div class="r-row"><span>${r.v.icon} ${r.v.name} · ${state.route.km.toFixed(1)} km</span><span>${r.min} min</span></div>` +
      rows.map(([a, b]) => `<div class="r-row"><span>${a}</span><span>${b}</span></div>`).join("") +
      `<div class="r-row total"><span>Paid via ${r.pay}</span><span>${rupee(r.final + state.tip)}</span></div>`;
  }

  function completeAndSave() {
    const r = state.ride;
    if (state.tip && r.pay === "Wallet") {
      if (state.wallet >= state.tip) { state.wallet -= state.tip; } else { state.tip = 0; toast("Not enough wallet balance for tip"); }
    }
    state.history.unshift({
      id: Date.now(), date: new Date().toISOString(), vehicle: r.v.name, icon: r.v.icon,
      pickup: state.pickup, drop: state.drop, km: +state.route.km.toFixed(1),
      fare: r.final + state.tip, pay: r.pay, captain: r.captain.name, rating: state.rating,
    });
    state.history = state.history.slice(0, 50);
    persist(); updateWalletBadge();
    toast(state.rating ? "Thanks for rating!" : "Thanks for riding with ZipRide");
    state.pickup = { ...state.drop };
    goHome();
  }

  function cancelRide() {
    clearAll();
    clearLayer("captain"); clearLayer("approach");
    toast("Ride cancelled");
    goSelect();
  }

  // ---------------- Captain mode ----------------
  const cap = { req: null, phase: null };
  function enterCaptain() {
    clearAll(); clearMap();
    state.mode = "captain";
    $("#mode-pill").textContent = "Captain";
    $("#btn-switch-mode").textContent = "🧍 Switch to Rider mode";
    $("#online-toggle").checked = false;
    setOnline(false);
    renderCapStats();
    const c = D.places[1];
    cap.pos = [c.lat, c.lng];
    layers.me = L.marker(cap.pos, { icon: vehIcon("🛵"), zIndexOffset: 1000 }).addTo(map);
    showSheet("captain");
    centerOn(cap.pos);
  }
  function renderCapStats() {
    $("#cap-earnings").textContent = rupee(state.capStats.earnings);
    $("#cap-trips").textContent = `${state.capStats.trips} trip${state.capStats.trips === 1 ? "" : "s"} today`;
  }
  function setOnline(on) {
    $("#online-label").textContent = on ? "Online" : "Offline";
    $("#cap-request").classList.add("hidden");
    $("#cap-trip").classList.add("hidden");
    clearAll();
    if (on) {
      $("#cap-status").classList.remove("hidden");
      $("#cap-status").textContent = "You're online. Looking for ride requests nearby…";
      later(incomingRequest, rand(2500, 5000));
    } else {
      $("#cap-status").classList.remove("hidden");
      $("#cap-status").textContent = "Go online to start receiving ride requests.";
      clearLayer("req");
    }
  }
  function incomingRequest() {
    const near = D.places.slice().sort((a, b) => haversine(cap.pos, [a.lat, a.lng]) - haversine(cap.pos, [b.lat, b.lng]));
    const p = near[Math.floor(rand(0, 3))];
    let d = pick(D.places.filter((x) => x !== p));
    const pPos = [p.lat, p.lng], dPos = [d.lat, d.lng];
    const pts = makePath(pPos, dPos);
    const km = pathKm(pts);
    const v = D.vehicles[0];
    const fare = Math.round(fareFor(v, km, Math.round(km / v.speed * 60)));
    cap.req = { p, d, pts, km, fare, toPickup: haversine(cap.pos, pPos) };
    $("#req-fare").textContent = rupee(fare);
    $("#req-pickup").textContent = p.name;
    $("#req-drop").textContent = d.name;
    $("#req-meta").textContent = `${cap.req.toPickup.toFixed(1)} km to pickup · ${km.toFixed(1)} km trip · Cash`;
    $("#cap-status").classList.add("hidden");
    $("#cap-request").classList.remove("hidden");
    clearLayer("req");
    layers.req = L.layerGroup([
      L.marker(pPos, { icon: pinIcon("green") }), L.marker(dPos, { icon: pinIcon("red") }),
      L.polyline(pts, { color: "#111", weight: 4, opacity: 0.6, dashArray: "4 6" }),
    ]).addTo(map);
    fitTo(pts.concat([cap.pos]));
    const bar = $("#req-timer-bar");
    bar.style.transition = "none"; bar.style.width = "100%";
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = "width 15s linear"; bar.style.width = "0%"; }));
    cap.expire = later(() => declineRequest(true), 15000);
  }
  function declineRequest(expired) {
    clearTimeout(cap.expire);
    $("#cap-request").classList.add("hidden");
    clearLayer("req");
    toast(expired ? "Request expired" : "Request declined");
    $("#cap-status").classList.remove("hidden");
    $("#cap-status").textContent = "Looking for ride requests nearby…";
    later(incomingRequest, rand(3000, 6000));
  }
  function acceptRequest() {
    clearTimeout(cap.expire);
    $("#cap-request").classList.add("hidden");
    $("#cap-trip").classList.remove("hidden");
    const r = cap.req;
    const toP = makePath(cap.pos, [r.p.lat, r.p.lng], 30);
    setCapPhase("Heading to pickup · " + r.p.name, "Arrived at pickup", true);
    animateAlong(layers.me, toP, 7000, (t) => ($("#cap-progress").style.width = t * 100 + "%"), () => {
      cap.pos = [r.p.lat, r.p.lng];
      setCapPhase("At pickup · verify rider OTP", "Start ride", false);
      cap.phase = "start";
    });
    cap.phase = "toPickup";
  }
  function setCapPhase(status, btn, disabled) {
    $("#cap-trip-status").textContent = status;
    $("#btn-cap-next").textContent = btn;
    $("#btn-cap-next").disabled = disabled;
    $("#cap-progress").style.width = "0%";
  }
  function capNext() {
    const r = cap.req;
    if (cap.phase === "start") {
      setCapPhase("Riding to " + r.d.name, "Complete ride", true);
      cap.phase = "toDrop";
      animateAlong(layers.me, r.pts, 10000, (t) => ($("#cap-progress").style.width = t * 100 + "%"), () => {
        cap.pos = [r.d.lat, r.d.lng];
        $("#btn-cap-next").disabled = false;
        $("#cap-trip-status").textContent = `Reached drop · Collect ${rupee(r.fare)} cash`;
        cap.phase = "complete";
      });
    } else if (cap.phase === "complete") {
      const earned = Math.round(r.fare * 0.9);
      state.capStats.earnings += earned;
      state.capStats.trips += 1;
      persist(); renderCapStats();
      toast(`Trip complete · You earned ${rupee(earned)}`);
      clearLayer("req");
      $("#cap-trip").classList.add("hidden");
      $("#cap-status").classList.remove("hidden");
      $("#cap-status").textContent = "Looking for the next ride request…";
      later(incomingRequest, rand(3000, 6000));
    }
  }

  // ---------------- Drawer + modals ----------------
  function openDrawer(open) {
    $("#drawer").classList.toggle("open", open);
    $("#drawer-backdrop").classList.toggle("hidden", !open);
  }
  function updateWalletBadge() { $("#wallet-badge").textContent = rupee(state.wallet); }
  function modal(title, html) {
    $("#modal-title").textContent = title;
    $("#modal-body").innerHTML = html;
    $("#modal").classList.remove("hidden");
  }
  const closeModal = () => $("#modal").classList.add("hidden");

  function openHistory() {
    const h = state.history;
    modal("My rides", h.length ? h.map((x) => `
      <div class="history-item">
        <div class="h-top"><span>${x.icon} ${x.vehicle}</span><span>${rupee(x.fare)}</span></div>
        <div class="h-route">🟢 ${x.pickup.name}<br/>🔴 ${x.drop.name}</div>
        <div class="h-route">${new Date(x.date).toLocaleString()} · ${x.km} km · ${x.pay} · ${x.captain}${x.rating ? " · " + "★".repeat(x.rating) : ""}</div>
      </div>`).join("") : `<div class="empty">No rides yet. Your trips will show up here.</div>`);
  }
  function openWallet() {
    modal("ZipRide Wallet", `
      <div class="muted small">Available balance</div>
      <div class="wallet-bal" id="wallet-bal">${rupee(state.wallet)}</div>
      <div class="muted small">Add money (demo — no real payment)</div>
      <div class="amount-row">
        <button class="btn ghost small" data-add="100">+ ₹100</button>
        <button class="btn ghost small" data-add="200">+ ₹200</button>
        <button class="btn ghost small" data-add="500">+ ₹500</button>
      </div>
      <p class="hint small">Coupons: <b>ZIP50</b> (50% off up to ₹50), <b>FIRST</b> (₹30 off)</p>`);
    $$("#modal-body [data-add]").forEach((b) => b.addEventListener("click", () => {
      state.wallet += +b.dataset.add; persist(); updateWalletBadge();
      $("#wallet-bal").textContent = rupee(state.wallet);
      toast(`₹${b.dataset.add} added to wallet`);
    }));
  }
  function openSafety() {
    modal("Safety", `
      <p>🛡️ All captains are ID-verified and background-checked.</p>
      <p>🪖 Helmets are provided for pillion riders on every bike ride.</p>
      <p>🔗 Share your live trip with family from the ride screen.</p>
      <p>🚨 Use SOS during a ride to alert emergency contacts and our 24×7 safety team.</p>`);
  }

  // ---------------- Wire up events ----------------
  function bind() {
    ["pickup", "drop"].forEach((w) => {
      const el = $("#" + w + "-input");
      el.addEventListener("focus", () => { state.activeInput = w; el.select(); renderSuggestions(""); });
      el.addEventListener("input", () => renderSuggestions(el.value));
    });
    $("#btn-back-home").addEventListener("click", goHome);
    $$("#pay-seg button").forEach((b) => b.addEventListener("click", () => {
      state.pay = b.dataset.pay;
      $$("#pay-seg button").forEach((x) => x.classList.toggle("on", x === b));
      if (state.pay === "Wallet") toast(`Wallet balance: ${rupee(state.wallet)}`);
    }));
    $("#btn-apply-coupon").addEventListener("click", () => {
      const code = $("#coupon").value.trim().toUpperCase();
      if (D.coupons[code]) { state.coupon = code; $("#coupon-msg").textContent = "✅ " + D.coupons[code].label + " applied"; }
      else { state.coupon = null; $("#coupon-msg").textContent = code ? "❌ Invalid coupon" : ""; }
      renderVehicles();
    });
    $("#btn-book").addEventListener("click", book);
    $("#btn-cancel-search").addEventListener("click", () => { clearAll(); toast("Request cancelled"); showSheet("select"); });
    $("#btn-cancel-ride").addEventListener("click", cancelRide);
    $("#btn-call").addEventListener("click", () => toast(`Calling ${state.ride.captain.name} (masked number)…`));
    $("#btn-share").addEventListener("click", async () => {
      const text = `I'm on a ZipRide ${state.ride.v.name} with ${state.ride.captain.name} (${state.ride.captain.plate}) to ${state.drop.name}.`;
      try { if (navigator.share) await navigator.share({ title: "My ZipRide trip", text }); else { await navigator.clipboard.writeText(text); toast("Trip details copied"); } }
      catch { toast("Trip details ready to share"); }
    });
    $("#btn-sos").addEventListener("click", () => toast("🚨 SOS sent to emergency contacts & safety team"));

    $$("#stars span").forEach((s) => s.addEventListener("click", () => {
      state.rating = +s.dataset.v;
      $$("#stars span").forEach((x) => x.classList.toggle("on", +x.dataset.v <= state.rating));
    }));
    $$("#tip-row button").forEach((b) => b.addEventListener("click", () => {
      state.tip = +b.dataset.tip;
      $$("#tip-row button").forEach((x) => x.classList.toggle("on", x === b));
      renderReceipt();
    }));
    $("#btn-done").addEventListener("click", completeAndSave);

    $("#btn-menu").addEventListener("click", () => openDrawer(true));
    $("#drawer-backdrop").addEventListener("click", () => openDrawer(false));
    $$("[data-open]").forEach((b) => b.addEventListener("click", () => {
      openDrawer(false);
      ({ history: openHistory, wallet: openWallet, safety: openSafety })[b.dataset.open]();
    }));
    $("#modal-close").addEventListener("click", closeModal);
    $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
    $("#btn-switch-mode").addEventListener("click", () => {
      openDrawer(false);
      if (state.mode === "rider") enterCaptain(); else goHome();
    });
    $("#btn-logout").addEventListener("click", () => {
      clearAll(); store.del("user"); state.user = null; openDrawer(false);
      location.reload();
    });
    $("#btn-locate").addEventListener("click", () => {
      const onHome = state.mode === "rider" && !$("#sheet-home").classList.contains("hidden");
      if (onHome && navigator.geolocation) {
        toast("Finding your location…");
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const ll = [pos.coords.latitude, pos.coords.longitude];
            const far = haversine(ll, D.city.center) > 40;
            setPlace("pickup", { name: far ? "My current location" : nearestPlaceName(ll), lat: ll[0], lng: ll[1] });
            if (far) toast("Demo places are in " + D.city.name + " — tap the map to set a drop point");
          },
          () => { toast("Location unavailable — turn on GPS and allow location access"); },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
        return;
      }
      const m = state.mode === "captain" ? layers.me.getLatLng() : state.pickup;
      if (m) centerOn([m.lat, m.lng]);
    });

    $("#online-toggle").addEventListener("change", (e) => setOnline(e.target.checked));
    $("#btn-accept").addEventListener("click", acceptRequest);
    $("#btn-decline").addEventListener("click", () => declineRequest(false));
    $("#btn-cap-next").addEventListener("click", capNext);
  }

  // ---------------- Android back button (Capacitor) ----------------
  function bindBackButton() {
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!App) return;
    const visible = (id) => !$(id).classList.contains("hidden");
    App.addListener("backButton", () => {
      if (!$("#modal").classList.contains("hidden")) return closeModal();
      if ($("#drawer").classList.contains("open")) return openDrawer(false);
      if (!$("#screen-main").classList.contains("active")) {
        if (visible("#login-step-otp")) return $("#btn-change-number").click();
        return App.exitApp();
      }
      if (state.mode === "captain") return goHome();
      if (visible("#sheet-select")) return goHome();
      if (visible("#sheet-search")) return $("#btn-cancel-search").click();
      if (visible("#sheet-ride")) return toast("Ride in progress — use Cancel ride to stop it");
      if (visible("#sheet-done")) return completeAndSave();
      App.exitApp();
    });
  }

  // ---------------- Boot ----------------
  initLogin();
  bind();
  bindBackButton();
  if (!window.L) {
    document.body.insertAdjacentHTML("afterbegin", '<p style="color:#fff;padding:12px">Map library failed to load — check your internet connection.</p>');
  } else if (state.user) {
    enterApp();
  }
})();
