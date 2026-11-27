import Icon from './Icon.jsx';

/** Material 3 navigation bar: the two top-level destinations of the phone app. */
export default function NavigationBar({ tab, onChange, paired }) {
  const items = [
    { id: 'scan', label: 'Scan', icon: 'camera', name: 'Scan' },
    { id: 'pair', label: 'PC', icon: 'qr', name: paired ? 'PC, paired' : 'PC, not paired' },
  ];
  return (
    <nav className="navbar" aria-label="Main">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`navbar__item${tab === item.id ? ' navbar__item--active' : ''}`}
          aria-current={tab === item.id ? 'page' : undefined}
          aria-label={item.name}
          onClick={() => onChange(item.id)}
        >
          <span className="navbar__pill">
            <Icon name={item.icon} />
            {item.id === 'pair' && paired && <span className="navbar__dot" aria-hidden="true" />}
          </span>
          <span className="navbar__label" aria-hidden="true">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
