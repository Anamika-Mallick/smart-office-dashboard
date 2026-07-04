'use strict';

/**
 * Seedable RNG (mulberry32) — tiny, fast, good-enough distribution.
 * A fixed SIM_SEED makes the toggle sequence reproducible, which keeps
 * the demo "deterministic enough" while still looking alive.
 */

function makeRng(seed) {
  let a = seed >>> 0;
  function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    /** float in [0,1) */
    next,
    /** integer in [0, n) */
    int(n) {
      return Math.floor(next() * n);
    },
    /** true with probability p */
    chance(p) {
      return next() < p;
    },
    /** pick a random element of an array */
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
  };
}

module.exports = { makeRng };
