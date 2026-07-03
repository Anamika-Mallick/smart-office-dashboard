import DeviceCard from './DeviceCard';
import { powerByRoom, formatWatts } from '../utils/power';

export default function RoomPanel({ room, devices }) {
  const roomDevices = devices.filter((d) => d.room === room);
  const onCount = roomDevices.filter((d) => d.status === 'on').length;
  const watts = powerByRoom(devices)[room];

  return (
    <div className="room">
      <div className="room__head">
        <h3 className="room__name">{room}</h3>
        <span className="room__stats">
          {onCount}/{roomDevices.length} on · {formatWatts(watts)}
        </span>
      </div>
      <div className="room__devices">
        {roomDevices.map((device) => (
          <DeviceCard key={device.id} device={device} />
        ))}
      </div>
    </div>
  );
}
