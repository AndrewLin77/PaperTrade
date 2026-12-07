// TitleBar — always visible: logo, screen buttons, account menu (spec 2.6).
import Logo from './Logo';
import NavButtons from './NavButtons';
import AccountMenu from './AccountMenu';

export default function TitleBar() {
  return (
    <header className="title-bar">
      <Logo />
      <NavButtons />
      <AccountMenu />
    </header>
  );
}
