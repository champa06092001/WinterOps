import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useWinterOps, WinterOpsProvider } from './context/WinterOpsContext';
import { DashboardPage } from './pages/DashboardPage';
import { IncidentMapPage } from './pages/IncidentMapPage';
import { LiveWeatherPage } from './pages/LiveWeatherPage';
import { LoginPage } from './pages/LoginPage';
import { ReportsPage } from './pages/ReportsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { ResponsePlansPage } from './pages/ResponsePlansPage';
import { UserPortalPage } from './pages/UserPortalPage';

const AppRoutes: React.FC = () => {
  const { authUser } = useWinterOps();

  if (!authUser) {
    return <LoginPage />;
  }

  if (authUser.role === 'user') {
    return <UserPortalPage />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/weather" element={<LiveWeatherPage />} />
          <Route path="/map" element={<IncidentMapPage />} />
          <Route path="/resources" element={<ResourcesPage />} />
          {authUser.role === 'admin' && <Route path="/plans" element={<ResponsePlansPage />} />}
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export const App: React.FC = () => {
  return (
    <WinterOpsProvider>
      <AppRoutes />
    </WinterOpsProvider>
  );
};

export default App;
