// Fixed domain model from the problem brief. These constants must not drift.
// 3 rooms, each with 2 fans + 3 lights = 6 devices, 18 devices total.

export const ROOMS = ['Drawing Room', 'Work Room 1', 'Work Room 2'];

// Rated wattage when a device is ON (example values from the brief).
export const DEVICE_SPECS = {
  fan: { count: 2, watts: 60, label: 'Fan' },
  light: { count: 3, watts: 15, label: 'Light' },
};

// Office hours are 9 AM - 5 PM (used by the alert engine).
export const OFFICE_HOURS = { start: 9, end: 17 };

// A room with all devices ON longer than this triggers a "left on" alert.
export const CONTINUOUS_ON_ALERT_HOURS = 2;

export const TOTAL_DEVICES = ROOMS.length * (DEVICE_SPECS.fan.count + DEVICE_SPECS.light.count);

const HOUR = 3600 * 1000;

// Short id-safe slug for a room name, e.g. "Work Room 1" -> "work-room-1".
export function slug(name) {
  return name.toLowerCase().replace(/\s+/g, '-');
}

// Build the initial 18 devices. Some are backdated so the dashboard has live
// alerts and non-zero history to show immediately in a demo.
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
