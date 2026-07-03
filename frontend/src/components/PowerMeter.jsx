import { ROOMS } from '../data/devices';
import { totalPower, powerByRoom, formatWatts } from '../utils/power';

export default function PowerMeter({ devices }) {
  const total = totalPower(devices);
  const byRoom = powerByRoom(devices);
  const max = Math.max(1, ...ROOMS.map((r) => byRoom[r]));

  return (
    <section className="panel power-meter">
      <h2 className="panel__title">Power Consumption</h2>
      <div className="power-meter__total">
        <span className="power-meter__total-value">{formatWatts(total)}</span>
        <span className="power-meter__total-label">drawn right now</span>
      </div>
      <div className="power-meter__rooms">
        {ROOMS.map((room) => {
          const watts = byRoom[room];
          return (
            <div key={room} className="power-bar">
              <div className="power-bar__head">
                <span>{room}</span>
                <span className="power-bar__value">{formatWatts(watts)}</span>
              </div>
              <div className="power-bar__track">
                <div
                  className="power-bar__fill"
                  style={{ width: `${(watts / max) * 100}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
