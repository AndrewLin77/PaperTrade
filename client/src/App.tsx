import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './state/AuthContext';
import { ToastProvider } from './state/ToastContext';
import TitleBar from './components/layout/TitleBar';
import DemoBanner from './components/layout/DemoBanner';
import ToastStack from './components/layout/ToastStack';
import RequireAuth from './components/layout/RequireAuth';
import WelcomeScreen from './screens/WelcomeScreen';
import CreateAccountScreen from './screens/CreateAccountScreen';
import LoginScreen from './screens/LoginScreen';
import EditAccountScreen from './screens/EditAccountScreen';
import MarketsScreen from './screens/MarketsScreen';
import StockScreen from './screens/StockScreen';
import TrendingScreen from './screens/TrendingScreen';
import ListsScreen from './screens/ListsScreen';
import ListScreen from './screens/ListScreen';
import PortfolioScreen from './screens/PortfolioScreen';
import InvestorsScreen from './screens/InvestorsScreen';
import InvestorScreen from './screens/InvestorScreen';
import NotFoundScreen from './screens/NotFoundScreen';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <TitleBar />
          <DemoBanner />
          <main>
            <Routes>
              <Route path="/" element={<WelcomeScreen />} />
              <Route path="/register" element={<CreateAccountScreen />} />
              <Route path="/login" element={<LoginScreen />} />
              <Route path="/account" element={<RequireAuth><EditAccountScreen /></RequireAuth>} />
              <Route path="/markets" element={<MarketsScreen />} />
              <Route path="/stocks/:symbol" element={<StockScreen />} />
              <Route path="/trending" element={<TrendingScreen />} />
              <Route path="/lists" element={<ListsScreen />} />
              <Route path="/lists/:id" element={<ListScreen />} />
              <Route path="/portfolio" element={<RequireAuth><PortfolioScreen /></RequireAuth>} />
              <Route path="/investors" element={<InvestorsScreen />} />
              <Route path="/investors/:userId" element={<InvestorScreen />} />
              <Route path="*" element={<NotFoundScreen />} />
            </Routes>
          </main>
          <ToastStack />
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
