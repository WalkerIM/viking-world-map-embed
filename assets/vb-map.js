/* VikingsBrand — Viking World Map.
   Leaflet self-hosted, NO tile servers: land from window.VB_MAP_LAND (Natural Earth,
   precomputed), dataset from window.VB_MAP_DATA (48 sourced locations + 6 guided journeys).
   The longship appears and sails ONLY while a guided journey is running (user-initiated).
   Filters, saga info cards, deep links (#id), localStorage "explored" progress. */
(function () {
  'use strict';
  if (window.VBMap) return;

  var CATS = { homeland: 'Homelands', raid: 'Raids & battles', trade: 'Trade & the East', settlement: 'Settlements & exploration' };
  var LS_KEY = 'vbMapExplored';

  var SHIP_SVG = '<svg viewBox="0 0 100 40" aria-hidden="true">' +
    '<path d="M50 4.5 L13 21.5 M50 4.5 L87 21.5" stroke="#1C1A17" stroke-width="0.7" opacity="0.5" fill="none"/>' +
    '<rect x="49" y="2.4" width="2" height="22" fill="#1C1A17"/>' +
    '<rect x="36" y="3.5" width="28" height="1.6" rx="0.8" fill="#1C1A17"/>' +
    '<path d="M38 6 H62 V16.5 Q50 20.8 38 16.5 Z" fill="#EDE4CE" stroke="#1C1A17" stroke-width="1.2" stroke-linejoin="round"/>' +
    '<path d="M41.8 6 v11.4 M45.9 6 v12.4 M50 6 v13 M54.1 6 v12.4 M58.2 6 v11.4" stroke="#B5341C" stroke-width="1.9"/>' +
    '<path d="M8 24 H92 Q84 31.5 50 32.6 Q16 31.5 8 24 Z" fill="#1C1A17"/>' +
    '<path d="M15 27.6 Q50 31 85 27.6" stroke="#EDE4CE" stroke-width="0.9" fill="none" opacity="0.4"/>' +
    '<path d="M9 24.5 C2.5 20 1.5 11 6.5 5.5 C5.5 11.5 7.5 16.5 13 20.5 Z" fill="#1C1A17"/>' +
    '<path d="M91 24.5 C98.5 19.5 100 9.5 93.5 3.5 C95.5 9.5 93.5 15.5 87 20.5 Z" fill="#1C1A17"/>' +
    '<path d="M93.5 3.5 C91.2 2.6 88.8 3.4 88.2 5.4 C89.8 4.8 91.4 5.2 92.2 6.6 Z" fill="#1C1A17"/>' +
    '<g stroke="#1C1A17" stroke-width="0.8">' +
    '<circle cx="24" cy="23.5" r="2.2" fill="#B5341C"/><circle cx="31.5" cy="23.5" r="2.2" fill="#EDE4CE"/>' +
    '<circle cx="39" cy="23.5" r="2.2" fill="#B5341C"/><circle cx="46.5" cy="23.5" r="2.2" fill="#EDE4CE"/>' +
    '<circle cx="54" cy="23.5" r="2.2" fill="#B5341C"/><circle cx="61.5" cy="23.5" r="2.2" fill="#EDE4CE"/>' +
    '<circle cx="69" cy="23.5" r="2.2" fill="#B5341C"/><circle cx="76.5" cy="23.5" r="2.2" fill="#EDE4CE"/></g>' +
    '<g fill="#B8860B"><circle cx="24" cy="23.5" r="0.7"/><circle cx="31.5" cy="23.5" r="0.7"/><circle cx="39" cy="23.5" r="0.7"/><circle cx="46.5" cy="23.5" r="0.7"/><circle cx="54" cy="23.5" r="0.7"/><circle cx="61.5" cy="23.5" r="0.7"/><circle cx="69" cy="23.5" r="0.7"/><circle cx="76.5" cy="23.5" r="0.7"/></g></svg>';

  function boot() {
    var el = document.getElementById('vb-map');
    if (!el || el.dataset.vbBooted || !window.L || !window.VB_MAP_LAND || !window.VB_MAP_DATA) return;
    el.dataset.vbBooted = '1';
    var DATA = window.VB_MAP_DATA;
    var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ---- map ---- */
    var MAX_BOUNDS = [[27, -80], [76, 72]];   /* east edge 72: al-Shash (Tashkent) at 69.2 E; land/rivers clipped at 78 */
    var map = L.map(el, {
      minZoom: 3, maxZoom: 7, zoomSnap: 0.5, zoomControl: true,
      attributionControl: false, worldCopyJump: false,
      maxBounds: MAX_BOUNDS, maxBoundsViscosity: 1.0,
      renderer: L.svg({ padding: 0.4 })
    });
    function clampMinZoom() {
      var cover = map.getBoundsZoom(MAX_BOUNDS, true);
      map.setMinZoom(Math.min(Math.max(3, cover), 7));
      if (map.getZoom() < map.getMinZoom()) map.setZoom(map.getMinZoom());
    }
    function resetView() { glide(null, function () { map.fitBounds([[36, -25], [70, 40]], { animate: !reduceMotion }); }); }
    map.fitBounds([[36, -25], [70, 40]]);
    clampMinZoom();
    map.on('resize', clampMinZoom);

    /* the open card covers the bottom of the map, so the south limit drops by the card's height:
       southern places can then be moved clear above it. Without a card the limit is the chart edge */
    function southPad(z, quiet) {
      var set = function (b) { if (quiet) map.options.maxBounds = L.latLngBounds(b); else map.setMaxBounds(b); };
      if (!card || !card.classList.contains('is-open')) { set(MAX_BOUNDS); return; }
      if (z == null) z = map.getZoom();
      var ch = Math.min(card.getBoundingClientRect().height, map.getSize().y * 0.75);
      var p = map.project(L.latLng(MAX_BOUNDS[0][0], 0), z); p.y += ch;
      set([[map.unproject(p, z).lat, MAX_BOUNDS[0][1]], MAX_BOUNDS[1]]);
    }
    /* a camera move with the new limit: setMaxBounds starts its own short pan, and when that pan ends
       it cancels the move in progress. So the limit is lifted, the move starts, the limit is set quietly */
    function glide(z, move) {
      map.options.maxBounds = L.latLngBounds([[-85, -400], [85, 400]]);
      move();
      southPad(z, true);
    }

    /* focus a point; the card is a bottom panel on every screen, so shift the point up by
       half the card's real height — it lands centred in the visible strip above the bottom panel */
    function focusOn(lat, lng, minZ) {
      var z = Math.max(map.getZoom(), minZ || 4.5);
      var target = L.latLng(lat, lng);
      if (card && card.classList.contains('is-open')) {
        var ch = Math.min(card.getBoundingClientRect().height, map.getSize().y * 0.75);
        var p = map.project(target, z);
        p.y += ch / 2;
        target = map.unproject(p, z);
      }
      glide(z, function () { map.flyTo(target, z, { duration: reduceMotion ? 0 : .7 }); });
    }

    /* ---- land: double-stroked "old chart" coastlines (ink line + soft ochre glow) ---- */
    var glowStyle = { stroke: true, color: '#9c7c45', weight: 4.5, opacity: .16, fill: false, interactive: false };
    var landStyle = { stroke: true, color: '#7a5f33', weight: 1.1, opacity: .95,
                      fill: true, fillColor: '#f5eeda', fillOpacity: .6, className: 'vb-land', interactive: false };
    var land = L.layerGroup();
    window.VB_MAP_LAND.forEach(function (rings) { L.polygon(rings, glowStyle).addTo(land); });
    window.VB_MAP_LAND.forEach(function (rings) { L.polygon(rings, landStyle).addTo(land); });
    /* river centerlines — the eastern "river roads" the Norse actually travelled */
    if (window.VB_MAP_RIVERS) {
      var riverStyle = { color: '#7a6a45', weight: .9, opacity: .5, interactive: false };
      window.VB_MAP_RIVERS.forEach(function (pts) { L.polyline(pts, riverStyle).addTo(land); });
    }
    land.addTo(map);

    /* ---- chart dressing: engraved sea creatures + latin sea names (decor only) ---- */
    var SERPENT_SVG = '<svg viewBox="0 0 80 40" aria-hidden="true"><path d="M6 27 Q13 13 21 25 Q25 31 31 26 M35 26 Q42 12 50 24 Q54 30 60 25" fill="none" stroke="#6b5233" stroke-width="3" stroke-linecap="round"/><path d="M62 24 Q66 15 74 15 Q78 15 78 19 Q78 23 73 23 Q68 23 66 26 Z" fill="#6b5233"/><circle cx="74.5" cy="18" r="1.1" fill="#f5eeda"/></svg>';
    var serpentUrl = el.getAttribute('data-vb-serpent'), whaleUrl = el.getAttribute('data-vb-whale');
    function decorHtml(kind, flip) {
      var url = kind === 'whale' ? whaleUrl : serpentUrl;
      if (url) return '<img src="' + url + '" alt=""' + (flip ? ' style="transform:scaleX(-1)"' : '') + '>';
      return SERPENT_SVG;
    }
    [{ pt: [54.5, -31.0], kind: 'serpent', size: [88, 59] },
     { pt: [67.0, -3.5], kind: 'whale', size: [74, 49], flip: true },
     { pt: [36.5, -11.5], kind: 'serpent', size: [74, 49], flip: true }].forEach(function (d) {
      L.marker(d.pt, { icon: L.divIcon({ className: 'vb-decor', html: decorHtml(d.kind, d.flip),
        iconSize: d.size, iconAnchor: [d.size[0] / 2, d.size[1] / 2] }),
        interactive: false, keyboard: false, zIndexOffset: -500 }).addTo(map);
    });
    [['Mare Norvegicum', 68.2, 2.0], ['Mare Balticum', 58.9, 19.9], ['Oceanus Occidentalis', 51.5, -38.0], ['Mare Nostrum', 38.2, 6.5], ['Mare Caspium', 42.3, 50.6]].forEach(function (lb) {
      L.marker([lb[1], lb[2]], { icon: L.divIcon({ className: 'vb-sealabel', html: '<span>' + lb[0] + '</span>', iconSize: [220, 20], iconAnchor: [110, 10] }),
        interactive: false, keyboard: false, zIndexOffset: -400 }).addTo(map);
    });

    /* ---- land labels: the regions as the Norse named them (modern name beneath) ----
       [Old Norse, modern, lat, lon, priority]: higher priority wins a collision.
       Laid out greedily in priority order at every zoom/pan: each label tries its
       anchor first, then a ring of nearby offsets, and is dropped only if every
       candidate would sit under a pin or another label. */
    var REGIONS = [
      ['Nóregr', 'Norway', 61.8, 8.0, 10],
      ['Svíþjóð', 'Sweden', 61.3, 15.2, 10],
      ['Ísland', 'Iceland', 64.9, -18.6, 10],
      ['Grœnland', 'Greenland', 63.3, -44.0, 10],
      ['Danmǫrk', 'Denmark', 56.2, 9.2, 9],
      ['England', null, 52.5, 0.7, 9],
      ['Írland', 'Ireland', 53.4, -8.2, 9],
      ['Frakkland', 'France', 47.2, 2.4, 9],
      ['Garðaríki', 'Kievan Rus', 56.5, 34.5, 9],
      ['Vínland', 'Newfoundland', 48.7, -56.5, 8],
      ['Skotland', 'Scotland', 57.3, -4.4, 7],
      ['Saxland', 'Germany', 51.0, 10.4, 7],
      ['Spánland', 'Spain', 40.2, -3.9, 7],
      ['Serkland', 'Abbasid Caliphate', 31.0, 42.5, 6],
      ['Langbarðaland', 'Italy', 44.2, 11.2, 5],
      ['Frísland', 'Frisia', 53.1, 6.2, 4],
      ['Kúrland', 'Courland', 56.9, 22.5, 4],
      ['Bretland', 'Wales', 52.3, -3.7, 3]
    ];
    /* candidate offsets in px, tried in order: on the spot, then above/below, then aside */
    var LABEL_TRIES = [[0, 0], [0, -30], [0, 30], [-52, 0], [52, 0], [0, -54], [0, 54], [-52, -30], [52, -30]];
    var regionMarkers = REGIONS.map(function (r) {
      var html = '<span class="on">' + r[0] + '</span>' + (r[1] ? '<span class="mod">' + r[1] + '</span>' : '');
      /* rough box: small-caps glyphs with wide letter-spacing run ~7.6px each */
      var w = Math.max(String(r[0]).length, String(r[1] || '').length * 0.76) * 7.6 + 10;
      var mk = L.marker([r[2], r[3]], { icon: L.divIcon({ className: 'vb-regionlabel', html: html, iconSize: [180, 34], iconAnchor: [90, 17] }),
        interactive: false, keyboard: false, zIndexOffset: -450 });
      return { mk: mk, ll: L.latLng(r[2], r[3]), w: w, h: r[1] ? 30 : 20, pri: r[4] };
    });
    regionMarkers.sort(function (a, b) { return b.pri - a.pri; });
    function boxesHit(a, b, padX, padY) {
      return a.l < b.r + padX && a.r > b.l - padX && a.t < b.b + padY && a.b > b.t - padY;
    }
    function updateRegionLabels() {
      var size = map.getSize(), taken = [];
      /* every pin currently on the map is an obstacle: a name must never sit under one */
      Object.keys(markers).forEach(function (id) {
        var m = markers[id];
        if (!map.hasLayer(m) && !(groups[byId[id].cat] && groups[byId[id].cat].hasLayer(m))) return;
        var p = map.latLngToContainerPoint(m.getLatLng());
        taken.push({ l: p.x - 13, r: p.x + 13, t: p.y - 32, b: p.y + 3 });
      });
      regionMarkers.forEach(function (o) {
        var p0 = map.latLngToContainerPoint(o.ll), spot = null;
        for (var i = 0; i < LABEL_TRIES.length && !spot; i++) {
          var x = p0.x + LABEL_TRIES[i][0], y = p0.y + LABEL_TRIES[i][1];
          var box = { l: x - o.w / 2, r: x + o.w / 2, t: y - o.h / 2, b: y + o.h / 2 };
          if (box.l < 4 || box.r > size.x - 4 || box.t < 4 || box.b > size.y - 4) continue;
          var clash = taken.some(function (q) { return boxesHit(box, q, 5, 3); });
          if (!clash) spot = { box: box, ll: map.containerPointToLatLng(L.point(x, y)) };
        }
        if (spot) {
          taken.push(spot.box);
          o.mk.setLatLng(spot.ll);
          if (!map.hasLayer(o.mk)) o.mk.addTo(map);
        } else if (map.hasLayer(o.mk)) map.removeLayer(o.mk);
      });
    }
    map.on('zoomend moveend resize', updateRegionLabels);

    /* ---- explored (localStorage) ---- */
    var byId = Object.create(null), markers = {}, groups = {}; /* byId is asked with words from the address bar: "constructor" must find nothing */
    function getExplored() {
      try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch (e) { return []; }
    }
    function addExplored(id) {
      var ex = getExplored();
      if (ex.indexOf(id) === -1) { ex.push(id); try { localStorage.setItem(LS_KEY, JSON.stringify(ex)); } catch (e) {} }
      updateProgress();
    }
    function updateProgress() {
      var elp = document.querySelector('[data-vb="map-progress"]');
      if (!elp) return;
      var n = getExplored().filter(function (id) { return byId[id]; }).length;
      elp.innerHTML = 'Explored <strong>' + n + ' / ' + DATA.locations.length + '</strong> places' +
        (n >= DATA.locations.length
          ? '. You have sailed the whole known world ⚔ Your reward: code <strong>VALHALLA10</strong> for 10% off in the shop.'
          : '');
    }

    /* ---- journey route lines ---- */
    /* each journey gets its own period-ink colour; the journey chips double as the legend */
    var JOURNEY_COL = {
      'leif-erikson-vinland': '#2E6E6A',
      'north-atlantic-stepping-stones': '#4C6E9C',
      'great-heathen-army': '#3B3630',
      'birka-to-baghdad-silver-route': '#B8860B',
      'dnieper-route-to-miklagard': '#6E4A7E',
      'hastein-bjorn-mediterranean': '#B5341C'
    };
    function journeyColor(id) { return JOURNEY_COL[id] || '#B5341C'; }
    /* compact chip labels for narrow screens (full names shown on desktop) */
    var JOURNEY_SHORT = {
      'leif-erikson-vinland': 'Leif Erikson → Vinland',
      'north-atlantic-stepping-stones': 'North Atlantic Stones',
      'great-heathen-army': 'Great Heathen Army',
      'birka-to-baghdad-silver-route': 'Silver Route → Baghdad',
      'dnieper-route-to-miklagard': 'Dnieper → Miklagarðr',
      'hastein-bjorn-mediterranean': 'Mediterranean Raid'
    };
    var routesLayer = L.layerGroup();
    var journeyLines = {};
    var journeyArrows = {};
    var ARROW_SVG = '<svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.5 1.5 L9 6 L2.5 10.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    (DATA.journeys || []).forEach(function (j) {
      var col = journeyColor(j.id);
      var line = L.polyline([],
        { color: col, weight: 2.2, opacity: .8, className: 'vb-route-line', interactive: true });
      line.bindTooltip('⛵ ' + j.name + ': click to sail', { className: 'vb-mk-tip', sticky: true });
      line.on('click', function () { startJourney(j.id); });
      line.on('mouseover', function () { highlightRoute(j.id); });
      line.on('mouseout', function () { if (!journey) highlightRoute(null); });
      /* the same journeys are buttons above the map: keep the lines out of the Tab order */
      line.on('add', function () { var e = line.getElement(); if (e) e.setAttribute('tabindex', '-1'); });
      journeyLines[j.id] = line;
      drawRoute(j, j.waypoints.length);
    });
    /* the line and its direction chevrons through the first n waypoints; n = 0 takes the route off the map */
    function drawRoute(j, n) {
      var line = journeyLines[j.id];
      if (line._vbN === n) return;
      line._vbN = n;
      (journeyArrows[j.id] || []).forEach(function (m) { routesLayer.removeLayer(m); });
      journeyArrows[j.id] = [];
      if (!n) { routesLayer.removeLayer(line); return; }
      var pts = j.waypoints.slice(0, n).map(function (w) { return [w.lat, w.lon]; });
      line.setLatLngs(pts);
      if (!routesLayer.hasLayer(line)) routesLayer.addLayer(line);
      /* Mercator preserves angles, so a bearing computed at one zoom stays correct at every zoom */
      var Z = 5;
      var proj = pts.map(function (p) { return map.project(L.latLng(p[0], p[1]), Z); });
      var segs = [], total = 0;
      for (var i = 1; i < proj.length; i++) { var d = proj[i].distanceTo(proj[i - 1]); segs.push(d); total += d; }
      var nArrows = Math.min(4, Math.max(2, Math.round(total / 260)));
      for (var a = 1; a <= nArrows; a++) {
        var target = total * a / (nArrows + 1), run = 0, k = 0;
        while (k < segs.length - 1 && run + segs[k] < target) { run += segs[k]; k++; }
        var f = segs[k] ? (target - run) / segs[k] : 0;
        var P = proj[k], Q = proj[k + 1];
        var ang = Math.atan2(Q.y - P.y, Q.x - P.x) * 180 / Math.PI;
        var ll = map.unproject(L.point(P.x + (Q.x - P.x) * f, P.y + (Q.y - P.y) * f), Z);
        var am = L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({
          className: 'vb-rt-arrowwrap',
          html: '<span class="vb-rt-arrow" style="color:' + journeyColor(j.id) + ';transform:rotate(' + ang.toFixed(1) + 'deg)">' + ARROW_SVG + '</span>',
          iconSize: [12, 12], iconAnchor: [6, 6] }) });
        am.addTo(routesLayer);
        journeyArrows[j.id].push(am);
      }
    }
    function placeAt(wp) { /* the place on the map that a journey stop stands on, if any */
      return DATA.locations.find(function (l) { return Math.abs(l.lat - wp.lat) < 0.02 && Math.abs(l.lon - wp.lon) < 0.02; });
    }
    /* how many waypoints of a route exist in a year: up to the last stop before the first one still to come.
       A stop without a place on the map takes the year of the stop before it */
    function routeLength(j, year) {
      var y = j.year || 793, stops = 0, n = 0;
      if (y > year) return 0;
      for (var k = 0; k < j.waypoints.length; k++) {
        if (j.waypoints[k].shaping) continue;
        var p = placeAt(j.waypoints[k]);
        if (p) y = p.year || 793;
        if (y > year) break;
        stops++; n = k + 1;
      }
      return stops < 2 ? 0 : n;
    }
    routesLayer.addTo(map);
    /* hovering a line or its chip lifts that journey and fades the rest */
    function highlightRoute(jid) {
      Object.keys(journeyLines).forEach(function (id) {
        var on = !jid || id === jid;
        journeyLines[id].setStyle({ opacity: on ? (jid ? 1 : .8) : .18, weight: jid && id === jid ? 3.4 : 2.2 });
        journeyArrows[id].forEach(function (m) { m.setOpacity(on ? 1 : .15); });
      });
    }

    /* ---- location markers ---- */
    Object.keys(CATS).forEach(function (c) { groups[c] = L.layerGroup().addTo(map); });
    /* drop-pin markers with a category glyph (axe / coin / house / crown) */
    var PIN_COL = { homeland: '#1C1A17', raid: '#B5341C', trade: '#B8860B', settlement: '#4A6741' };
    var PIN_GLYPH = {
      homeland: '<path d="M8.5 14.8 L9.1 9.9 L11 11.7 L12 8.8 L13 11.7 L14.9 9.9 L15.5 14.8 Z" fill="{C}"/>',
      raid: '<path d="M9.6 15.2 L14.7 8.8" stroke="{C}" stroke-width="1.7" stroke-linecap="round" fill="none"/><path d="M12.4 7.5 Q15.9 6.7 17.3 9.4 Q15 10 13.6 11.7 Z" fill="{C}"/>',
      trade: '<circle cx="12" cy="11.8" r="3.4" fill="none" stroke="{C}" stroke-width="1.7"/><path d="M12 9.7 v4.2" stroke="{C}" stroke-width="1.4" fill="none"/>',
      settlement: '<path d="M8.3 12.3 L12 8.9 L15.7 12.3 V15.4 H8.3 Z" fill="{C}"/>'
    };
    function pinHtml(cat, explored) {
      var col = PIN_COL[cat] || '#1C1A17';
      return '<span class="vb-mk vb-mk--' + cat + (explored ? ' is-explored' : '') + '">' +
        '<svg viewBox="0 0 24 32" aria-hidden="true">' +
        '<path d="M12 31 C12 31 2.6 19.6 2.6 11.8 A9.4 9.4 0 1 1 21.4 11.8 C21.4 19.6 12 31 12 31 Z" fill="' + col + '" stroke="#f6f1e7" stroke-width="1.7"/>' +
        '<circle cx="12" cy="11.8" r="6.2" fill="#f6f1e7"/>' +
        (PIN_GLYPH[cat] || '').split('{C}').join(col) +
        '</svg></span>';
    }
    /* pins catch taps a little beside them too, which can cover the pin next door: the drawn pin under the finger wins */
    function tappedPlace(e) {
      if (!e || !(e.clientX || e.clientY) || !document.elementsFromPoint) return null;
      var mk = document.elementsFromPoint(e.clientX, e.clientY).find(function (n) { return n.closest('.vb-mk'); });
      var wrap = mk && mk.closest('.vb-mk-wrap');
      return wrap ? wrap._vbLoc : null;
    }
    DATA.locations.forEach(function (loc) {
      byId[loc.id] = loc;
      var explored = getExplored().indexOf(loc.id) !== -1;
      var icon = L.divIcon({
        className: 'vb-mk-wrap',
        html: pinHtml(loc.cat, explored),
        iconSize: [24, 32], iconAnchor: [12, 30]
      });
      var m = L.marker([loc.lat, loc.lon], { icon: icon, keyboard: true, alt: loc.name });
      m.bindTooltip(loc.name, { className: 'vb-mk-tip', direction: 'top', offset: [0, -30] });
      m.on('add', function () {
        var e = m.getElement();
        if (e) { e.setAttribute('role', 'button'); e.setAttribute('aria-label', loc.name); e._vbLoc = loc; }
      });
      m.on('click', function (ev) {
        var hit = tappedPlace(ev.originalEvent) || loc;
        if (measure.on) { measurePick(hit); return; }
        openLocation(hit.id, true);
      });
      /* keyboard: Enter or Space on a pin opens it and moves focus into the card; a mouse click never moves focus */
      m.on('keydown', function (ev) {
        var k = ev.originalEvent; if (k.keyCode !== 13 && k.keyCode !== 32) return;
        k.preventDefault();
        if (measure.on) { measurePick(loc); return; }
        openLocation(loc.id, true);
        if (!card) return;
        kbPin = loc.id;
        card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true });
      });
      m.addTo(groups[loc.cat] || map);
      markers[loc.id] = m;
    });

    /* the great towns keep their name visible once zoomed in close enough */
    var CITY_LABEL_IDS = ['jorvik-york', 'dublin', 'birka', 'hedeby', 'kaupang', 'constantinople-miklagard'];
    function updateCityLabels() {
      var on = map.getZoom() >= 5.5;
      CITY_LABEL_IDS.forEach(function (id) {
        var m = markers[id]; if (!m || on === !!m._vbPermTip) return;
        m._vbPermTip = on;
        m.unbindTooltip();
        m.bindTooltip(byId[id].name, on
          ? { className: 'vb-mk-tip vb-mk-tip--perm', direction: 'top', offset: [0, -30], permanent: true }
          : { className: 'vb-mk-tip', direction: 'top', offset: [0, -30] });
      });
    }
    map.on('zoomend', updateCityLabels);
    map.on('zoomend', function () { updateAlso(map.getZoom()); southPad(); });
    updateCityLabels();
    updateRegionLabels();

    /* ---- filter-state sync ---- */
    function syncFilterButtons() {
      var allOn = map.hasLayer(routesLayer);
      Object.keys(groups).forEach(function (c) { if (!map.hasLayer(groups[c])) allOn = false; });
      document.querySelectorAll('[data-vb-cat]').forEach(function (b) {
        var c = b.getAttribute('data-vb-cat');
        var on = c === 'all' ? allOn : c === 'routes' ? map.hasLayer(routesLayer) : !!(groups[c] && map.hasLayer(groups[c]));
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (c === 'all') b.classList.toggle('is-allon', on);
      });
    }

    /* ---- info card ---- */
    var card = document.querySelector('[data-vb="map-card"]');
    var cardCols = card && card.querySelector('.cols');
    /* the story scrolls inside .cols: fade its bottom edge while there is more text below,
       and let the keyboard reach it (arrow keys scroll a focused box) */
    function updateMore() {
      if (!cardCols) return;
      cardCols.classList.toggle('has-more', cardCols.scrollTop + cardCols.clientHeight < cardCols.scrollHeight - 2);
      if (cardCols.scrollHeight > cardCols.clientHeight + 2) cardCols.setAttribute('tabindex', '0');
      else cardCols.removeAttribute('tabindex');
    }
    if (cardCols) cardCols.addEventListener('scroll', updateMore, { passive: true });
    map.on('resize', updateMore);
    /* pins closer than a fingertip to the open one: they are named in its card, so they can be reached without zooming in */
    function updateAlso(z) {
      var row = card && card.querySelector('.also');
      if (!card || (!row && !cardCols)) return;
      if (!row) {
        row = document.createElement('p'); row.className = 'also'; row.hidden = true;
        (card.querySelector('.c1') || cardCols).appendChild(row);
      }
      var loc = openPlace(), near = [];
      if (loc) {
        var at = map.project([loc.lat, loc.lon], z);
        near = DATA.locations.filter(function (l) { return l !== loc && groups[l.cat] && map.hasLayer(groups[l.cat]) && groups[l.cat].hasLayer(markers[l.id]); })
          .map(function (l) { return { l: l, d: map.project([l.lat, l.lon], z).distanceTo(at) }; })
          .filter(function (n) { return n.d < 24; })
          .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
      }
      /* same names as before: the buttons stay, and so do the focus and a tap in progress */
      var key = near.map(function (n) { return n.l.id; }).join();
      if (row._vbKey === key && row.hidden === !key) return;
      row._vbKey = key;
      row.hidden = !key;
      row.textContent = near.length ? 'Also here: ' : '';
      near.forEach(function (n, i) {
        if (i) row.appendChild(document.createTextNode(' · '));
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = n.l.name;
        b.addEventListener('click', function () {
          openLocation(n.l.id, true);
          card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); /* this button is gone now */
        });
        row.appendChild(b);
      });
      updateMore();
      southPad(z, true); /* the card may have changed its height */
    }
    /* the address people share is always the main page, from the embed too */
    var PAGE_URL = 'https://vikingsbrand.co/pages/viking-world-map';
    function selectAll(box) { box.select(); try { box.setSelectionRange(0, box.value.length); } catch (e) {} } /* older iPhones ignore select() on a read-only field */
    /* resolves only when the text is really on the clipboard. Inside someone else's iframe the browser
       refuses navigator.clipboard, so the old way is tried next: from the given field, or from a hidden one */
    function copyText(text, field) {
      var old = function () {
        var was = document.activeElement, box = field, ok = false;
        if (!box) {
          box = document.createElement('textarea');
          box.value = text; box.readOnly = true; box.tabIndex = -1;
          box.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
          (card || document.body).appendChild(box);
        }
        box.focus({ preventScroll: true }); selectAll(box);
        try { ok = document.execCommand('copy'); } catch (e) {}
        if (!field) { box.parentNode.removeChild(box); if (was && was.focus) was.focus({ preventScroll: true }); }
        return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
      };
      try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(old); } catch (e) {}
      return old();
    }
    function copyLinkButton(link) {
      var b = document.createElement('button'), t = document.createElement('span'), back = 0;
      b.type = 'button'; b.className = 'vb-foot-btn vb-foot-btn--copy';
      b.title = 'Copy link';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
        '<path d="M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.2-1.2"/></svg>';
      t.className = 't'; t.setAttribute('aria-live', 'polite'); t.textContent = 'Copy link';
      b.appendChild(t);
      b.addEventListener('click', function () {
        copyText(PAGE_URL + link).then(function () {
          t.textContent = 'Link copied'; b.classList.add('is-said');
          clearTimeout(back);
          back = setTimeout(function () { t.textContent = 'Copy link'; b.classList.remove('is-said'); }, 2000);
        }, function () { if (b.parentNode) copyFail(b.parentNode, PAGE_URL + link); });
      });
      return b;
    }
    /* copying refused: the row shows the link, selected, until the reader leaves it */
    function copyFail(foot, url) {
      endCopyFail();
      if (journey) pauseJourney(); /* the next stop would take the link away */
      var p = document.createElement('label'), box = document.createElement('input');
      p.className = 'vb-copyfail'; p.textContent = 'Press Ctrl+C to copy the link.';
      box.type = 'text'; box.readOnly = true; box.value = url;
      box.addEventListener('blur', function () { setTimeout(endCopyFail, 0); });
      p.appendChild(box); foot.appendChild(p); foot.classList.add('is-copyfail');
      box.focus({ preventScroll: true }); selectAll(box);
      updateMore(); southPad();
    }
    function endCopyFail() {
      var p = card && card.querySelector('.vb-copyfail'); if (!p) return;
      p.parentNode.classList.remove('is-copyfail');
      p.parentNode.removeChild(p);
      updateMore();
    }
    function setHash(h) { try { history.replaceState(null, '', h || location.pathname + location.search); } catch (e) { if (h) location.hash = h; } }
    /* "#dublin" or "#journey-great-heathen-army"; anything else in the address (#viking-quiz) is not ours */
    function hashTarget() {
      var h = (location.hash || '').slice(1), jid = h.indexOf('journey-') === 0 ? h.slice(8) : '';
      if (byId[h]) return { place: h };
      if (jid && DATA.journeys.some(function (j) { return j.id === jid; })) return { journey: jid };
      return null;
    }
    function setCard(f) {
      /* f: {cat, catClass, title, norse, date, hook, sum, gem, quote:{text,by,url}, src:{title,url}, next:{label,fn},
         more:{title,url} = our own article about the place (main page only),
         foot:[{label,fn,cls}] = extra buttons in the bottom row, before .next,
         link: '#…' = what "Copy link" at the end of the row adds to the page address} */
      if (!card) return;
      endCardMeasure();
      var also = card.querySelector('.also'); if (also) also.hidden = true; /* openLocation fills it again */
      var catEl = card.querySelector('.cat');
      catEl.textContent = f.cat || ''; catEl.className = 'cat ' + (f.catClass || '');
      var titleEl = card.querySelector('.vb-map-card__title') || card.querySelector('h3');
      if (titleEl) titleEl.textContent = f.title || '';
      var fill = function (sel, txt) {
        var n = card.querySelector(sel); if (!n) return n;
        n.style.display = txt ? '' : 'none'; if (txt) n.textContent = txt; return n;
      };
      var norse = card.querySelector('.norse');
      norse.style.display = f.norse ? '' : 'none';
      if (f.norse) norse.innerHTML = 'Old Norse: <em>' + f.norse + '</em>';
      fill('.date', f.date);
      fill('.hook', f.hook);
      fill('.sum', f.sum);
      var gem = card.querySelector('.gem');
      gem.style.display = f.gem ? '' : 'none';
      if (f.gem) gem.innerHTML = '<strong>⚔ Worth knowing:</strong> ' + f.gem.replace(/</g, '&lt;');
      var q = card.querySelector('.q');
      if (f.quote && f.quote.text) {
        q.style.display = '';
        q.querySelector('.qt').textContent = '“' + f.quote.text + '”';
        q.querySelector('cite').innerHTML = f.quote.url
          ? '<a href="' + f.quote.url + '" target="_blank" rel="noopener">' + (f.quote.by || 'source') + '</a>'
          : (f.quote.by || '');
      } else { q.style.display = 'none'; }
      var src = card.querySelector('.src');
      if (f.src && f.src.url) { src.style.display = ''; src.innerHTML = 'Source: <a href="' + f.src.url + '" target="_blank" rel="noopener">' + f.src.title + '</a>'; }
      else { src.style.display = 'none'; }
      var phone = window.matchMedia && matchMedia('(max-width:720px), (max-height:520px)').matches;
      var rm = card.querySelector('.rm');
      if (rm) { rm.parentNode.removeChild(rm); rm = null; }
      if (f.more && f.more.url && !document.body.classList.contains('vb-embed')) {
        rm = document.createElement('p'); rm.className = 'rm';
        rm.appendChild(document.createTextNode('Read more: '));
        var ra = document.createElement('a'); ra.href = f.more.url; ra.textContent = f.more.title + ' →';
        rm.appendChild(ra);
        src.parentNode.insertBefore(rm, src.nextSibling);
      }
      var next = card.querySelector('.next');
      if (f.next) { next.style.display = ''; next.textContent = f.next.label; next.onclick = f.next.fn; }
      else { next.style.display = 'none'; }
      var foot = card.querySelector('.vb-map-card__foot');
      if (foot) {
        /* rebuilt at every stop: a keyboard user on Pause or Next stays on that button */
        var had = foot.contains(document.activeElement) ? document.activeElement.className : '';
        foot.querySelectorAll('.vb-foot-btn').forEach(function (b) { foot.removeChild(b); });
        (f.foot || []).forEach(function (o) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'vb-foot-btn' + (o.cls ? ' ' + o.cls : '');
          b.textContent = o.label; b.addEventListener('click', o.fn);
          foot.insertBefore(b, next);
          if (had === b.className) b.focus({ preventScroll: true });
        });
        endCopyFail();
        if (f.link) {
          var cb = copyLinkButton(f.link);
          foot.appendChild(cb);
          if (had.indexOf('vb-foot-btn--copy') > -1) cb.focus({ preventScroll: true }); /* it may still have said "Link copied" */
        }
        if (rm && !phone) foot.insertBefore(rm, next.nextSibling); /* desktop: in the row that is always in sight; under the source it would be scrolled away */
        foot.style.display = (f.next || f.link || (f.foot || []).length) ? '' : 'none';
        if (had && !foot.contains(document.activeElement) && f.next) next.focus({ preventScroll: true });
      }
      /* phones: a place card opens collapsed (title, date, hook) so the map stays visible;
         "Read the full story" expands it. Journey narration cards always open in full. */
      var more = card.querySelector('.vb-more');
      if (!more) {
        more = document.createElement('button');
        more.type = 'button'; more.className = 'vb-more'; more.textContent = 'Read the full story ▾';
        more.addEventListener('click', function () { card.classList.remove('is-collapsed'); updateMore(); southPad(); });
        if (cardCols) cardCols.appendChild(more);
      }
      card.classList.toggle('is-journey', /cat--journey/.test(f.catClass || ''));
      card.classList.toggle('is-collapsed', !!(phone && f.collapse && (f.sum || f.gem || f.quote)));
      card.classList.add('is-open');
      if (cardCols) cardCols.scrollTop = 0;
      updateMore();
    }
    var activePinId = null;
    function setActivePin(id) {
      if (activePinId && markers[activePinId]) {
        var prev = markers[activePinId].getElement();
        if (prev) { var ps = prev.querySelector('.vb-mk'); if (ps) ps.classList.remove('is-active'); }
        markers[activePinId].setZIndexOffset(0);
      }
      activePinId = id;
      if (id && markers[id]) {
        var el2 = markers[id].getElement();
        if (el2) { var s2 = el2.querySelector('.vb-mk'); if (s2) s2.classList.add('is-active'); }
        markers[id].setZIndexOffset(300);
      }
      syncStart();
    }
    /* the place whose card is open, or nothing (a journey and the measure card are not a place) */
    function openPlace() { return !journey && card && !card.classList.contains('is-measure') && byId[activePinId] || null; }
    /* embed code: "Start at: Dublin" while a place is open. Ticked, the code opens there; otherwise it is the code from the page */
    var embedTxt = document.querySelector('[data-vb="map-embed-code"]'), embedCode = embedTxt && embedTxt.defaultValue; /* not .value: after a reload the browser may put the edited code back */
    var startRow = embedTxt && document.querySelector('[data-vb="embed-start"]'), startBox = startRow && startRow.querySelector('input');
    function syncStart() {
      if (!startBox) return;
      var loc = openPlace();
      startRow.hidden = !loc;
      if (loc) startRow.querySelector('b').textContent = loc.name; else startBox.checked = false;
      embedTxt.value = loc && startBox.checked ? embedCode.replace('https://map.vikingsbrand.co/"', 'https://map.vikingsbrand.co/#' + loc.id + '"') : embedCode;
    }
    /* one thing at a time: a place, a journey, the timeline playing or measuring; starting one ends the others */
    function setMode(name) {
      if (name !== 'era') stopEraPlay();
      stopJourney();
      if (measure.on) measureReset(false);
      if (name === 'era' || name === 'measure') { kbPin = null; closeCard(); } /* focus stays on the button just pressed */
    }
    var kbPin = null; /* id of the pin that gets focus back when a card opened from the keyboard closes */
    function dismissCard() { stopJourney(); closeCard(); }
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || document.fullscreenElement) return;
      if (card && card.classList.contains('is-open')) { dismissCard(); return; }
      var st = document.querySelector('.vb-map-stage.is-fakefs'), fb = document.querySelector('[data-vb="fs"]');
      if (st && fb) fb.click();
    });
    function closeCard() {
      endCardMeasure();
      if (kbPin && markers[kbPin]) {
        var pe = markers[kbPin].getElement();
        kbPin = null;
        if (pe) setTimeout(function () { pe.focus({ preventScroll: true }); }, 0);
      }
      if (card) card.classList.remove('is-open');
      southPad();
      setActivePin(null);
      if (hashTarget()) setHash('');
    }
    function openLocation(id, pan, full) {
      var loc = byId[id]; if (!loc) return;
      setMode('place');
      if (eraYear !== Infinity && (loc.year || 793) > eraYear) resetEra();
      var grp = groups[loc.cat];
      if (grp && !map.hasLayer(grp)) { grp.addTo(map); syncFilterButtons(); }
      setCard({
        cat: CATS[loc.cat] || loc.cat, catClass: 'cat--' + loc.cat,
        title: loc.name, norse: loc.norse, date: loc.date,
        hook: loc.hook, sum: loc.summary, gem: loc.gem, quote: loc.quote, src: loc.source, more: loc.link, collapse: !full, link: '#' + id,
        next: (loc.next && byId[loc.next]) ? { label: 'Next stop: ' + byId[loc.next].name + ' →',
          fn: function () { openLocation(loc.next, true); } } : null
      });
      if (kbPin) kbPin = id; /* Next stop moves the map on, so focus returns to the place on screen */
      addExplored(id);
      var mk = markers[id] && markers[id].getElement();
      if (mk) { var s = mk.querySelector('.vb-mk'); if (s) s.classList.add('is-explored'); }
      setActivePin(id);
      updateAlso(pan ? Math.max(map.getZoom(), 4.5) : map.getZoom()); /* as it will be after the flight; before it, so the card has its final height */
      if (pan) focusOn(loc.lat, loc.lon, 4.5);
      setHash('#' + id);
    }
    if (card) card.querySelector('.close').addEventListener('click', dismissCard);

    /* ============ JOURNEYS — the ship exists & moves ONLY while a journey runs ============ */
    var RAVEN_SVG = '<svg viewBox="0 0 64 40" aria-hidden="true">' +
      '<path d="M6 21 Q17 6 30 13 L33 9 Q36 5.5 41 7 L38.5 11 Q52 10 60 23 Q48 18.5 40 19.5 L45 31 L35.5 21.5 Q21 27 6 21 Z" fill="#1C1A17"/>' +
      '<circle cx="36.5" cy="11.5" r="1" fill="#EDE4CE"/></svg>';
    var shipIcon = L.divIcon({ className: 'vb-ship-wrap', html: '<span class="vb-ship">' + SHIP_SVG + '</span>', iconSize: [46, 18], iconAnchor: [23, 12] });
    var ravenIcon = L.divIcon({ className: 'vb-ship-wrap', html: '<span class="vb-ship vb-raven">' + RAVEN_SVG + '</span>', iconSize: [34, 21], iconAnchor: [17, 12] });
    var journey = null; /* {j, seg, segStart, segDur, raf, shipMk, dwellUntil, paused, pausedAt} */

    function steerShipEl(mk, a, b) {
      var e = mk.getElement(); if (!e) return;
      var sp = e.querySelector('.vb-ship'); if (!sp) return;
      var pa = map.latLngToLayerPoint(a), pb = map.latLngToLayerPoint(b);
      var ang = Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180 / Math.PI, flip = '';
      if (ang > 90 || ang < -90) { flip = ' scaleX(-1)'; ang = ang > 90 ? ang - 180 : ang + 180; ang = -ang; }
      ang = Math.max(-22, Math.min(22, ang));
      sp.style.transform = 'rotate(' + ang.toFixed(1) + 'deg)' + flip;
    }

    /* camera lock while sailing: keep the ship pinned at the visual centre of the
       area NOT covered by the narration card. Instant (non-animated) pans every
       frame = the map slides under a steady ship instead of chasing it. A manual
       drag suspends the follow until the next stop. */
    function followShip(lat, lng) {
      if (journey && journey.followSuspended) return;
      var z = map.getZoom();
      var target = L.latLng(lat, lng);
      if (card && card.classList.contains('is-open')) {
        var ch = Math.min(card.getBoundingClientRect().height, map.getSize().y * 0.75);
        var p = map.project(target, z); p.y += ch / 2;
        target = map.unproject(p, z);
      }
      map.panTo(target, { animate: false });
    }
    map.on('dragstart', function () { if (journey) journey.followSuspended = true; });

    function stopNumber(j, i) { /* 1-based index among NON-shaping stops */
      var n = 0;
      for (var k = 0; k <= i; k++) if (!j.waypoints[k].shaping) n++;
      return n;
    }
    function totalStops(j) {
      return j.waypoints.filter(function (w) { return !w.shaping; }).length;
    }
    function nextStopIndex(j, i) { /* next non-shaping waypoint after i, or -1 */
      for (var k = i + 1; k < j.waypoints.length; k++) if (!j.waypoints[k].shaping) return k;
      return -1;
    }
    function prevStopIndex(j, i) { /* previous non-shaping waypoint before i, or -1 */
      for (var k = i - 1; k >= 0; k--) if (!j.waypoints[k].shaping) return k;
      return -1;
    }
    function legMs(j, i) { /* sailing time of the leg i -> i + 1 */
      var a = j.waypoints[i], b = j.waypoints[i + 1];
      return Math.max(3500, Math.min(9000, L.latLng(a.lat, a.lon).distanceTo(L.latLng(b.lat, b.lon)) / 1000 * 8));
    }
    /* how long the ship waits at a stop: enough to read its text (300 ms a word). The card also
       stays up while the ship sails on, so that time counts as reading time */
    function dwellMs(j, i) {
      var wp = j.waypoints[i], words = (wp.label + ' ' + wp.narration).split(/\s+/).length, sail = 0;
      for (var k = i, n = nextStopIndex(j, i); k < n; k++) sail += legMs(j, k);
      return Math.max(3200, words * 300 - sail);
    }

    function journeyCard(j, i) {
      var wp = j.waypoints[i], last = nextStopIndex(j, i) === -1, prev = prevStopIndex(j, i), foot = [];
      if (prev !== -1) foot.push({ label: '◂ Back', cls: 'vb-foot-btn--back', fn: function () { jumpToWaypoint(prev); } });
      if (!last && !reduceMotion) foot.push({ label: journey.paused ? 'Resume' : 'Pause', cls: 'vb-foot-btn--pause',
        fn: function () { if (journey) journey.paused ? resumeJourney() : pauseJourney(); } });
      if (last) { /* the end leads on: once more, or the next journey in the list */
        var all = DATA.journeys, nj = all[(all.indexOf(j) + 1) % all.length];
        var go = function (id) { return function () { stopJourney(); startJourney(id); }; };
        foot.push({ label: 'Replay', cls: 'vb-foot-btn--replay', fn: go(j.id) });
        foot.push({ label: 'Next journey: ' + nj.name.split(':')[0] + ' →', cls: 'vb-foot-btn--more', fn: go(nj.id) });
      }
      var glyph = j.mode === 'land' ? '⚑' : '⛵';
      setCard({
        cat: glyph + ' Journey · stop ' + stopNumber(j, i) + ' of ' + totalStops(j), catClass: 'cat--journey',
        title: j.name, date: j.date, hook: wp.label, sum: wp.narration, foot: foot, link: '#journey-' + j.id,
        next: { label: last ? 'End journey ✕' : 'Next ▸',
          fn: function () { last ? (stopJourney(), closeCard(), resetView()) : jumpToWaypoint(nextStopIndex(j, i)); } }
      });
    }

    function jumpToWaypoint(i) {
      if (!journey) return;
      journey.seg = i;
      journey.segStart = performance.now();
      journey.segDur = 0;
      arriveAt(i);
      /* the loop has ended at the last stop: Back must start it again */
      if (!journey.raf && !journey.paused) journey.raf = requestAnimationFrame(tickJourney);
    }

    function syncPauseButton() {
      var b = card && card.querySelector('.vb-foot-btn--pause');
      if (b) b.textContent = journey && journey.paused ? 'Resume' : 'Pause';
    }
    function pauseJourney() {
      if (!journey || journey.paused) return;
      if (journey.raf) cancelAnimationFrame(journey.raf);
      journey.raf = null;
      journey.paused = true; journey.pausedAt = performance.now();
      syncPauseButton();
    }
    function resumeJourney() { /* push both clocks forward by the length of the pause */
      if (!journey || !journey.paused) return;
      var gap = performance.now() - journey.pausedAt;
      journey.dwellUntil += gap; journey.segStart += gap;
      journey.paused = false;
      journey.raf = requestAnimationFrame(tickJourney);
      syncPauseButton();
    }

    function arriveAt(i) {
      var j = journey.j, wp = j.waypoints[i];
      journey.followSuspended = false; /* re-acquire the camera at every stop */
      if (journey.shipMk) journey.shipMk.setLatLng([wp.lat, wp.lon]);
      if (wp.shaping) { journey.dwellUntil = 0; return; } /* silent pass-through point */
      journeyCard(j, i);
      journey.dwellUntil = performance.now() + dwellMs(j, i);
      if (journey.paused) journey.pausedAt = performance.now(); /* Back or Next while paused: still paused, at the new stop */
      focusOn(wp.lat, wp.lon, 4.5);
      /* mark real locations along the journey as explored */
      var at = placeAt(wp);
      if (at) addExplored(at.id);
    }

    function tickJourney(now) {
      if (!journey) return;
      if (reduceMotion) { journey.raf = null; return; } /* less motion: the traveller moves with Next and Back only */
      var j = journey.j;
      if (now < journey.dwellUntil) { journey.raf = requestAnimationFrame(tickJourney); return; }
      var i = journey.seg;
      if (i >= j.waypoints.length - 1) { /* voyage complete: linger, then done */
        journey.raf = null; return;
      }
      var a = L.latLng(j.waypoints[i].lat, j.waypoints[i].lon);
      var b = L.latLng(j.waypoints[i + 1].lat, j.waypoints[i + 1].lon);
      if (!journey.segDur) {
        journey.segDur = legMs(j, i);
        journey.segStart = now;
      }
      var t = (now - journey.segStart) / journey.segDur;
      if (t >= 1) {
        journey.seg = i + 1; journey.segDur = 0;
        arriveAt(i + 1);
      } else {
        var lat = a.lat + (b.lat - a.lat) * t, lng = a.lng + (b.lng - a.lng) * t;
        journey.shipMk.setLatLng([lat, lng]);
        steerShipEl(journey.shipMk, a, b);
        followShip(lat, lng);
      }
      journey.raf = requestAnimationFrame(tickJourney);
    }

    function startJourney(jid) {
      var j = (DATA.journeys || []).find(function (x) { return x.id === jid; });
      if (!j || !j.waypoints || j.waypoints.length < 2) return;
      if (journey && journey.j.id === jid) { stopJourney(); closeCard(); return; } /* toggle off */
      setMode('journey');
      if (eraYear !== Infinity) resetEra(); /* the whole route, not the part the slider left */
      kbPin = null; /* the journey takes over the card: Esc no longer returns to the pin opened before it */
      if (!map.hasLayer(routesLayer)) { routesLayer.addTo(map); syncFilterButtons(); }
      var wp0 = j.waypoints[0];
      var mk = L.marker([wp0.lat, wp0.lon], { icon: j.mode === 'land' ? ravenIcon : shipIcon, interactive: false, keyboard: false, zIndexOffset: 400 }).addTo(map);
      journey = { j: j, seg: 0, segDur: 0, segStart: 0, dwellUntil: 0, shipMk: mk, raf: null };
      setActivePin(null); /* the card is the journey's now */
      highlightRoute(jid);
      if (j.waypoints[1]) steerShipEl(mk, L.latLng(wp0.lat, wp0.lon), L.latLng(j.waypoints[1].lat, j.waypoints[1].lon));
      arriveAt(0);
      journey.raf = requestAnimationFrame(tickJourney);
      syncJourneyButtons();
      setHash('#journey-' + jid);
    }
    function stopJourney() {
      if (!journey) return;
      if (journey.raf) cancelAnimationFrame(journey.raf);
      if (journey.shipMk) map.removeLayer(journey.shipMk);
      journey = null;
      highlightRoute(null);
      syncJourneyButtons();
    }
    function syncJourneyButtons() {
      document.querySelectorAll('[data-vb-journey]').forEach(function (b) {
        b.setAttribute('aria-pressed', journey && journey.j.id === b.getAttribute('data-vb-journey') ? 'true' : 'false');
      });
    }

    function scrollToStage() {
      var stage = document.querySelector('.vb-map-stage');
      if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }

    /* journey picker buttons */
    var jcount = document.querySelector('[data-vb="journey-count"]');
    if (jcount) jcount.textContent = DATA.journeys.length;
    var jbar = document.querySelector('[data-vb="journeys"]');
    if (jbar && !jbar.children.length) {
      (DATA.journeys || []).forEach(function (j) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-vb-journey', j.id);
        b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', j.name);
        b.title = j.name;
        b.style.setProperty('--jc', journeyColor(j.id));
        if (j.id === 'birka-to-baghdad-silver-route') b.style.setProperty('--jt', '#8A6508');
        var jdot = document.createElement('span');
        jdot.className = 'jdot';
        b.appendChild(jdot);
        var jfull = document.createElement('span');
        jfull.className = 'jfull';
        jfull.textContent = j.name;
        var jshort = document.createElement('span');
        jshort.className = 'jshort';
        jshort.textContent = JOURNEY_SHORT[j.id] || j.name;
        b.appendChild(jfull);
        b.appendChild(jshort);
        b.addEventListener('mouseenter', function () { if (map.hasLayer(routesLayer) && !journey) highlightRoute(j.id); });
        b.addEventListener('mouseleave', function () { if (!journey) highlightRoute(null); });
        b.addEventListener('click', function () {
          scrollToStage();
          startJourney(j.id);
        });
        jbar.appendChild(b);
      });
    }

    /* ---- filters ---- */
    document.querySelectorAll('[data-vb-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cat = btn.getAttribute('data-vb-cat');
        if (cat === 'all') {
          Object.keys(groups).forEach(function (c) { groups[c].addTo(map); });
          routesLayer.addTo(map);
        } else if (cat === 'routes') {
          if (map.hasLayer(routesLayer)) { map.removeLayer(routesLayer); if (journey) dismissCard(); }
          else routesLayer.addTo(map);
        } else if (groups[cat]) {
          map.hasLayer(groups[cat]) ? map.removeLayer(groups[cat]) : groups[cat].addTo(map);
        }
        syncFilterButtons();
        updateRegionLabels();
        updateAlso(map.getZoom());
      });
    });
    syncFilterButtons();

    /* ---- find a place by its modern or Old Norse name ---- */
    var findBox = document.querySelector('[data-vb="find"]');
    if (findBox) {
      var findIds = {}, findList = document.getElementById('vb-map-places');
      /* "L’Anse", "Miklagardr" and "jorvik york" find the same place as the exact spelling */
      var fold = function (s) {
        return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ð/g, 'd').replace(/þ/g, 'th')
          .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/[^a-z0-9]/g, '');
      };
      var offer = function (text, id) {
        findIds[fold(text)] = id;
        var o = document.createElement('option');
        o.value = text;
        if (findList) findList.appendChild(o);
      };
      DATA.locations.forEach(function (loc) {
        offer(loc.name, loc.id);
        /* the data also holds notes, "X / Y" and "(…)": keep the names alone */
        (loc.norse || '').replace(/\(.*?\)/g, '').replace(/^Possibly | of the sagas/g, '').split('/').forEach(function (n) {
          n = n.trim();
          if (!n || fold(loc.name).indexOf(fold(n)) === 0) { if (n) findIds[fold(n)] = loc.id; return; }
          findIds[fold(n)] = loc.id;
          offer(n + ' (' + loc.name + ')', loc.id);
        });
      });
      /* other names people type for the same places */
      var also = { york: 'jorvik-york', istanbul: 'constantinople-miklagard', byzantium: 'constantinople-miklagard', kiev: 'kyiv-kaenugard', haithabu: 'hedeby',
        uppsala: 'gamla-uppsala', sevilla: 'seville-844', lisboa: 'lisbon-844', bagdad: 'baghdad-round-city', bolgar: 'bulghar-volga', faroes: 'torshavn-faroe-islands', oseberg: 'vestfold-ship-burials' };
      Object.keys(also).forEach(function (n) { if (!findIds[n] && byId[also[n]]) findIds[n] = also[n]; });
      /* "no such place" line under the field: it lies over the rows below, so the map stays where it is */
      var findNote = document.createElement('p');
      findNote.className = 'vb-map-nofind';
      findNote.setAttribute('role', 'status');
      findBox.parentNode.appendChild(findNote);
      var findNone = function () {
        var t = findBox.value.trim();
        if (t.length > 30) t = t.slice(0, 29) + '…';
        findNote.textContent = 'No marker for “' + t + '” on this map. Try York, Dublin or Birka.';
        findPlace();
      };
      var findPlace = function () {
        var box = findBox.offsetParent;
        findNote.style.top = (findBox.offsetTop + findBox.offsetHeight + 4) + 'px';
        if (box) findNote.style.right = (box.clientWidth - findBox.offsetLeft - findBox.offsetWidth) + 'px';
      };
      /* ids of the places whose name contains what is typed */
      var findHits = function () {
        var q = fold(findBox.value), hits = {}, words = findBox.value.trim().split(/[\s,]+/);
        if (q) Object.keys(findIds).forEach(function (n) { if (n.indexOf(q) !== -1) hits[findIds[n]] = 1; });
        hits = Object.keys(hits);
        /* "Dublin, Ireland": drop words from the end until a full name is left */
        while (!hits.length && words.length > 1) {
          words.pop();
          q = fold(words.join(''));
          if (findIds[q]) hits = [findIds[q]];
        }
        return hits;
      };
      window.addEventListener('resize', function () { if (findNote.textContent) findPlace(); });
      var findStop = function () { clearTimeout(findWait); findNote.textContent = ''; };
      var findOpen = function (id) {
        findStop();
        findBox.value = '';
        findBox.blur(); /* the phone keyboard would cover the map */
        scrollToStage();
        openLocation(id, true);
        if (!card) return;
        kbPin = id; /* as with a pin opened from the keyboard: Tab goes on in the card, Esc returns to the pin */
        card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true });
      };
      var findWait = 0;
      findBox.addEventListener('input', function (ev) {
        findStop();
        var q = fold(findBox.value), id = findIds[q];
        if (!id) {
          if (findBox.value.trim().length > 2 && !findHits().length) findWait = setTimeout(findNone, 1200);
          return;
        }
        /* "Jorvik" may still become "Jorvik (York)": wait for a pause in the typing */
        var longer = Object.keys(findIds).some(function (n) { return n !== q && n.indexOf(q) === 0; });
        /* picked from the list (no key was typed): open at once */
        var picked = !ev.inputType || ev.inputType === 'insertReplacementText';
        findWait = setTimeout(function () { findOpen(id); }, picked ? 0 : longer ? 900 : 650);
      });
      document.addEventListener('pointerdown', function (ev) { if (ev.target !== findBox) findStop(); });
      findBox.addEventListener('blur', function (ev) { if (ev.relatedTarget) findStop(); }); /* closing the phone keyboard keeps the line */
      findBox.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.stopPropagation(); findStop(); } /* empties the field, leaves the open card alone */
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        var hits = findHits();
        if (hits.length === 1) findOpen(hits[0]);
        else if (!hits.length && findBox.value.trim()) { findStop(); findNone(); }
      });
    }

    /* ---- era slider: the Viking world through time ---- */
    var eraYear = Infinity;
    var eraInput = document.querySelector('[data-vb="era"]');
    var eraLabel = document.querySelector('[data-vb="eralabel"]');
    var ERA_MAX = eraInput ? +eraInput.max : 1080;
    function applyEra() {
      var full = eraYear === Infinity;
      var shown = 0;
      DATA.locations.forEach(function (loc) {
        var m = markers[loc.id], g = groups[loc.cat];
        if (!m || !g) return;
        if (full || (loc.year || 793) <= eraYear) { if (!g.hasLayer(m)) g.addLayer(m); shown++; }
        else if (g.hasLayer(m)) g.removeLayer(m);
      });
      (DATA.journeys || []).forEach(function (j) {
        var n = full ? j.waypoints.length : routeLength(j, eraYear);
        drawRoute(j, n);
        if (n < j.waypoints.length && journey && journey.j.id === j.id) dismissCard();
      });
      highlightRoute(journey ? journey.j.id : null); /* lines drawn again get their faded chevrons back */
      updateRegionLabels();
      updateAlso(map.getZoom());
      if (eraLabel) {
        eraLabel.innerHTML = full
          ? '⏳ Full Viking Age: 793–1066 AD'
          : '⏳ The Viking world in <strong>' + eraYear + ' AD</strong>: ' + shown + ' of ' + DATA.locations.length + ' places attested';
      }
    }
    function resetEra() {
      eraYear = Infinity;
      if (eraInput) eraInput.value = ERA_MAX;
      applyEra();
    }
    if (eraInput && !eraInput.dataset.vbWired) {
      eraInput.dataset.vbWired = '1';
      eraInput.addEventListener('input', function () {
        stopEraPlay();
        var v = +eraInput.value;
        eraYear = v >= ERA_MAX ? Infinity : v;
        applyEra();
      });
    }

    /* ▶ era autoplay: watch the Viking world spread 793 -> 1066
       (interval, not rAF — must keep stepping even in throttled/background tabs) */
    var eraPlay = { timer: null, start: 0 };
    var eraPlayBtn = document.querySelector('[data-vb="eraplay"]');
    var ERA_MIN = eraInput ? +eraInput.min : 790;
    var ERA_PLAY_MS = reduceMotion ? 8000 : 22000;
    function stopEraPlay() {
      if (eraPlay.timer) clearInterval(eraPlay.timer);
      eraPlay.timer = null;
      if (eraPlayBtn) { eraPlayBtn.innerHTML = '&#9654;'; eraPlayBtn.setAttribute('aria-pressed', 'false'); }
    }
    function tickEraPlay() {
      var t = Math.min(1, (performance.now() - eraPlay.start) / ERA_PLAY_MS);
      var y = Math.round((ERA_MIN + (ERA_MAX - ERA_MIN) * t) / 5) * 5;
      if (eraInput && +eraInput.value !== y) {
        eraInput.value = y;
        eraYear = y >= ERA_MAX ? Infinity : y;
        applyEra();
      }
      if (t >= 1) stopEraPlay();
    }
    if (eraPlayBtn && !eraPlayBtn.dataset.vbWired) {
      eraPlayBtn.dataset.vbWired = '1';
      eraPlayBtn.addEventListener('click', function () {
        if (eraPlay.timer) { stopEraPlay(); return; }
        setMode('era');
        eraPlayBtn.innerHTML = '&#9646;&#9646;';
        eraPlayBtn.setAttribute('aria-pressed', 'true');
        /* goes on from the year on the slider; from the start only when that is the end */
        var y = eraInput && +eraInput.value < ERA_MAX ? +eraInput.value : ERA_MIN;
        eraPlay.start = performance.now() - ERA_PLAY_MS * (y - ERA_MIN) / (ERA_MAX - ERA_MIN);
        if (eraInput) { eraInput.value = y; eraYear = y; applyEra(); }
        eraPlay.timer = setInterval(tickEraPlay, 120);
      });
    }

    /* ⛶ fullscreen (main page): native element fullscreen with a fixed-position fallback (iOS) */
    var fsBtn = document.querySelector('[data-vb="fs"]');
    var stageEl = document.querySelector('.vb-map-stage');
    function fsRefresh() {
      setTimeout(function () { map.invalidateSize(); }, 80);
      var on = document.fullscreenElement === stageEl || (stageEl && stageEl.classList.contains('is-fakefs'));
      if (fsBtn) fsBtn.textContent = on ? '✕' : '⛶';
    }
    if (fsBtn && stageEl && !fsBtn.dataset.vbWired) {
      fsBtn.dataset.vbWired = '1';
      fsBtn.addEventListener('click', function () {
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        if (stageEl.classList.contains('is-fakefs')) {
          stageEl.classList.remove('is-fakefs');
          document.documentElement.classList.remove('vb-noscroll');
          fsRefresh(); return;
        }
        if (stageEl.requestFullscreen) {
          stageEl.requestFullscreen().catch(function () {
            stageEl.classList.add('is-fakefs');
            document.documentElement.classList.add('vb-noscroll');
            fsRefresh();
          });
        } else {
          stageEl.classList.add('is-fakefs');
          document.documentElement.classList.add('vb-noscroll');
          fsRefresh();
        }
      });
      document.addEventListener('fullscreenchange', fsRefresh);
    }

    /* ---- voyage measure tool: distance + sailing-time estimate ----
       Speeds anchored to recorded passages: Ohthere's voyage (c. 890, Old English
       Orosius) and Landnámabók sailing directions (Norway->Iceland: 7 days).
       Fair wind ~290 km/day (6.5 kn), mixed/coasting ~120 km/day. */
    var measure = { on: false, a: null, line: null };
    var measureBtn = document.querySelector('[data-vb="measure"]');
    var measureOut = document.querySelector('[data-vb="measure-out"]');
    /* the measuring text lives in the map's card (older markup: in a row above the map) */
    var measureInCard = !!(card && measureOut && card.contains(measureOut));
    function measureReset(keepMode) {
      measure.a = null;
      if (measure.line) { map.removeLayer(measure.line); measure.line = null; }
      if (measureInCard) setActivePin(null);
      if (!keepMode) {
        measure.on = false;
        if (measureBtn) measureBtn.setAttribute('aria-pressed', 'false');
        if (measureOut) { measureOut.hidden = true; measureOut.innerHTML = ''; }
        if (measureInCard) card.classList.remove('is-measure');
      }
    }
    /* a story, a journey stop or closing the card ends the measuring shown in it */
    function endCardMeasure() { if (measureInCard && measure.on) measureReset(false); }
    function measureHint(html) {
      if (!measureOut) return;
      measureOut.hidden = false;
      measureOut.innerHTML = html;
      if (!measureInCard) return;
      card.classList.remove('is-collapsed');
      card.classList.add('is-measure', 'is-open');
      syncStart();
      measureOut.scrollTop = 0;
      southPad();
    }
    /* both ends of the voyage and the line between them belong above the card, not under it */
    function showVoyage(A, B) {
      if (!measureInCard) return;
      var size = map.getSize(), ch = card.getBoundingClientRect().height;
      var clear = [A, B].every(function (q) {
        var p = map.latLngToContainerPoint(q);
        return p.x > 18 && p.x < size.x - 18 && p.y > 44 && p.y < size.y - ch - 4;
      });
      if (clear) return;
      var b = L.latLngBounds(A, B), z = Math.min(map.getZoom(), map.getBoundsZoom(b, false, L.point(80, ch + 64)));
      glide(z, function () {
        map.fitBounds(b, { paddingTopLeft: [40, 52], paddingBottomRight: [40, ch + 12], maxZoom: map.getZoom(), animate: !reduceMotion });
      });
    }
    function pointOnLand(lat, lon) {
      function inRing(ring) {
        var ok = false;
        for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          var yi = ring[i][0], xi = ring[i][1], yj = ring[j][0], xj = ring[j][1];
          if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) ok = !ok;
        }
        return ok;
      }
      for (var p = 0; p < window.VB_MAP_LAND.length; p++) {
        var rings = window.VB_MAP_LAND[p];
        if (inRing(rings[0])) {
          var hole = false;
          for (var h = 1; h < rings.length; h++) if (inRing(rings[h])) { hole = true; break; }
          if (!hole) return true;
        }
      }
      return false;
    }
    function landFraction(A, B) {
      var n = 32, onLand = 0;
      for (var i = 1; i < n; i++) {
        var t = i / n;
        if (pointOnLand(A.lat + (B.lat - A.lat) * t, A.lng + (B.lng - A.lng) * t)) onLand++;
      }
      return onLand / (n - 1);
    }
    function measurePick(loc) {
      if (!measure.a) {
        measureReset(true);
        measure.a = loc;
        if (measureInCard) setActivePin(loc.id);
        measureHint('⚓ From <strong>' + loc.name + '</strong>. Now pick the destination.');
        return;
      }
      if (measure.a.id === loc.id) return;
      var A = L.latLng(measure.a.lat, measure.a.lon), B = L.latLng(loc.lat, loc.lon);
      var km = map.distance(A, B) / 1000;
      var nm = km / 1.852;
      function days(d) { return d < 1 ? '&lt;1' : Math.round(d); }
      var frac = landFraction(A, B);
      /* River roads only apply in the east (Ladoga, Novgorod, Kyiv, Miklagard, Bulghar, Baghdad).
         In the west a line that cuts across land is still a sea voyage around the coasts:
         Birka -> Dublin used to be labelled a Dnieper-style river crossing (450 of 666 western pairs).
         Miklagard from the west or south is a Mediterranean voyage; only from the Baltic is it the river road.
         Between Miklagard, the Caspian, al-Shash and Baghdad there is no sailing or convoy figure to give. */
      var eastern = A.lng >= 27 || B.lng >= 27;
      var ids = [measure.a.id, loc.id], MIK = 'constantinople-miklagard';
      var baltic = function (p) { return p.lng >= 8 && p.lat >= 53; };
      var other = ids[0] === MIK ? B : A;
      var viaMed = ids.indexOf(MIK) !== -1 && other.lng < 27 && !baltic(other);
      var south = function (id) { return id === MIK || (byId[id].lon >= 40 && byId[id].lat < 45); };
      var noEst = south(ids[0]) && south(ids[1]);
      var byRiver = frac >= 0.2 && eastern && !viaMed && !noEst;
      var aroundCoast = frac >= 0.2 && (!eastern || viaMed);
      measure.line = L.polyline([A, B], { color: '#3B3630', weight: 2, opacity: .85, dashArray: byRiver ? '1 6' : '2 7', interactive: false }).addTo(map);
      var head = '⚓ <strong>' + measure.a.name + ' → ' + loc.name + '</strong>: ' +
        '≈ ' + Math.round(km).toLocaleString('en') + ' km (' + Math.round(nm).toLocaleString('en') + ' NM) as the raven flies.';
      var body;
      if (noEst) {
        body = '<br>No sailing time here: this way went overland or across the Caspian Sea.';
      } else if (byRiver) {
        body = '<br>This crossing runs largely overland. Norse travellers took the <strong>river roads and portages</strong> here, so the real route was longer than the straight line.' +
          '<br>Reckon <strong>~' + days(km / 100) + '–' + days(km / 40) + ' days</strong> by river convoy and portage. ' +
          '<span class="src">The full Dnieper run to Constantinople took several weeks with portages around the rapids (Constantine VII, De Administrando Imperio, c. 950).</span>';
      } else {
        var fair = km / 290, slow = km / 120, slowDays = Math.round(slow);
        var time;
        if (slow < 1) time = '<strong>less than a day</strong> (fair wind vs. mixed weather &amp; coasting).';
        else if (fair < 1) time = '<strong>less than a day</strong> in fair wind, <strong>~' + slowDays + (slowDays === 1 ? ' day' : ' days') + '</strong> in mixed weather &amp; coasting.';
        else time = '<strong>' + (aroundCoast ? 'at least ' : '') + '~' + days(fair) + (Math.round(fair) === slowDays ? '' : '–' + days(slow)) + ' days</strong>' +
          ' (fair wind vs. mixed weather &amp; coasting).';
        body = '<br>Under sail: ' + time +
          (aroundCoast ? ' The straight line cuts across land, so the real voyage followed the coasts (and rivers, for inland places) and took longer.' : '') +
          ' <span class="src">Speeds from recorded passages: Ohthere c. 890; Landnámabók (Norway→Iceland: 7 days).</span>';
      }
      measureHint(head + body + '<br><button type="button" data-vb="measure-again">Measure another</button>');
      showVoyage(A, B);
      var again = measureOut.querySelector('[data-vb="measure-again"]');
      if (again) again.addEventListener('click', function () { measureReset(true); measureHint('⚓ Pick a starting place on the map.'); });
      measure.a = null;
    }
    if (measureBtn && !measureBtn.dataset.vbWired) {
      measureBtn.dataset.vbWired = '1';
      measureBtn.addEventListener('click', function () {
        if (measure.on) { if (measureInCard) closeCard(); else measureReset(false); return; }
        kbPin = null; /* focus stays on this button, not on the pin of the card it closes */
        setMode('measure');
        measure.on = true;
        measureBtn.setAttribute('aria-pressed', 'true');
        measureHint('⚓ Pick a starting place on the map.');
      });
    }

    /* ---- deep link + crawlable list hooks ---- */
    document.querySelectorAll('[data-vb-goto]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        var id = a.getAttribute('data-vb-goto');
        var stage = document.querySelector('.vb-map-stage');
        if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        openLocation(id, true);
      });
    });
    /* "Sail this journey" under the list. With an old page in the cache the link still works through its #journey-… address */
    document.querySelectorAll('[data-vb-sail]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        var id = a.getAttribute('data-vb-sail'), stage = document.querySelector('.vb-map-stage');
        if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        if (journey && journey.j.id === id && (journey.paused || nextStopIndex(journey.j, journey.seg) === -1)) stopJourney();
        if (!journey || journey.j.id !== id) startJourney(id);
        if (ev.detail === 0 && card) { card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); } /* keyboard: Pause and Next are one Tab away */
      });
    });
    function openHash() {
      var to = hashTarget(); if (!to) return;
      if (to.place) openLocation(to.place, true, true);
      else if (!journey || journey.j.id !== to.journey) startJourney(to.journey); /* the same link again: sail on */
      var st = document.querySelector('.vb-map-stage');
      if (st && !document.body.classList.contains('vb-embed') && window.self === window.top) st.scrollIntoView({ block: 'start' });
    }
    if (hashTarget()) setTimeout(openHash, 350);
    window.addEventListener('hashchange', openHash);

    updateProgress();

    /* ---- "Use this map": copy the embed code or the source line ---- */
    function copyButton(btn, box) {
      if (!btn || !box) return;
      var says = btn.textContent, back = 0;
      function say(t, ms) { btn.textContent = t; clearTimeout(back); back = setTimeout(function () { btn.textContent = says; }, ms); }
      btn.addEventListener('click', function () {
        box.focus();
        selectAll(box);
        copyText(box.value, box).then(function () { say('COPIED ✓', 1600); }, function () { say('Press Ctrl+C', 4000); });
      });
    }
    copyButton(document.querySelector('[data-vb="map-embed-copy"]'), embedTxt);
    copyButton(document.querySelector('[data-vb="map-link-copy"]'), document.querySelector('[data-vb="map-link-text"]'));
    if (startBox) { startBox.addEventListener('change', syncStart); syncStart(); }

    /* ---- embed: the credit link leads to the place that is open. Only for the click itself; the line people copied stays as it is ---- */
    var credit = document.body.classList.contains('vb-embed') && document.querySelector('.vb-map-attrib a');
    if (credit) ['click', 'auxclick'].forEach(function (ev) {
      credit.addEventListener(ev, function () {
        var loc = openPlace(), plain = credit.getAttribute('href'); if (!loc) return;
        credit.href = plain.split('#')[0] + '#' + loc.id;
        setTimeout(function () { credit.setAttribute('href', plain); }, 0);
      });
    });

    window.VBMap = { map: map, open: openLocation, sail: startJourney, stop: stopJourney };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  document.addEventListener('shopify:section:load', function () { setTimeout(boot, 0); });
})();
