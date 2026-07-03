import { TOTAL_DEVICES } from '../data/simulator';
import { totalPower, devicesOnCount, formatWatts, formatKwh } from '../utils/power';

function Stat({ label, value, tone }) {
  return (
    <div className={`stat stat--${tone ?? 'default'}`}>
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}

export default function SummaryBar({ devices, energyWh, alertCount }) {
  const onNow = devicesOnCount(devices);

  return (
    <section className="summary">
      <Stat label="Total power now" value={formatWatts(totalPower(devices))} tone="power" />
      <Stat label="Today's usage" value={formatKwh(energyWh)} tone="energy" />
      <Stat label="Devices on" value={`${onNow} / ${TOTAL_DEVICES}`} tone="devices" />
      <Stat
        label="Active alerts"
        value={alertCount}
        tone={alertCount > 0 ? 'alert' : 'ok'}
      />
    </section>
  );
}
