// LoginScreen — on success the user goes to the Portfolio Screen (spec 2.2).
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../state/AuthContext';
import LoginForm from '../components/account/LoginForm';

export default function LoginScreen() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const initialEmail = (useLocation().state as { email?: string } | null)?.email;

  if (status === 'user') return <Navigate to="/portfolio" replace />;

  return (
    <LoginForm
      initialEmail={initialEmail}
      onLogin={async (email, password) => {
        await login(email, password);
        navigate('/portfolio', { replace: true });
      }}
    />
  );
}
