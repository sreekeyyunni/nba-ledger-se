// Opt-in phone alerts for your team (My team page). Off unless the fan turns it on.
// Turning on: asks the browser for notification permission, registers sw.js, subscribes with the Worker's
// VAPID key and posts {subscription, team, kinds, tz} to the Worker (worker/push.js). Turning off deletes it
// there and in the browser. State in localStorage.pushAlerts: {on, team, kinds, key, synced}.
// iPhone: web push only works once the site is added to the Home Screen and opened from there (iOS 16.4+).
(function () {
  var API = "https://nba-gm-proxy.sreekar-e.workers.dev";
  var KINDS = [["value", "Big trade-value swings"], ["injury", "Injury news that moves a game"], ["vegas", "When we disagree with Vegas"]];
  var busy = false, note = "";

  function load() { try { return JSON.parse(localStorage.getItem("pushAlerts")) || {}; } catch (e) { return {}; } }
  function save(s) { try { localStorage.setItem("pushAlerts", JSON.stringify(s)); } catch (e) {} }
  function supported() { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  function ios() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; }
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return "America/New_York"; } }
  function keyBytes(k) {
    var s = atob(k.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((k.length + 3) % 4)), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function post(path, body) {
    return fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ("Error " + r.status)); return j; }); });
  }

  async function subscription(s) {
    var reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    var key = (await (await fetch(API + "/push/key")).json()).publicKey;
    if (!key) throw new Error("Alerts aren't available right now");
    var sub = await reg.pushManager.getSubscription();
    if (sub && s.key && s.key !== key) { await sub.unsubscribe(); sub = null; }   // server key changed
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    s.key = key;
    return sub;
  }

  async function enable(team, s) {
    var perm = await Notification.requestPermission();   // first, while still inside the tap
    if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications are blocked for this site. Allow them in your browser or phone settings, then try again." : "Alerts stay off.");
    var sub = await subscription(s);
    s.on = true; s.team = team; s.kinds = s.kinds || KINDS.map(function (k) { return k[0]; });
    await post("/push/subscribe", { subscription: sub.toJSON(), team: team, kinds: s.kinds, tz: tz() });
    s.synced = new Date().toISOString().slice(0, 10);
    save(s);
  }

  async function disable(s) {
    var reg = await navigator.serviceWorker.getRegistration("sw.js");
    var sub = reg && await reg.pushManager.getSubscription();
    if (sub) {
      try { await post("/push/unsubscribe", { endpoint: sub.endpoint }); } catch (e) {}
      await sub.unsubscribe();
    }
    save({ on: false, kinds: s.kinds });
  }

  // Keep the server in step: the team changed, the kinds changed, or once a day.
  async function sync(team, force) {
    var s = load();
    if (!s.on || !supported() || Notification.permission !== "granted") return;
    if (!force && s.team === team && s.synced === new Date().toISOString().slice(0, 10)) return;
    try {
      var sub = await subscription(s);
      await post("/push/subscribe", { subscription: sub.toJSON(), team: team, kinds: s.kinds, tz: tz() });
      s.team = team; s.synced = new Date().toISOString().slice(0, 10);
      save(s);
    } catch (e) {}
  }

  function render(el, team, name) {
    var s = load(), on = !!s.on && supported() && Notification.permission === "granted", kinds = s.kinds || KINDS.map(function (k) { return k[0]; });
    var h = '<h4>Phone alerts for ' + name + '</h4>';
    if (!supported()) {
      h += '<p class="sub">' + (ios() && !standalone()
        ? "On iPhone, add this site to your Home Screen first (Share, then Add to Home Screen), open it from there, and turn alerts on here."
        : "This browser can't show alerts. Try Chrome, Edge, Firefox or Safari, or on iPhone add the site to your Home Screen.") + '</p>';
      el.innerHTML = h; return;
    }
    h += '<p class="sub" style="margin:0">Off unless you turn it on. At most 3 a day, never between 10pm and 8am. We keep only your browser\'s push address and your team, nothing about you.</p>';
    if (on) {
      h += '<div style="display:flex;flex-wrap:wrap;gap:6px 16px">' + KINDS.map(function (k) {
        return '<label class="sub" style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" data-kind="' + k[0] + '"' + (kinds.indexOf(k[0]) >= 0 ? " checked" : "") + ' style="accent-color:var(--accent)">' + k[1] + '</label>';
      }).join("") + '</div>';
      if (s.team && s.team !== team) h += '<p class="sub" style="margin:0">Alerts follow your team: switching to ' + name + '.</p>';
    }
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-push="toggle"' + (busy ? " disabled" : "") + '>' + (busy ? "Working…" : on ? "Turn off alerts" : "Turn on alerts") + '</button>' +
      (on ? '<button class="btn" data-push="test"' + (busy ? " disabled" : "") + '>Send a test</button>' : "") + '</div>';
    if (note) h += '<p class="sub" style="margin:0">' + note + '</p>';
    el.innerHTML = h;
  }

  function mount(el, team, name) {
    if (!el || !team) return;
    name = name || team;
    note = "";
    render(el, team, name);
    sync(team);
    el.onclick = async function (e) {
      var b = e.target.closest("[data-push]");
      if (!b || busy) return;
      var s = load(), act = b.dataset.push, on = !!s.on && Notification.permission === "granted";
      busy = true; note = ""; render(el, team, name);
      try {
        if (act === "toggle" && on) { await disable(s); note = "Alerts are off. Nothing is kept about this browser."; }
        else if (act === "toggle") { await enable(team, s); note = "Alerts are on. Use Send a test to check."; }
        else if (act === "test") {
          var reg = await navigator.serviceWorker.getRegistration("sw.js"), sub = reg && await reg.pushManager.getSubscription();
          if (!sub) throw new Error("This browser lost its alert subscription. Turn alerts off and on again.");
          await post("/push/test", { endpoint: sub.endpoint });
          note = "Test sent. It should show up in a few seconds.";
        }
      } catch (err) { note = String(err && err.message || err); }
      busy = false; render(el, team, name);
    };
    el.onchange = async function (e) {
      var c = e.target.closest("[data-kind]");
      if (!c) return;
      var s = load();
      s.kinds = Array.prototype.map.call(el.querySelectorAll("[data-kind]:checked"), function (x) { return x.dataset.kind; });
      save(s);
      await sync(team, true);
    };
  }

  window.SAAlerts = { mount: mount, sync: sync };
})();
