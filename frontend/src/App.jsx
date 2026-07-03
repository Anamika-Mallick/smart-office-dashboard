import { useMemo } from 'react';
import { ROOMS } from './data/devices';
import { useDevices } from './data/useDevices';
import { computeAlerts } from './utils/alerts';

import Header from './components/Header';
import SummaryBar from './components/SummaryBar';
import FloorPlan from './components/FloorPlan';
import RoomPanel from './components/RoomPanel';
import PowerMeter from './components/PowerMeter';
import AlertsPanel from './components/AlertsPanel';

export default function App() {
  // One live snapshot drives every panel, so they can never disagree.
  const { devices, energyWh, at } = useDevices();
  const alerts = useMemo(() => computeAlerts(devices, at), [devices, at]);

  return (
    <div className="app">
      <Header />
      <SummaryBar devices={devices} energyWh={energyWh} alertCount={alerts.length} />

      <div className="app__grid">
        <main className="app__main">
          <FloorPlan devices={devices} />
          <section className="panel">
            <h2 className="panel__title">Live Device Status</h2>
            <div className="rooms">
              {ROOMS.map((room) => (
                <RoomPanel key={room} room={room} devices={devices} />
              ))}
            </div>
          </section>
        </main>

        <aside className="app__aside">
          <PowerMeter devices={devices} />
          <AlertsPanel alerts={alerts} />
        </aside>
      </div>
    </div>
  );
}
