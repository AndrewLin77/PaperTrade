// SharePortfolioCheckbox — whether others see this user's return and holdings (spec 2.31, Figure 3.4).
import { useId } from 'react';

export default function SharePortfolioCheckbox({ checked, onChange }: { checked: boolean; onChange(v: boolean): void }) {
  const id = useId();
  return (
    <div className="checkbox-field">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>Share my portfolio on my profile and the leaderboard</label>
    </div>
  );
}
