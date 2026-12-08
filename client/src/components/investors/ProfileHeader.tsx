// ProfileHeader — avatar, name, and either total return with leaderboard rank or "Private" (spec 2.30, 2.31).
import { Link } from 'react-router-dom';
import { START_CASH, type InvestorProfile } from '@wolfiehood/shared';
import { count, money, ordinal, signedPct, tone } from '../../lib/format';
import Avatar from '../common/Avatar';

export default function ProfileHeader({ profile }: { profile: InvestorProfile }) {
  const shown = profile.totalReturn !== undefined;
  return (
    <section className="card profile-header" aria-label="Investor">
      <Avatar user={profile} size={72} />
      <div className="profile-name">
        <h1>{profile.username}{profile.self && <span className="tag">You</span>}</h1>
        <span className="muted">
          {profile.lists.length === 1 ? '1 published list' : `${count(profile.lists.length)} published lists`}
          {profile.self && <> · <Link to="/account">Edit account</Link></>}
        </span>
      </div>
      <div className="profile-return">
        {shown ? (
          <>
            <span className={`profile-return-value ${tone(profile.totalReturn)}`}>{signedPct(profile.totalReturn)}</span>
            <span className="muted">
              total return since {money(START_CASH)}
              {profile.rank ? ` · ${ordinal(profile.rank)} of ${count(profile.investors)}` : ''}
            </span>
          </>
        ) : (
          <>
            <span className="profile-return-value muted">Private</span>
            <span className="muted">This investor keeps their portfolio private.</span>
          </>
        )}
      </div>
    </section>
  );
}
