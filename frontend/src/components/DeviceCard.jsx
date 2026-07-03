import { simulator } from '../data/simulator';

function sinceLabel(timestamp) {
  if (!timestamp) return '';
  const mins = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (mins < 60) return `${mins}m`;
  return `${(mins / 60).toFixed(1)}h`;
}

export default function DeviceCard({ device }) {
  const on = device.status === 'on';
  const icon = device.type === 'fan' ? '🌀' : '💡';

  return (
    <button
      className={`device ${on ? 'device--on' : 'device--off'} device--${device.type}`}
      onClick={() => simulator.toggle(device.id)}
      title="Click to toggle (manual control)"
    >
      <span className={`device__icon ${on && device.type === 'fan' ? 'spin' : ''}`}>{icon}</span>
      <span className="device__name">{device.name}</span>
      <span className="device__state">
        {on ? `ON · ${device.watts}W` : 'OFF'}
      </span>
      {on && <span className="device__since">{sinceLabel(device.onSince)}</span>}
    </button>
  );
}
