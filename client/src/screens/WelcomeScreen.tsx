// WelcomeScreen — Create Account, Log In, or Continue as Guest (spec 2.5, Figure 3.1).
import { Link } from 'react-router-dom';
import { useAuth } from '../state/AuthContext';
import { WolfImage } from '../components/layout/Logo';

export default function WelcomeScreen() {
  const { status, user } = useAuth();
  return (
    <section className="welcome">
      <WolfImage className="welcome-image" />
      <h1 className="welcome-title">Wolfiehood</h1>
      <p className="welcome-tagline">
        Research real stocks, share what you recommend, and trade with $100,000 of simulated money.
        No real money ever changes hands.
      </p>
      <div className="welcome-actions">
        {status === 'user' && user ? (
          <>
            <Link className="btn btn-primary" to="/portfolio">Go to Portfolio</Link>
            <Link className="btn btn-secondary" to="/markets">Browse Markets</Link>
          </>
        ) : (
          <>
            <Link className="btn btn-primary" to="/register">Create Account</Link>
            <Link className="btn btn-secondary" to="/login">Log In</Link>
            <Link className="btn btn-secondary" to="/markets">Continue as Guest</Link>
          </>
        )}
      </div>
    </section>
  );
}
