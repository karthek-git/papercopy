import { t } from '@shared/i18n.js';
import Icon from './Icon.jsx';

/** Material 3 navigation bar: the two top-level destinations of the phone app. */
export default function NavigationBar({ tab, onChange, paired }) {
  const items = [
    { id: 'scan', label: t('nav.scan'), icon: 'camera', name: t('nav.scan') },
    { id: 'pair', label: t('nav.pc'), icon: 'qr', name: paired ? t('nav.pcPaired') : t('nav.pcNotPaired') },
  ];
  return (
    <nav className="navbar" aria-label={t('nav.label')}>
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
