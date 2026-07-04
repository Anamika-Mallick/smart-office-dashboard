/**
 * Office top-view — the dashboard's signature element.
 *
 * Generates an architectural floor plan of the office as an SVG string:
 * three rooms off a corridor, furniture, and one marker per device —
 * fans spin (CSS animation) and lights glow when ON. Every device is
 * clickable (data-dev attribute → app.js POSTs a toggle).
 *
 * The SVG is generated ONCE at boot; afterwards app.js flips classes /
 * text in place so fan-blade rotation never stutters on state pushes.
 *
 * Exported UMD-style so `scripts/render-layout-preview.js` can render
 * the same drawing headlessly in Node for the repo's preview file.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.OfficeLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── geometry (viewBox 1000 × 640) ───────────────────────────────────
  const GEO = {
    view: { w: 1000, h: 640 },
    shell: { x: 25, y: 25, w: 950, h: 570 },
    corridorY: 482,
    rooms: {
      dr: { x1: 40, y1: 40, x2: 340, y2: 470 },
      wr1: { x1: 355, y1: 40, x2: 655, y2: 470 },
      wr2: { x1: 670, y1: 40, x2: 970, y2: 470 },
    },
  };

  const lightSpots = (r) => [
    [r.x1 + 60, r.y1 + 95],
    [r.x2 - 60, r.y1 + 95],
    [r.x1 + 60, r.y2 - 70],
    [r.x2 - 60, r.y2 - 70],
  ];
  const fanSpots = (r) => {
    const cx = (r.x1 + r.x2) / 2;
    return [
      [cx, r.y1 + 165],
      [cx, r.y1 + 305],
    ];
  };

  // ── small shape builders ────────────────────────────────────────────

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  }

  function fanSVG(d, x, y) {
    const on = d.status === 'on' ? 'on' : 'off';
    return `
    <g id="dev-${d.id}" class="dev fan ${on}" data-dev="${d.id}" transform="translate(${x},${y})">
      <title>${esc(d.label)} \u2014 ${on.toUpperCase()}${on === 'on' ? ` (${d.powerWatts} W)` : ''}</title>
      <circle class="fan-ring" r="26"/>
      <g class="blades">
        <ellipse rx="6.5" ry="20" cy="-11" fill="currentColor"/>
        <ellipse rx="6.5" ry="20" cy="-11" fill="currentColor" transform="rotate(120)"/>
        <ellipse rx="6.5" ry="20" cy="-11" fill="currentColor" transform="rotate(240)"/>
      </g>
      <circle class="fan-hub" r="5.5"/>
      <circle class="hit" r="30"/>
    </g>`;
  }

  function lightSVG(d, x, y) {
    const on = d.status === 'on' ? 'on' : 'off';
    return `
    <g id="dev-${d.id}" class="dev light ${on}" data-dev="${d.id}" transform="translate(${x},${y})">
      <title>${esc(d.label)} \u2014 ${on.toUpperCase()}${on === 'on' ? ` (${d.powerWatts} W)` : ''}</title>
      <circle class="glow" r="30"/>
      <circle class="light-ring" r="9.5"/>
      <circle class="light-core" r="4.5"/>
      <circle class="hit" r="24"/>
    </g>`;
  }

  function desk(x, y) {
    return `<rect class="furn desk" x="${x}" y="${y}" width="88" height="44" rx="6"/>
      <circle class="furn chair" cx="${x < 500 ? x - 18 : x + 106}" cy="${y + 22}" r="10"/>`;
  }

  function sofa(x, y, w) {
    return `<rect class="furn sofa" x="${x}" y="${y}" width="${w}" height="38" rx="10"/>
      <rect class="furn sofa-back" x="${x}" y="${y - 9}" width="${w}" height="12" rx="6"/>`;
  }

  function plant(x, y) {
    return `<rect class="furn pot" x="${x - 7}" y="${y + 4}" width="14" height="10" rx="2"/>
      <circle class="furn leaf" cx="${x}" cy="${y - 4}" r="11"/>
      <circle class="furn leaf2" cx="${x - 7}" cy="${y}" r="7"/>
      <circle class="furn leaf2" cx="${x + 7}" cy="${y}" r="7"/>`;
  }

  function furniture(roomId, r) {
    const cx = (r.x1 + r.x2) / 2;
    if (roomId === 'dr') {
      return (
        sofa(r.x1 + 45, 255, 100) +
        sofa(r.x2 - 145, 255, 100) +
        `<rect class="furn table" x="${cx - 32}" y="258" width="64" height="26" rx="8"/>` +
        plant(r.x1 + 52, r.y2 - 38) +
        plant(r.x2 - 52, r.y1 + 66)
      );
    }
    return (
      desk(r.x1 + 40, 180) +
      desk(r.x2 - 128, 180) +
      desk(r.x1 + 40, 360) +
      desk(r.x2 - 128, 360) +
      plant(r.x2 - 46, r.y2 - 36)
    );
  }

  function roomSVG(room, devices) {
    const r = GEO.rooms[room.id];
    const cx = (r.x1 + r.x2) / 2;
    const doorW = 56;

    let s = `
  <g class="room" id="roomgrp-${room.id}">
    <rect id="room-${room.id}" class="room-shape" x="${r.x1}" y="${r.y1}"
      width="${r.x2 - r.x1}" height="${r.y2 - r.y1}" rx="10"/>
    <!-- door opening + swing arc into the corridor -->
    <rect class="door-gap" x="${cx - doorW / 2}" y="${r.y2 - 4}" width="${doorW}" height="9"/>
    <path class="door-arc" d="M ${cx + doorW / 2} ${r.y2 + 4} A ${doorW - 6} ${doorW - 6} 0 0 1 ${cx - doorW / 2 + 6} ${r.y2 + 4 + doorW - 6}"/>
    <text class="room-name" x="${r.x1 + 16}" y="${r.y1 + 30}">${esc(room.name)}</text>
    <text class="room-kind" x="${r.x1 + 16}" y="${r.y1 + 48}">${room.kind === 'waiting' ? 'WAITING AREA' : 'WORK AREA'} \u00b7 ${devices.length} DEVICES</text>
    <text class="room-watts" id="roomwatts-${room.id}" x="${r.x2 - 16}" y="${r.y1 + 32}" text-anchor="end">${Math.round(room.watts)} W</text>
    <text class="room-on" id="roomon-${room.id}" x="${r.x2 - 16}" y="${r.y1 + 49}" text-anchor="end">${room.devicesOn}/${devices.length} on</text>
    ${furniture(room.id, r)}`;

    const lights = devices.filter((d) => d.type === 'light');
    const fans = devices.filter((d) => d.type === 'fan');
    lightSpots(r).forEach(([x, y], i) => {
      if (lights[i]) s += lightSVG(lights[i], x, y);
    });
    fanSpots(r).forEach(([x, y], i) => {
      if (fans[i]) s += fanSVG(fans[i], x, y);
    });

    return s + '\n  </g>';
  }

  // ── standalone <style> (embedded only for the Node-rendered preview;
  //    the live dashboard styles these classes from styles.css) ────────
  const STANDALONE_CSS = `
    :root{color-scheme:dark}
    .canvas-bg{fill:#0e1116}
    .shell{fill:none;stroke:#39434f;stroke-width:6}
    .room-shape{fill:#161b23;stroke:#39434f;stroke-width:3.5}
    .door-gap{fill:#0e1116}
    .door-arc{fill:none;stroke:#39434f;stroke-width:1.4;stroke-dasharray:4 4;opacity:.7}
    .corridor-label,.entry-label{fill:#5b6675;font:600 15px ui-monospace,monospace;letter-spacing:.25em}
    .room-name{fill:#e8edf4;font:700 17px system-ui,sans-serif}
    .room-kind{fill:#5b6675;font:600 10px ui-monospace,monospace;letter-spacing:.14em}
    .room-watts{fill:#f5b83d;font:700 16px ui-monospace,monospace}
    .room-on{fill:#8b95a5;font:600 11px ui-monospace,monospace}
    .furn{fill:#1d242f;stroke:#2b3542;stroke-width:1.5}
    .leaf{fill:#274734;stroke:#2f5940}.leaf2{fill:#20392b;stroke:none}.pot{fill:#3a3128;stroke:none}
    .fan-ring{fill:none;stroke:#3c4654;stroke-width:2}
    .fan .blades{color:#4a5666}
    .fan.on .blades{color:#37d67a;animation:spin 1.05s linear infinite;transform-box:fill-box;transform-origin:center}
    .fan-hub{fill:#8b95a5}
    .fan.on .fan-hub{fill:#d7ffe9}
    .glow{fill:#f5b83d;opacity:0}
    .light.on .glow{opacity:.16}
    .light-ring{fill:none;stroke:#3c4654;stroke-width:2}
    .light.on .light-ring{stroke:#f5b83d}
    .light-core{fill:#39434f}
    .light.on .light-core{fill:#ffd97a}
    .hit{fill:transparent}
    .dev{cursor:pointer}
    @keyframes spin{to{transform:rotate(360deg)}}
  `;

  /**
   * @param {Array} rooms  snapshot.rooms from the API
   * @param {{standalone?:boolean}} opts  standalone ⇒ embed CSS (Node preview)
   * @returns {string} full <svg> markup
   */
  function layoutSVG(rooms, opts = {}) {
    const { w, h } = GEO.view;
    const sh = GEO.shell;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="office" role="img" aria-label="Office floor plan with live device states">`;
    if (opts.standalone) s += `\n<style>${STANDALONE_CSS}</style>\n<rect class="canvas-bg" width="${w}" height="${h}"/>`;
    s += `
  <rect class="shell" x="${sh.x}" y="${sh.y}" width="${sh.w}" height="${sh.h}" rx="14"/>
  <text class="corridor-label" x="${w / 2}" y="${GEO.corridorY + 62}" text-anchor="middle">C O R R I D O R</text>
  <!-- main entry: gap in the bottom wall -->
  <rect class="door-gap" x="${w / 2 - 55}" y="${sh.y + sh.h - 5}" width="110" height="12"/>
  <text class="entry-label" x="${w / 2}" y="${sh.y + sh.h + 26}" text-anchor="middle">\u25b4 ENTRY</text>`;

    for (const room of rooms) {
      s += roomSVG(room, room.devices || []);
    }
    return s + '\n</svg>';
  }

  return { layoutSVG, GEO };
});
