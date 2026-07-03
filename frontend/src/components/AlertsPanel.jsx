function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function AlertsPanel({ alerts }) {
  return (
    <section className="panel alerts">
      <h2 className="panel__title">
        Active Alerts
        {alerts.length > 0 && <span className="alerts__count">{alerts.length}</span>}
      </h2>

      {alerts.length === 0 ? (
        <p className="alerts__empty">✅ All clear — nothing needs attention.</p>
      ) : (
        <ul className="alerts__list">
          {alerts.map((alert) => (
            <li key={alert.id} className={`alert alert--${alert.level}`}>
              <div className="alert__row">
                <span className="alert__title">{alert.title}</span>
                <time className="alert__time">{timeLabel(alert.timestamp)}</time>
              </div>
              <p className="alert__detail">{alert.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
