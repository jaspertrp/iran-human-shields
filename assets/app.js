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
  var DATA = null, TEXTS = [], ALL = [], BYID = {}, SHOWN = [], current = null;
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
  function hasMedia(r) { return r.media.length > 0; }
  function playable(r) { return r.media.filter(function (m) { return m.emb || m.f; }).length; }

  /* ---------- loading ---------- */
  Promise.all([
    fetch("data/records.json").then(function (r) { return r.json(); }),
    fetch("data/basemap.json").then(function (r) { return r.json(); })
  ]).then(function (res) {
    DATA = res[0]; TEXTS = DATA.texts; ALL = DATA.records;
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
        color: hasMedia(r) ? "#ffffff" : "#0b0f17", weight: hasMedia(r) ? 1.6 : 1,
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
    if (k === "media") return playable(r) * 10 + r.media.length;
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
      var n = playable(r); tr.appendChild(el("td", "nowrap", n ? n + (n === 1 ? " item" : " items") : r.media.length ? "links" : ""));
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

    var pm = r.media.filter(function (m) { return m.f || m.emb; });
    if (pm.length) {
      c.appendChild(el("h3", null, "Footage, photos and audio"));
      var md = el("div", "media");
      pm.forEach(function (m) { md.appendChild(m.f ? localMedia(m) : embed(m)); });
      c.appendChild(md);
    }
    var lm = r.media.filter(function (m) { return !m.f && !m.emb; });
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
  function embed(m) {
    var box = el("div", "embed");
    var ph = el("div", "ph");
    var btn = el("button", "play", "▶"); btn.type = "button";
    btn.setAttribute("aria-label", "Play: " + m.p);
    ph.appendChild(btn);
    var t = el("div");
    t.appendChild(el("b", null, m.p));
    var host = m.emb === "tg" ? "Telegram" : "YouTube";
    t.appendChild(el("small", null, (m.t === "audio" ? "Audio" : "Video") + (m.len ? ", " + m.len : "") + ". Loads from " + host + " when you press play; " + host + " then sees your internet address."));
    ph.appendChild(t);
    box.appendChild(ph);
    btn.addEventListener("click", function () {
      var f = el("iframe");
      if (m.emb === "tg") { f.className = "tg"; f.src = "https://t.me/" + m.eid + "?embed=1&dark=1"; }
      else { f.className = "yt"; f.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(m.eid) + "?autoplay=1&rel=0"; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true; }
      f.title = m.p; f.referrerPolicy = "strict-origin";
      box.replaceChild(f, ph);
    });
    var o = link(m.u, "Open on " + host, "open");
    box.appendChild(o);
    return box;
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
     "Missiles shown among crowds at state rallies.",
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
    add("p", "Videos are shown from the publisher's own post on Telegram or YouTube and load only when you press play. They come from the posts cited as sources or from news outlets' channels. Preview frames were checked and nothing showing dead or wounded people was embedded; some footage shows damage after strikes. Photos and two hospital videos are free-licensed copies from Wikimedia Commons; their credits are in MEDIA_CREDITS.md.");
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
