/* Iran: civilians as shields. A map of reported cases of Iran's forces placed among civilians.
   Plain JavaScript and Leaflet. Data: data/records.json and data/basemap.json.
   Nothing is loaded from another website unless the visitor asks for it: the street map (Esri tiles)
   and each video (Telegram or YouTube) load only after a click. */
(function () {
  "use strict";

  // Public link of a form for new cases, sources and corrections. While empty, the buttons are not shown.
  var FORM_URL = "";

  var CATS = [
    { id: "school", name: "Forces in a school", pl: "schools", color: "#f2c14e" },
    { id: "hospital", name: "Forces in a hospital or clinic", pl: "hospitals and clinics", color: "#ff5a5f" },
    { id: "mosque", name: "Forces in a mosque", pl: "mosques", color: "#4cc9f0" },
    { id: "sport", name: "Forces in a stadium or sports hall", pl: "stadiums and sports halls", color: "#b388ff" },
    { id: "univ", name: "Forces in a university or dormitory", pl: "universities and dormitories", color: "#7bd389" },
    { id: "civil", name: "Forces in another civilian building", pl: "other civilian buildings", color: "#c3cad6" },
    { id: "launch", name: "Weapons among homes", pl: "weapons among homes", color: "#ff8c42" },
    { id: "prison", name: "Prisoners kept at risk", pl: "prisoners kept at risk", color: "#e07be0" },
    { id: "child", name: "Children at checkpoints or armed", pl: "children at checkpoints", color: "#ff9ecf" },
    { id: "display", name: "Missiles shown among crowds", pl: "missiles among crowds", color: "#d4a373" },
    { id: "chain", name: "Human chains at threatened sites", pl: "human chains at threatened sites", color: "#3a86ff" }
  ];
  var CAT = {};
  CATS.forEach(function (c) { CAT[c.id] = c; });
  var EV_RANK = { Strong: 3, Moderate: 2, Limited: 1 };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var PERIOD_ORDER = ["Before the Twelve-Day War (May 2025)", "Twelve-Day War (Jun 2025)", "January 2026 crackdown", "Pre-war (Feb 2026)", "US-Israel war (28 Feb - 7 Apr 2026)", "Ceasefire and after (Apr - Dec 2026)"];
  var PERIOD_SHORT = { "Before the Twelve-Day War (May 2025)": "May 2025", "Twelve-Day War (Jun 2025)": "June 2025 war", "January 2026 crackdown": "January 2026 crackdown", "Pre-war (Feb 2026)": "February 2026", "US-Israel war (28 Feb - 7 Apr 2026)": "2026 war (28 Feb - 7 Apr)", "Ceasefire and after (Apr - Dec 2026)": "After the ceasefire" };

  var $ = function (id) { return document.getElementById(id); };
  var app = $("app");
  var DATA = null, TEXTS = [], ALL = [], BYID = {}, SHOWN = [], current = null, RULES = {};
  var hidden = {};          // category id -> true when hidden
  var view = "map";
  var map = null, layer = null, markers = {}, streets = null, outline = null;
  var sortKey = "date", sortDir = -1;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function link(href, text, cls) {
    var a = el("a", cls, text);
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
    return a;
  }
  function fmtDate(r) {
    var p = r.date.split("-");
    if (p.length === 1) return p[0];
    var m = MONTHS[+p[1] - 1] + " " + p[0];
    return (p.length === 3 && r.dp === "day") ? (+p[2]) + " " + m : m;
  }
  function place(r) { return r.city === r.prov || /national/i.test(r.prov) ? r.city : r.city + ", " + r.prov; }
  function text(i) { return i == null ? "" : TEXTS[i]; }
  function hasMedia(r) { return r._posts > 0 || r.media.some(function (m) { return m.f; }); }
  function hasFootage(r) { return r.media.some(function (m) { return m.f || m.emb; }); }
  function playable(r) { return r.media.filter(function (m) { return m.emb || m.f; }).length; }

  /* ---------- loading ---------- */
  Promise.all([
    fetch("data/records.json").then(function (r) { return r.json(); }),
    fetch("data/basemap.json").then(function (r) { return r.json(); }),
    fetch("data/embed_rules.json").then(function (r) { return r.json(); }).catch(function () { return {}; })
  ]).then(function (res) {
    DATA = res[0]; TEXTS = DATA.texts; ALL = DATA.records;
    RULES = res[2] || {}; RULES.noembed = RULES.noembed || {}; RULES.warn = RULES.warn || {};
    ALL.forEach(function (r) { r._items = caseItems(r); r._posts = r._items.filter(function (it) { return !it.gone; }).length; });
    window.addEventListener("message", onMediaMessage);
    ALL.forEach(function (r) { BYID[r.id] = r; r._text = (r.id + " " + r.site + " " + r.city + " " + r.prov + " " + r.desc + " " + r.actors + " " + r.by).toLowerCase(); });
    initFilters();
    initMap(res[1]);
    initList();
    renderPatterns();
    renderAbout();
    app.classList.remove("loading");
    apply();
    route();
  }).catch(function (e) {
    $("summary").textContent = "The data could not be loaded. Serve this folder over http (python3 -m http.server).";
    console.error(e);
  });

  /* ---------- filters ---------- */
  function initFilters() {
    var periods = {};
    ALL.forEach(function (r) { periods[r.period] = (periods[r.period] || 0) + 1; });
    var fp = $("f-period");
    fp.appendChild(new Option("All periods (" + ALL.length + ")", ""));
    PERIOD_ORDER.forEach(function (p) { if (periods[p]) fp.appendChild(new Option(PERIOD_SHORT[p] + " (" + periods[p] + ")", p)); });
    var who = {};
    ALL.forEach(function (r) { if (r.who) who[r.who] = (who[r.who] || 0) + 1; });
    var fw = $("f-who");
    fw.appendChild(new Option("Everyone", ""));
    Object.keys(who).sort().forEach(function (w) { fw.appendChild(new Option(w + " (" + who[w] + ")", w)); });

    var counts = {};
    ALL.forEach(function (r) { counts[r.cat] = (counts[r.cat] || 0) + 1; });
    var lg = $("legend");
    CATS.forEach(function (c) {
      if (!counts[c.id]) return;
      var b = el("button");
      b.type = "button"; b.setAttribute("aria-pressed", "true"); b.dataset.cat = c.id;
      var sw = el("span", "sw"); sw.style.background = c.color;
      b.appendChild(sw); b.appendChild(document.createTextNode(c.name + " "));
      b.appendChild(el("span", "n", String(counts[c.id])));
      b.addEventListener("click", function () {
        hidden[c.id] = !hidden[c.id];
        b.setAttribute("aria-pressed", hidden[c.id] ? "false" : "true");
        apply();
      });
      lg.appendChild(b);
    });
    ["f-period", "f-ev", "f-who", "f-kids", "f-media"].forEach(function (id) { $(id).addEventListener("change", apply); });
    var t; $("search").addEventListener("input", function () { clearTimeout(t); t = setTimeout(apply, 150); });
    $("f-reset").addEventListener("click", function () {
      $("f-period").value = ""; $("f-ev").value = ""; $("f-who").value = ""; $("f-kids").checked = false; $("f-media").checked = false; $("search").value = "";
      hidden = {}; Array.prototype.forEach.call(lg.children, function (b) { b.setAttribute("aria-pressed", "true"); });
      apply();
    });
    $("filters-toggle").addEventListener("click", function () {
      var f = document.querySelector(".filters"); var open = f.classList.toggle("open");
      this.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function apply() {
    var per = $("f-period").value, ev = $("f-ev").value, who = $("f-who").value, kids = $("f-kids").checked, med = $("f-media").checked;
    var q = $("search").value.trim().toLowerCase();
    var min = ev === "Strong" ? 3 : ev === "Moderate" ? 2 : 1;
    SHOWN = ALL.filter(function (r) {
      if (hidden[r.cat]) return false;
      if (per && r.period !== per) return false;
      if (EV_RANK[r.ev] < min) return false;
      if (who && r.who !== who) return false;
      if (kids && !r.kids) return false;
      if (med && !hasMedia(r)) return false;
      if (q && r._text.indexOf(q) < 0) return false;
      return true;
    });
    SHOWN.sort(byDateDesc);
    var mapped = SHOWN.filter(function (r) { return r.lat != null; }).length;
    var strong = SHOWN.filter(function (r) { return r.ev === "Strong"; }).length;
    $("summary").textContent = ALL.length + " reported cases since May 2025 in all 31 provinces, each with its sources. " +
      (SHOWN.length === ALL.length ? "" : "Showing " + SHOWN.length + ". ");
    $("f-count").textContent = SHOWN.length + " shown · " + mapped + " on the map · " + strong + " with strong evidence";
    drawMarkers();
    drawList();
    drawFootage();
    if (current) updatePos();
  }
  function byDateDesc(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1); }

  /* ---------- map ---------- */
  function initMap(base) {
    map = L.map("map", { zoomControl: true, worldCopyJump: false, minZoom: 4, maxZoom: 17, attributionControl: true, preferCanvas: true });
    map.fitBounds([[25.0, 44.0], [39.8, 63.4]]);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution("Borders: Natural Earth and geoBoundaries");
    L.geoJSON(base.neighbours, { interactive: false, style: { color: "#2a3346", weight: 1, fillColor: "#131a27", fillOpacity: 1 } }).addTo(map);
    outline = L.geoJSON(base.provinces, { interactive: false, style: { color: "#3a465e", weight: 1, fillColor: "#18202f", fillOpacity: 1 } }).addTo(map);
    var labels = L.layerGroup().addTo(map);
    function drawLabels() {
      labels.clearLayers();
      var z = map.getZoom();
      base.cities.forEach(function (c, i) {
        if ((z < 6 && i > 7) || (z < 7 && i > 22)) return;
        L.marker([c.lat, c.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: "city-label" + (i > 7 ? " small" : ""), html: "", iconSize: null }) })
          .addTo(labels).getElement().textContent = c.n;
      });
    }
    map.on("zoomend", drawLabels); drawLabels();
    layer = L.layerGroup().addTo(map);

    $("streets").addEventListener("click", function () {
      var on = this.getAttribute("aria-pressed") !== "true";
      this.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) {
        streets = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
          maxZoom: 16, attribution: "Street map: Esri, HERE, Garmin, © OpenStreetMap contributors"
        }).addTo(map);
        streets.bringToBack(); outline.setStyle({ fillOpacity: 0 });
      } else if (streets) { map.removeLayer(streets); streets = null; outline.setStyle({ fillOpacity: 1 }); }
    });
    $("national-btn").addEventListener("click", function () { go("#national"); });
  }

  function drawMarkers() {
    if (!layer) return;
    layer.clearLayers(); markers = {};
    var list = SHOWN.filter(function (r) { return r.lat != null; });
    // draw weak evidence first so stronger cases lie on top
    list.slice().sort(function (a, b) { return EV_RANK[a.ev] - EV_RANK[b.ev]; }).forEach(function (r) {
      var c = CAT[r.cat] || CATS[5];
      var m = L.circleMarker([r.lat, r.lon], {
        radius: r.ev === "Strong" ? 7 : r.ev === "Moderate" ? 6 : 5,
        color: hasFootage(r) ? "#ffffff" : "#0b0f17", weight: hasFootage(r) ? 1.6 : 1,
        fillColor: c.color, fillOpacity: r.ev === "Limited" ? 0.6 : 0.95
      });
      m.bindTooltip(r.site + " — " + r.city + " (" + fmtDate(r) + ")", { className: "tip", direction: "top", offset: [0, -6] });
      m.on("click", function () { go("#" + r.id); });
      m.addTo(layer); markers[r.id] = m;
    });
  }

  /* ---------- list ---------- */
  function initList() {
    Array.prototype.forEach.call(document.querySelectorAll("th[data-sort]"), function (th) {
      th.addEventListener("click", function () {
        var k = th.dataset.sort;
        sortDir = sortKey === k ? -sortDir : (k === "date" || k === "ev" || k === "media" ? -1 : 1);
        sortKey = k;
        Array.prototype.forEach.call(document.querySelectorAll("th[data-sort]"), function (h) { h.removeAttribute("aria-sort"); });
        th.setAttribute("aria-sort", sortDir > 0 ? "ascending" : "descending");
        drawList();
      });
    });
    $("dl-filtered").addEventListener("click", downloadCSV);
  }
  function sortVal(r, k) {
    if (k === "date") return r.date;
    if (k === "place") return place(r).toLowerCase();
    if (k === "site") return r.site.toLowerCase();
    if (k === "cat") return (CAT[r.cat] || {}).name || "";
    if (k === "ev") return EV_RANK[r.ev] * 1000 + r.nout;
    if (k === "media") return playable(r) * 100 + r._posts;
    return "";
  }
  function drawList() {
    var tb = document.querySelector("#table tbody");
    if (!tb) return;
    var rows = SHOWN.slice().sort(function (a, b) { var x = sortVal(a, sortKey), y = sortVal(b, sortKey); return x < y ? -sortDir : x > y ? sortDir : 0; });
    tb.textContent = "";
    var frag = document.createDocumentFragment();
    rows.forEach(function (r) {
      var tr = el("tr"); tr.dataset.id = r.id;
      if (current && current.id === r.id) tr.className = "sel";
      tr.appendChild(el("td", "nowrap", fmtDate(r)));
      tr.appendChild(el("td", null, place(r)));
      tr.appendChild(el("td", null, r.site));
      var k = el("td"); var sw = el("span", "sw"); sw.style.background = (CAT[r.cat] || CATS[5]).color; k.appendChild(sw); k.appendChild(document.createTextNode(" " + ((CAT[r.cat] || {}).name || ""))); tr.appendChild(k);
      tr.appendChild(el("td", null, r.ev + " (" + r.nout + ")"));
      var n = playable(r), np = r._posts;
      tr.appendChild(el("td", "nowrap", [n ? n + " footage" : "", np ? np + (np === 1 ? " post" : " posts") : ""].filter(Boolean).join(" · ")));
      tr.addEventListener("click", function () { go("#" + r.id); });
      frag.appendChild(tr);
    });
    tb.appendChild(frag);
    $("list-count").textContent = rows.length + " cases";
  }
  function downloadCSV() {
    var cols = ["id", "date", "period", "kind", "site", "city", "province", "lat", "lon", "location_precision", "what_happened", "who_was_put_at_risk", "children", "actors", "reported_by", "evidence", "evidence_reason", "sources"];
    var esc = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [cols.join(",")];
    SHOWN.forEach(function (r) {
      lines.push([r.id, r.date, r.period, (CAT[r.cat] || {}).name, r.site, r.city, r.prov, r.lat, r.lon, r.geo, r.desc, r.who, r.kids, r.actors, r.by, r.ev, r.evr,
        r.src.map(function (s) { return s.u; }).join(" | ")].map(esc).join(","));
    });
    var blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "iran_human_shields_selection.csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- footage page ---------- */
  function drawFootage() {
    var g = $("footage-grid"); if (!g) return;
    var withM = SHOWN.filter(function (r) { return playable(r) > 0; });
    var nItems = 0; withM.forEach(function (r) { nItems += playable(r); });
    $("footage-intro").textContent = withM.length + " cases have footage, photos or audio that can be watched here (" + nItems + " items). " +
      "Videos load from Telegram or YouTube only when you press play. Photos and the Ilam and Sina hospital videos are free-licensed copies from Wikimedia Commons. " +
      "Nothing showing dead or wounded people is embedded; such material is linked, with a warning, in the case itself.";
    g.textContent = "";
    withM.forEach(function (r) {
      var b = el("button", "cardlet"); b.type = "button";
      var photo = r.media.filter(function (m) { return m.f; })[0];
      if (photo) { var im = el("img"); im.src = photo.f; im.alt = ""; im.loading = "lazy"; b.appendChild(im); }
      var k = el("span", "k"); var sw = el("span", "sw"); sw.style.background = (CAT[r.cat] || CATS[5]).color; k.appendChild(sw);
      k.appendChild(document.createTextNode(fmtDate(r) + " · " + place(r))); b.appendChild(k);
      b.appendChild(el("b", null, r.site));
      var kinds = { video: 0, photo: 0, audio: 0 };
      r.media.forEach(function (m) { if (m.emb || m.f) kinds[m.t] = (kinds[m.t] || 0) + 1; });
      b.appendChild(el("span", "m", [kinds.video ? kinds.video + " video" + (kinds.video > 1 ? "s" : "") : "", kinds.photo ? kinds.photo + " photo" + (kinds.photo > 1 ? "s" : "") : "", kinds.audio ? kinds.audio + " audio" : ""].filter(Boolean).join(" · ") + " · " + r.ev + " evidence"));
      b.addEventListener("click", function () { go("#" + r.id); });
      g.appendChild(b);
    });
  }

  /* ---------- one case ---------- */
  function openCase(r) {
    current = r;
    var c = $("card"); c.textContent = "";
    var cat = CAT[r.cat] || CATS[5];
    c.appendChild(el("h2", null, r.site));
    c.appendChild(el("p", "where", place(r) + " · " + fmtDate(r) + " · " + r.id));
    var b = el("div", "badges");
    var kb = el("span", "badge"); var sw = el("span", "sw"); sw.style.background = cat.color; kb.appendChild(sw); kb.appendChild(document.createTextNode(cat.name)); b.appendChild(kb);
    b.appendChild(el("span", "badge ev-" + r.ev, r.ev + " evidence"));
    if (r.who) b.appendChild(el("span", "badge", "Put at risk: " + r.who));
    if (r.kids) b.appendChild(el("span", "badge kids", r.kids));
    if (r.struck) b.appendChild(el("span", "badge warn", r.struck === "Yes" ? "Site struck" : r.struck === "Nearby" ? "Strike nearby" : "Strike reported"));
    c.appendChild(b);

    c.appendChild(el("p", null, r.desc));
    var more = text(r.more); if (more) c.appendChild(el("p", "muted", more));
    if (r.harm) c.appendChild(el("p", null, r.harm));
    if (r.check) c.appendChild(el("div", "note check", "Needs checking: " + r.check));
    var fr = text(r.frame); if (fr) c.appendChild(el("div", "note caveat", fr));
    if (r.whonote) c.appendChild(el("div", "note", r.whonote));

    var pm = r.media.filter(function (m) { return m.f; });
    if (pm.length) {
      c.appendChild(el("h3", null, "Photos and video on this site"));
      var md = el("div", "media");
      pm.forEach(function (m) { md.appendChild(localMedia(m)); });
      c.appendChild(md);
    }
    var ms = mediaSection(r); if (ms) c.appendChild(ms);
    var lm = r.media.filter(function (m) { return !m.f && !m.emb && !mediaOfLink(m.u); });
    if (lm.length) {
      c.appendChild(el("h3", null, "More pictures and video elsewhere"));
      var ul = el("ul", "extlinks");
      lm.forEach(function (m) { var li = el("li"); li.appendChild(link(m.u, m.p)); if (m.n) li.appendChild(el("span", "muted", " — " + m.n)); ul.appendChild(li); });
      c.appendChild(ul);
    }

    c.appendChild(el("h3", null, "Details"));
    var dl = el("dl", "facts");
    function fact(k, v) { if (!v) return; dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
    fact("What it is", r.conduct);
    fact("Forces named", r.actors);
    fact("Also at risk", r.who2);
    fact("Period", PERIOD_SHORT[r.period] || r.period);
    fact("Location", (r.geo || "") + (r.unc ? " (within about " + (r.unc >= 1000 ? Math.round(r.unc / 1000) + " km" : r.unc + " m") + ")" : ""));
    fact("Reported by", r.by);
    fact("Kind of source", r.stype);
    fact("Verification", r.verif);
    fact("Evidence", r.evr);
    if (r.struck) fact("Strike", [r.strike, r.cas].filter(Boolean).join(" ") || r.struck);
    c.appendChild(dl);

    group(c, "Sources", r.src);
    group(c, "Reports of the same pattern nearby", r.corr);
    group(c, "What the other side says", r.other);
    group(c, "Reports of the strike", r.ssrc);

    var lg = text(r.legal);
    if (lg) { var d = el("details", "legal"); d.appendChild(el("summary", null, "What the law says")); d.appendChild(el("p", null, lg)); c.appendChild(d); }
    if (FORM_URL) { var p = el("p"); p.appendChild(link(FORM_URL + "?case=" + r.id, "Send a source or a correction for this case", "btn small")); c.appendChild(p); }

    $("panel").hidden = false;
    $("card").scrollTop = 0;
    updatePos();
    Array.prototype.forEach.call(document.querySelectorAll("#table tbody tr"), function (tr) { tr.className = tr.dataset.id === r.id ? "sel" : ""; });
    if (map && r.lat != null && view === "map") {
      var m = markers[r.id];
      var z = Math.max(map.getZoom(), r.geo === "province" || r.geo === "region" ? 6 : 9);
      var off = window.innerWidth > 760 ? $("panel").offsetWidth / 2 : 0;
      var dy = window.innerWidth > 760 ? 0 : -$("panel").offsetHeight / 2;
      var pt = map.project([r.lat, r.lon], z).add([off, -dy]);
      map.setView(map.unproject(pt, z), z, { animate: true });
      if (m && window.innerWidth > 760) m.openTooltip();
    }
    document.title = r.site + " — Iran: civilians as shields";
  }
  function group(c, title, list) {
    if (!list || !list.length) return;
    c.appendChild(el("h3", null, title + " (" + list.length + ")"));
    var ul = el("ul", "links");
    list.forEach(function (s) { var li = el("li"); li.appendChild(el("span", "o", s.o + ": ")); li.appendChild(link(s.u, s.u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))); ul.appendChild(li); });
    c.appendChild(ul);
  }
  function localMedia(m) {
    var f = el("figure", "photo");
    if (m.v) {
      var v = el("video"); v.controls = true; v.preload = "none"; v.poster = m.f; v.src = m.v; f.appendChild(v);
    } else { var im = el("img"); im.src = m.f; im.alt = m.c || m.p; im.loading = "lazy"; if (m.w) { im.width = m.w; im.height = m.h; } f.appendChild(im); }
    var cap = el("figcaption", null, (m.c || m.p) + " " + (m.cr ? (m.v ? "Video: " : "Photo: ") + m.cr + ", " : "") + (m.l || ""));
    cap.appendChild(document.createTextNode(" "));
    cap.appendChild(link(m.u, "Original"));
    f.appendChild(cap);
    return f;
  }
  /* ---------- posts and videos (as on the protests site) ----------
     Every source link that is a post on Telegram, X or Instagram, or a video on YouTube or Wikimedia Commons,
     can be shown inside the case. Nothing loads from those sites until the visitor asks for it, unless the
     visitor has switched on "Show posts right away on this device". */
  var MEDIA_LABEL = { x: "Post on X", t: "Post on Telegram", ig: "Post on Instagram", yt: "Video on YouTube", c: "Video on Wikimedia Commons" };
  var MEDIA_SITE = { x: "x.com", t: "t.me", ig: "instagram.com", yt: "youtube.com", c: "Wikimedia Commons" };
  var MEDIA_AUTO = "iran-shields-show-media";
  var mediaOpen = new Set(), mediaHeight = new Map();

  function mediaOfLink(link) {
    var m = link.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]+)\/status(?:es)?\/(\d+)/);
    if (m) return { kind: "x", key: "x" + m[2], rule: "x.com/" + m[1] + "/status/" + m[2], account: "@" + m[1], href: "https://x.com/" + m[1] + "/status/" + m[2], src: "https://platform.twitter.com/embed/Tweet.html?id=" + m[2] + "&theme=dark&dnt=true&lang=en" };
    m = link.match(/^https?:\/\/t\.me\/(?:s\/)?([A-Za-z0-9_]{4,})\/(\d+)/);
    if (m) return { kind: "t", key: "t" + m[1].toLowerCase() + "/" + m[2], rule: "t.me/" + m[1] + "/" + m[2], account: m[1], href: "https://t.me/" + m[1] + "/" + m[2], src: "https://t.me/" + m[1] + "/" + m[2] + "?embed=1&mode=tme&dark=1" };
    m = link.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|tv)\/([A-Za-z0-9_-]+)/);
    if (m) return { kind: "ig", key: "ig" + m[1], rule: "instagram.com/p/" + m[1], account: "", href: "https://www.instagram.com/p/" + m[1] + "/", src: "https://www.instagram.com/p/" + m[1] + "/embed/" };
    m = link.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return { kind: "yt", key: "yt" + m[1], rule: "youtube.com/watch?v=" + m[1], account: "", href: "https://www.youtube.com/watch?v=" + m[1], src: "https://www.youtube-nocookie.com/embed/" + m[1] + "?rel=0" };
    m = link.match(/^https?:\/\/commons\.wikimedia\.org\/wiki\/File:([^?#]+\.(?:webm|ogv|mp4))/i);
    if (m) return { kind: "c", key: "c" + m[1], rule: "", account: "", href: "https://commons.wikimedia.org/wiki/File:" + m[1], src: "https://commons.wikimedia.org/wiki/Special:FilePath/" + m[1] };
    return null;
  }

  // The posts and videos of one case: footage picked for it first (with its caption), then every post among its sources, each once.
  function caseItems(r) {
    var items = [], byKey = {};
    function add(u, cap, len, kindWord) {
      var it = mediaOfLink(u); if (!it) return;
      if (it.kind === "c" && r.media.some(function (m) { return m.f && m.u === u; })) return;  // already shown from this site
      var seen = byKey[it.key];
      if (seen) { if (cap && !seen.caption) { seen.caption = cap; seen.len = len; seen.word = kindWord; } return; }
      it.caption = cap || ""; it.len = len || ""; it.word = kindWord || "";
      it.gone = RULES.noembed[it.rule] || "";
      it.warn = RULES.warn[it.rule] || "";
      byKey[it.key] = it; items.push(it);
    }
    r.media.forEach(function (m) { if (m.emb) add(m.u, m.p, m.len, m.t); });
    [r.src, r.corr, r.other, r.ssrc].forEach(function (list) { (list || []).forEach(function (s) { add(s.u, "", "", ""); }); });
    r.media.forEach(function (m) { if (!m.emb && !m.f) add(m.u, m.p, "", m.t); });
    return items;
  }

  function mediaAuto() { try { return window.localStorage.getItem(MEDIA_AUTO) === "1"; } catch (e) { return false; } }
  function setMediaAuto(on) { try { if (on) window.localStorage.setItem(MEDIA_AUTO, "1"); else window.localStorage.removeItem(MEDIA_AUTO); } catch (e) { /* this browser keeps nothing; the switch holds for this page only */ } }

  function mediaFrame(item) {
    var box = el("div", "frame f-" + item.kind);
    if (item.kind === "c") {
      var v = el("video"); v.controls = true; v.preload = "metadata"; v.setAttribute("playsinline", ""); v.src = item.src;
      v.addEventListener("error", function () { box.textContent = ""; var p = el("p", "muted", "This video does not play in this browser. "); p.appendChild(link(item.href, "Watch it on Wikimedia Commons")); box.appendChild(p); });
      box.appendChild(v); return box;
    }
    var f = el("iframe");
    f.src = item.src; f.title = MEDIA_LABEL[item.kind] + (item.account ? " by " + item.account : "");
    // No lazy loading: a frame is only made when the visitor asks for it, and a lazy YouTube frame inside the scrolling panel never starts.
    // YouTube refuses to play (error 153) unless it is told which site the player is on, so it gets this site's address and nothing more.
    f.referrerPolicy = item.kind === "yt" ? "strict-origin" : "no-referrer";
    f.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation");
    f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.allowFullscreen = true;
    f.setAttribute("data-media", item.key);
    var h = mediaHeight.get(item.key); if (h) f.style.height = h + "px";
    box.appendChild(f); return box;
  }

  // A post loaded in the case says how tall it wants to be: X and Telegram send a message for that, Instagram another.
  function onMediaMessage(event) {
    if (["https://platform.twitter.com", "https://t.me", "https://www.instagram.com"].indexOf(event.origin) < 0) return;
    var frame = Array.prototype.find.call(document.querySelectorAll("iframe[data-media]"), function (f) { return f.contentWindow === event.source; });
    if (!frame) return;
    var msg = event.data;
    if (typeof msg === "string") { try { msg = JSON.parse(msg); } catch (e) { return; } }
    if (!msg || typeof msg !== "object") return;
    var h = 0, x = msg["twttr.embed"];
    if (x && x.method === "twttr.private.resize" && x.params && x.params[0]) h = Number(x.params[0].height);
    else if (msg.event === "resize") h = Number(msg.height);
    else if (msg.type === "MEASURE" && msg.details) h = Number(msg.details.height);
    if (!(h > 40 && h < 4000)) return;
    h = Math.ceil(h); frame.style.height = h + "px"; mediaHeight.set(frame.getAttribute("data-media"), h);
  }

  function mediaCard(item, auto) {
    var card = el("div", "post" + (item.gone ? " gone" : ""));
    var isVideo = item.kind === "c" || item.kind === "yt" || item.word === "video" || item.word === "audio";
    card.appendChild(el("p", "meta", [item.word === "audio" ? "Audio" : MEDIA_LABEL[item.kind], item.account, item.len].filter(Boolean).join(" · ")));
    if (item.caption) card.appendChild(el("p", null, item.caption));
    if (item.gone) { card.appendChild(el("p", "note caveat", "Not shown here: " + item.gone)); }
    else {
      if (item.warn) card.appendChild(el("p", "note caveat", item.warn));
      var slot = el("div", "slot");
      var show = function () { mediaOpen.add(item.key); slot.textContent = ""; slot.appendChild(mediaFrame(item)); };
      if ((auto && !item.warn) || mediaOpen.has(item.key)) show();
      else {
        var b = el("button", "btn play"); b.type = "button"; b.title = "Loads it from " + MEDIA_SITE[item.kind];
        b.appendChild(el("span", "tri")); b.appendChild(document.createTextNode(isVideo ? (item.word === "audio" ? "Play the audio" : "Play the video") : "Show the post"));
        b.addEventListener("click", show); slot.appendChild(b);
      }
      card.appendChild(slot);
    }
    var lk = el("p", "small"); lk.appendChild(link(item.href, "Open on " + MEDIA_SITE[item.kind])); card.appendChild(lk);
    return card;
  }

  function mediaSection(r) {
    var items = r._items; if (!items.length) return null;
    var auto = mediaAuto(), shown = 0;
    var sec = el("section", "mediabox");
    var vids = items.filter(function (it) { return it.caption; }).length;
    sec.appendChild(el("h3", null, (vids ? "Footage and posts" : items.length === 1 ? "Post" : "Posts") + " (" + items.length + ")"));
    var box = el("div", "posts");
    items.forEach(function (it) { var now = auto && !it.gone && !it.warn && shown < 3; if (now) shown += 1; box.appendChild(mediaCard(it, now)); });
    sec.appendChild(box);
    if (r._posts) {
      sec.appendChild(el("p", "small muted", "A post loads from its own site only when you ask for it; that site then sees your visit. Some of these sites are blocked in Iran. Nothing showing dead or wounded people is loaded into this page."));
      var lab = el("label", "check small"); var cb = el("input"); cb.type = "checkbox"; cb.checked = auto;
      cb.addEventListener("change", function () { setMediaAuto(cb.checked); if (current) openCase(current); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(" Show posts right away on this device")); sec.appendChild(lab);
    }
    return sec;
  }
  function updatePos() {
    var i = SHOWN.indexOf(current);
    $("pos").textContent = i >= 0 ? (i + 1) + " of " + SHOWN.length : "not in the current filter";
  }
  function step(d) {
    if (!SHOWN.length) return;
    var i = SHOWN.indexOf(current);
    var j = i < 0 ? 0 : (i + d + SHOWN.length) % SHOWN.length;
    go("#" + SHOWN[j].id);
  }
  $("prev").addEventListener("click", function () { step(-1); });
  $("next").addEventListener("click", function () { step(1); });
  $("close").addEventListener("click", function () { $("panel").hidden = true; current = null; go("#" + view); });
  $("copy").addEventListener("click", function () {
    var btn = this, u = location.href;
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { btn.textContent = "Copied"; }, function () { btn.textContent = "Copy failed"; });
    setTimeout(function () { btn.textContent = "Copy link"; }, 1500);
  });
  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === "Escape" && !$("panel").hidden) $("close").click();
    if (!$("panel").hidden && (e.key === "ArrowRight" || e.key === "j")) step(1);
    if (!$("panel").hidden && (e.key === "ArrowLeft" || e.key === "k")) step(-1);
  });

  /* ---------- country-wide cases ---------- */
  function showNational() {
    var c = $("card"); c.textContent = "";
    var list = SHOWN.filter(function (r) { return r.lat == null; });
    c.appendChild(el("h2", null, "Country-wide cases"));
    c.appendChild(el("p", "where", list.length + " cases are about the whole country or a policy, not one place, so they are not on the map."));
    var g = el("div", "cards");
    list.forEach(function (r) {
      var b = el("button", "cardlet"); b.type = "button";
      b.appendChild(el("span", "k", fmtDate(r) + " · " + r.ev + " evidence"));
      b.appendChild(el("b", null, r.site));
      b.addEventListener("click", function () { go("#" + r.id); });
      g.appendChild(b);
    });
    c.appendChild(g);
    current = null; $("pos").textContent = "";
    $("panel").hidden = false;
  }

  /* ---------- what repeats ---------- */
  function renderPatterns() {
    var s = $("view-patterns");
    s.appendChild(el("h2", null, "What repeats"));
    s.appendChild(el("p", null, "Almost no single building is reported twice: each report names a different school, mosque or hall. What repeats is the kind of place, the towns, and the moments when it happens. This is what people in Iran can watch for."));
    var call = el("div", "callout");
    call.appendChild(el("p", null, "A past report does not mean forces are at a site now. A school, hospital or mosque keeps its protection under the laws of war even if forces were once reported in it; the party that put them there is responsible for the danger it created."));
    s.appendChild(call);

    // kind of place by period
    var periods = PERIOD_ORDER.filter(function (p) { return ALL.some(function (r) { return r.period === p; }); });
    s.appendChild(el("h3", null, "Where forces went, period by period"));
    s.appendChild(el("p", "muted", "Each bar is one period; its parts are the kinds of place reported, in the colours of the map."));
    var bars = el("div", "bars");
    var maxN = 0; periods.forEach(function (p) { var n = ALL.filter(function (r) { return r.period === p; }).length; if (n > maxN) maxN = n; });
    periods.forEach(function (p) {
      var rs = ALL.filter(function (r) { return r.period === p; });
      var row = el("div", "bar"); row.appendChild(el("span", null, PERIOD_SHORT[p]));
      var tr = el("div", "track");
      CATS.forEach(function (c) {
        var n = rs.filter(function (r) { return r.cat === c.id; }).length; if (!n) return;
        var sg = el("span", "seg"); sg.style.width = (100 * n / maxN) + "%"; sg.style.background = c.color; sg.title = c.name + ": " + n; tr.appendChild(sg);
      });
      row.appendChild(tr); row.appendChild(el("span", "v", String(rs.length))); bars.appendChild(row);
    });
    s.appendChild(bars);
    var top = {};
    periods.forEach(function (p) {
      var cnt = {}; ALL.forEach(function (r) { if (r.period === p) cnt[r.cat] = (cnt[r.cat] || 0) + 1; });
      top[p] = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 3).map(function (k) { return CAT[k].pl; });
    });
    var ul = el("ul", "bul");
    periods.forEach(function (p) { if (ALL.filter(function (r) { return r.period === p; }).length >= 9) ul.appendChild(el("li", null, PERIOD_SHORT[p] + ": mostly " + top[p].slice(0, -1).join(", ") + " and " + top[p][top[p].length - 1] + ".")); });
    s.appendChild(ul);

    // towns across periods
    s.appendChild(el("h3", null, "Towns reported in more than one period"));
    s.appendChild(el("p", "muted", "Human chains are left out here, since the state organises them in the open. A number is the count of cases in that period."));
    var towns = {};
    ALL.forEach(function (r) {
      if (r.cat === "chain" || r.lat == null) return;
      var t = r.city.split(" (")[0];
      towns[t] = towns[t] || {}; towns[t][r.period] = (towns[t][r.period] || 0) + 1;
    });
    var rows = Object.keys(towns).filter(function (t) { return Object.keys(towns[t]).length >= 2; })
      .sort(function (a, b) { return Object.keys(towns[b]).length - Object.keys(towns[a]).length || total(towns[b]) - total(towns[a]); });
    function total(o) { var n = 0; for (var k in o) n += o[k]; return n; }
    var tbl = el("table", "grid-table"); var hr = el("tr"); hr.appendChild(el("th", null, "Town"));
    periods.forEach(function (p) { hr.appendChild(el("th", null, PERIOD_SHORT[p])); }); hr.appendChild(el("th", null, "All"));
    var th = el("thead"); th.appendChild(hr); tbl.appendChild(th);
    var tb = el("tbody");
    rows.forEach(function (t) {
      var tr = el("tr"); var td0 = el("td"); var a = el("a", null, t); a.href = "#search=" + encodeURIComponent(t); td0.appendChild(a); tr.appendChild(td0);
      periods.forEach(function (p) { var n = towns[t][p] || 0; tr.appendChild(el("td", n ? "hot" : "zero", n ? String(n) : "·")); });
      tr.appendChild(el("td", null, String(total(towns[t])))); tb.appendChild(tr);
    });
    tbl.appendChild(tb); s.appendChild(tbl);

    // sites reported more than once
    s.appendChild(el("h3", null, "Sites reported in more than one month"));
    var bySite = {};
    ALL.forEach(function (r) { if (r.lat == null || !/^(site|street)/.test(r.geo)) return; var k = r.lat.toFixed(3) + "," + r.lon.toFixed(3); (bySite[k] = bySite[k] || []).push(r); });
    var multi = Object.keys(bySite).map(function (k) { return bySite[k]; }).filter(function (l) { var m = {}; l.forEach(function (r) { m[r.date.slice(0, 7)] = 1; }); return Object.keys(m).length > 1; });
    s.appendChild(el("p", null, multi.length + " places. All are state-organised events at power plants, bridges, squares or the Minab school, not schools or hospitals used by forces."));
    var ul2 = el("ul", "bul");
    multi.forEach(function (l) {
      l.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var li = el("li"); li.appendChild(document.createTextNode(l[0].city + ": "));
      l.forEach(function (r, i) { if (i) li.appendChild(document.createTextNode("; ")); var a = el("a", null, r.site + " (" + fmtDate(r) + ")"); a.href = "#" + r.id; li.appendChild(a); });
      ul2.appendChild(li);
    });
    s.appendChild(ul2);
  }

  /* ---------- about ---------- */
  function renderAbout() {
    var s = $("view-about");
    var n = ALL.length, strong = ALL.filter(function (r) { return r.ev === "Strong"; }).length, mod = ALL.filter(function (r) { return r.ev === "Moderate"; }).length;
    var add = function (tag, t) { s.appendChild(el(tag, tag === "ul" ? "bul" : null, t)); };
    add("h2", "How this was made");
    add("p", "This map collects reported cases, from May 2025 to December 2026, of Iran's armed and security forces placing themselves, their weapons or prisoners among civilians, using children at checkpoints, and gathering civilians, often children, at sites the state said were threatened. Each case is a place and a date with the reports behind it.");
    add("h3", "What is counted");
    var ul = el("ul", "bul");
    ["Forces, equipment or headquarters moved into schools, hospitals, mosques, sports halls, universities and other civilian buildings.",
     "Missile launchers and other weapons kept among homes, under bridges or in road tunnels.",
     "Prisoners held at sites that were at risk of being struck.",
     "Children staffing checkpoints, armed at rallies or recruited by the Basij.",
     "Missiles and attack drones shown among crowds at state rallies.",
     "Weapons training for the public, children included, in city squares and at street gatherings, and military training centres opened in squares.",
     "Human chains and choir events that the state organised at power plants, bridges and other infrastructure after threats to strike them. These are marked separately: the participants were mostly mobilised supporters, and the state presented them as voluntary."].forEach(function (t) { ul.appendChild(el("li", null, t)); });
    s.appendChild(ul);
    add("p", "One case is one named site, or one town where several unnamed sites were reported together. Plain street checkpoints are not counted unless they were placed by a school, hospital or under a bridge. Strikes are recorded only where they bear on a case; this is not a map of strikes.");
    add("h3", "How strong the evidence is");
    var ul2 = el("ul", "bul");
    ul2.appendChild(el("li", null, "Strong (" + strong + "): reported by five or more independent outlets, or confirmed by geolocation, satellite imagery or an official statement."));
    ul2.appendChild(el("li", null, "Moderate (" + mod + "): reported by two to four independent outlets."));
    ul2.appendChild(el("li", null, "Limited (" + (n - strong - mod) + "): one outlet, usually an eyewitness message to a news channel. These are claims, not established facts."));
    s.appendChild(ul2);
    add("p", "Outlets are counted by the organisation that first reported, so a wire story reprinted elsewhere counts once. Each case says who reported it, what kind of source it is and, where it matters, what the other side says.");
    add("h3", "Footage");
    add("p", "Every source that is a post on Telegram, X or Instagram, or a video on YouTube, can be opened inside its case, as on the protests map. A post loads from its own site only when you press the button, or at once if you switch on \u201cShow posts right away on this device\u201d. The videos picked for a case come first, with a caption in English. The photos and videos in these posts were checked; three posts that may show dead or wounded people, or blood, are only linked, and one whose text describes killed children carries a warning. Some footage shows damage after strikes. Photos and two hospital videos are free-licensed copies from Wikimedia Commons; their credits are in MEDIA_CREDITS.md.");
    add("h3", "What this map does not show");
    var ul3 = el("ul", "bul");
    ["Whether forces are at any of these places now. Reports are of the past.",
     "That a strike on a site was lawful. A civilian building used by forces may lose protection, but the attacker must still weigh the harm to civilians.",
     "Everything that happened. Much of Iran was cut off from the internet for weeks; most reports come from people who could still send messages abroad, so Tehran and Karaj are over-represented."].forEach(function (t) { ul3.appendChild(el("li", null, t)); });
    s.appendChild(ul3);
    add("h3", "Sources");
    add("p", "Iranian rights groups (Hengaw, Haalvsh, Kurdistan Human Rights Network, Kurdpa, HRANA and others), Persian-language media outside Iran (Iran International, BBC Persian, Radio Farda, Manoto, IranWire), international media and monitors (Airwars, Amnesty International, Human Rights Watch), and Iranian state media, which reported the human chains and choir events itself.");
    add("h3", "Data");
    var p = el("p");
    p.appendChild(document.createTextNode("Download the whole dataset: "));
    [["downloads/iran_human_shields.csv", "CSV"], ["downloads/iran_human_shields.geojson", "GeoJSON"], ["downloads/iran_human_shields.gpkg", "GeoPackage"]].forEach(function (d, i) {
      if (i) p.appendChild(document.createTextNode(" · "));
      var a = el("a", null, d[1]); a.href = d[0]; a.setAttribute("download", ""); p.appendChild(a);
    });
    p.appendChild(document.createTextNode(". The List view can download the cases you have filtered."));
    s.appendChild(p);
    add("p", "Map and data: Jasper Roest, The Right Place. Corrections and new sources are welcome through the repository.");
  }

  /* ---------- routing ---------- */
  function setView(v) {
    view = v;
    ["map", "list", "footage", "patterns", "about"].forEach(function (k) { $("view-" + k).hidden = k !== v; });
    Array.prototype.forEach.call(document.querySelectorAll(".tabs a"), function (a) { if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.querySelector(".filters").hidden = (v === "patterns" || v === "about");
    if (v === "map" && map) setTimeout(function () { map.invalidateSize(); }, 0);
  }
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  function route() {
    if (!DATA) return;
    var h = decodeURIComponent(location.hash.slice(1));
    if (/^HS-\d+$/.test(h) && BYID[h]) {
      var r = BYID[h];
      if (view === "patterns" || view === "about") setView("map");
      else setView(view);
      openCase(r);
      return;
    }
    if (h === "national") { setView("map"); showNational(); return; }
    if (h.indexOf("search=") === 0) { $("search").value = h.slice(7); apply(); setView("list"); $("panel").hidden = true; return; }
    $("panel").hidden = true; current = null; document.title = "Iran: civilians as shields";
    setView(["map", "list", "footage", "patterns", "about"].indexOf(h) >= 0 ? h : "map");
  }
  window.addEventListener("hashchange", route);
  $("home").addEventListener("click", function (e) { e.preventDefault(); go("#map"); });

  // when the data date is known
  var asofTimer = setInterval(function () { if (DATA) { clearInterval(asofTimer); var p = DATA.asOf.split("-"); $("asof").textContent = "Data of " + (+p[2]) + " " + MONTHS[+p[1] - 1] + " " + p[0]; } }, 200);
})();
