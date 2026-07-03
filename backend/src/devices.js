// Fixed domain model from the problem brief (v1.1). Canonical on the backend.
// 3 rooms, each with 2 fans + 3 lights = 5 devices, 15 devices total.
// (The brief's "6 per room / 18 total" is an arithmetic slip; the office-setup
//  line in v1.1, the !status example, and the floor plan's 6 fans + 9 lights
//  all confirm 2 fans + 3 lights per room.)

export const ROOMS = ['Drawing Room', 'Work Room 1', 'Work Room 2'];

export const DEVICE_SPECS = {
  fan: { count: 2, watts: 60, label: 'Fan' },
  light: { count: 3, watts: 15, label: 'Light' },
};

// Office hours 9 AM - 5 PM (used by the alert engine).
export const OFFICE_HOURS = { start: 9, end: 17 };

// A room with all devices ON longer than this triggers a "left on" alert.
export const CONTINUOUS_ON_ALERT_HOURS = 2;

export const TOTAL_DEVICES = ROOMS.length * (DEVICE_SPECS.fan.count + DEVICE_SPECS.light.count);

const HOUR = 3600 * 1000;

export function slug(name) {
  return name.toLowerCase().replace(/\s+/g, '-');
}

// Resolve a loose room reference (e.g. "work1", "drawing", "Work Room 2") to a
// canonical room name, or null if it doesn't match. Used by the Discord bot's
// !room command so the boss can type shorthand.
export function resolveRoom(input) {
  if (!input) return null;
  const q = input.toLowerCase().replace(/[\s_-]+/g, '');
  for (const room of ROOMS) {
    const canonical = room.toLowerCase().replace(/[\s_-]+/g, '');
    if (canonical === q) return room;
  }
  // Shorthands
  if (q === 'drawing' || q === 'drawingroom') return 'Drawing Room';
  if (q === 'work1' || q === 'workroom1' || q === 'wr1' || q === '1') return 'Work Room 1';
  if (q === 'work2' || q === 'workroom2' || q === 'wr2' || q === '2') return 'Work Room 2';
  return null;
}

// Build the initial 15 devices. Some are backdated so the dashboard/bot have
// live alerts and non-zero history to show immediately in a demo.
export function createInitialDevices() {
  const now = Date.now();
  const devices = [];

  ROOMS.forEach((room, roomIndex) => {
    Object.entries(DEVICE_SPECS).forEach(([type, spec]) => {
      for (let i = 1; i <= spec.count; i++) {
        // Work Room 2 starts fully ON, backdated 3h -> triggers the
        // "all devices on > 2h" alert right away for the demo.
        const forceOn = roomIndex === 2;
        const status = forceOn || Math.random() > 0.5 ? 'on' : 'off';
        const onSince = status === 'on' ? now - (forceOn ? 3 * HOUR : Math.random() * HOUR) : null;

        devices.push({
          id: `${slug(room)}-${type}-${i}`,
          room,
          roomIndex,
          type,
          name: `${spec.label} ${i}`,
          watts: spec.watts,
          status,
          onSince,
          lastChanged: status === 'on' ? onSince : now - Math.random() * HOUR,
        });
      }
    });
  });

  return devices;
}
