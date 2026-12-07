// NavButtons — one per main screen; the current screen's button is highlighted (spec 2.6).
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext';

const SCREENS = [
  { to: '/markets', label: 'Markets' },
  { to: '/trending', label: 'Trending' },
  { to: '/lists', label: 'Lists' },
  { to: '/investors', label: 'Investors' },
];

export default function NavButtons() {
  const { status } = useAuth();
  const items = status === 'user' ? [...SCREENS, { to: '/portfolio', label: 'Portfolio' }] : SCREENS;
  return (
    <nav className="nav-buttons" aria-label="Main">
      {items.map((s) => (
        <NavLink key={s.to} to={s.to} className={({ isActive }) => `nav-button${isActive ? ' active' : ''}`}>
          {s.label}
        </NavLink>
      ))}
    </nav>
  );
}
