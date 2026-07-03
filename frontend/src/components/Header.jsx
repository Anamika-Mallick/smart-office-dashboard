import { useEffect, useState } from 'react';

export default function Header() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="header">
      <div className="header__title">
        <span className="header__logo">⚡</span>
        <div>
          <h1>Office Power Monitor</h1>
          <p className="header__subtitle">Live device &amp; electricity dashboard</p>
        </div>
      </div>
      <div className="header__meta">
        <span className="live-badge">
          <span className="live-dot" /> Live · simulated data
        </span>
        <time className="header__clock">
          {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </time>
      </div>
    </header>
  );
}
