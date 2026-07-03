import { ROOMS } from '../data/devices';

// Layout positions within a single room (relative to the room's top-left).
const LIGHT_POS = [
  { x: 55, y: 78 },
  { x: 135, y: 78 },
  { x: 215, y: 78 },
];
const FAN_POS = [
  { x: 90, y: 165 },
  { x: 180, y: 165 },
];

const ROOM_W = 270;
const ROOM_H = 300;
const ROOM_GAP = 20;
const ROOM_Y = 40;

function Light({ x, y, on }) {
  return (
    <g className={`fp-light ${on ? 'is-on' : ''}`} transform={`translate(${x} ${y})`}>
      {on && <circle r="26" className="fp-light__glow" />}
      <circle r="9" className="fp-light__bulb" />
    </g>
  );
}

function Fan({ x, y, on }) {
  return (
    <g className={`fp-fan ${on ? 'is-on' : ''}`} transform={`translate(${x} ${y})`}>
      <circle r="20" className="fp-fan__ring" />
      <g className={on ? 'fp-fan__blades spin-svg' : 'fp-fan__blades'}>
        {[0, 120, 240].map((deg) => (
          <ellipse key={deg} rx="6" ry="16" cy="-9" transform={`rotate(${deg})`} className="fp-fan__blade" />
        ))}
        <circle r="3.5" className="fp-fan__hub" />
      </g>
    </g>
  );
}

export default function FloorPlan({ devices }) {
  const totalWidth = ROOMS.length * ROOM_W + (ROOMS.length - 1) * ROOM_GAP + 40;

  return (
    <section className="panel floorplan">
      <h2 className="panel__title">Office Floor Plan</h2>
      <svg
        className="floorplan__svg"
        viewBox={`0 0 ${totalWidth} ${ROOM_Y + ROOM_H + 30}`}
        role="img"
        aria-label="Top view of the office with live device states"
      >
        {ROOMS.map((room, i) => {
          const rx = 20 + i * (ROOM_W + ROOM_GAP);
          const roomDevices = devices.filter((d) => d.room === room);
          const lights = roomDevices.filter((d) => d.type === 'light');
          const fans = roomDevices.filter((d) => d.type === 'fan');

          return (
            <g key={room} transform={`translate(${rx} ${ROOM_Y})`}>
              <rect className="fp-room" width={ROOM_W} height={ROOM_H} rx="10" />
              <text className="fp-room__label" x={ROOM_W / 2} y="26">
                {room}
              </text>

              {/* Static furniture for context */}
              <rect className="fp-table" x={ROOM_W / 2 - 55} y="220" width="110" height="48" rx="6" />
              <rect className="fp-chair" x={ROOM_W / 2 - 70} y="232" width="14" height="24" rx="4" />
              <rect className="fp-chair" x={ROOM_W / 2 + 56} y="232" width="14" height="24" rx="4" />

              {lights.map((d, idx) => {
                const pos = LIGHT_POS[idx];
                return pos && <Light key={d.id} x={pos.x} y={pos.y} on={d.status === 'on'} />;
              })}
              {fans.map((d, idx) => {
                const pos = FAN_POS[idx];
                return pos && <Fan key={d.id} x={pos.x} y={pos.y} on={d.status === 'on'} />;
              })}
            </g>
          );
        })}
      </svg>
      <p className="floorplan__legend">
        <span><span className="dot dot--light" /> Light (glows when on)</span>
        <span><span className="dot dot--fan" /> Fan (spins when on)</span>
      </p>
    </section>
  );
}
