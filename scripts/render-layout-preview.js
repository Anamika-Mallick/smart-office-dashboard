'use strict';

/**
 * Render the dashboard's office layout headlessly → diagrams/office-layout-preview.svg
 *
 * Uses the REAL backend state store + simulator to build a snapshot, then
 * feeds `snapshot.rooms` into the same OfficeLayout generator the browser
 * uses — so this script is also a shape-compatibility check between the
 * backend API and the frontend renderer.
 *
 *   node scripts/render-layout-preview.js
 */

const fs = require('fs');
const path = require('path');

const { makeRng } = require('../backend/lib/rng');
const { createState } = require('../backend/lib/state');
const { seedInitialState, runScenario } = require('../backend/lib/simulator');
const OfficeLayout = require('../frontend/js/officeLayout');

const state = createState();
const rng = makeRng(7);
seedInitialState(state, rng, state.simNow());
// preview the most interesting frame: the "night" story from the brief
runScenario('night', state, rng);

const svg = OfficeLayout.layoutSVG(state.snapshot().rooms, { standalone: true });

const out = path.join(__dirname, '..', 'diagrams', 'office-layout-preview.svg');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log(`wrote ${path.relative(process.cwd(), out)} (${svg.length.toLocaleString()} bytes)`);
