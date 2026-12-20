import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { TodayPage } from './pages/TodayPage';
import { DayPage } from './pages/DayPage';
import { MonthStopPage, WeekStopPage } from './pages/ReflectionStopPage';
import { OverviewPage } from './pages/metrics/OverviewPage';
import { SleepPage } from './pages/metrics/SleepPage';
import { PatternsPage } from './pages/metrics/PatternsPage';
import { MetricsGridPage } from './pages/MetricsGridPage';
import { ReflectionsPage } from './pages/ReflectionsPage';
import { ReflectionView } from './pages/ReflectionView';
import { LoginPage } from './pages/LoginPage';
import { SettingsPage } from './pages/SettingsPage';
import { CalendarPage } from './pages/CalendarPage';
import { PromptsPage } from './pages/PromptsPage';
import { LoadingScreen } from './components/loading/TreeLoader';
import { useAuth } from './hooks/useAuth';
import { ServiceWorkerNavigation } from './components/layout/ServiceWorkerNavigation';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <HashRouter>
      <ServiceWorkerNavigation />
      <Routes>
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout>
                <TodayPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/day/:date"
          element={
            <ProtectedRoute>
              <AppLayout>
                <DayPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/week/:start"
          element={
            <ProtectedRoute>
              <AppLayout>
                <WeekStopPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/month/:month"
          element={
            <ProtectedRoute>
              <AppLayout>
                <MonthStopPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/metrics"
          element={
            <ProtectedRoute>
              <AppLayout>
                <OverviewPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/metrics/sleep"
          element={
            <ProtectedRoute>
              <AppLayout>
                <SleepPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/metrics/patterns"
          element={
            <ProtectedRoute>
              <AppLayout>
                <PatternsPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/metrics/grid"
          element={
            <ProtectedRoute>
              <AppLayout>
                <MetricsGridPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/reflections"
          element={
            <ProtectedRoute>
              <AppLayout>
                <ReflectionsPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/calendar"
          element={
            <ProtectedRoute>
              <AppLayout>
                <CalendarPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/prompts"
          element={
            <ProtectedRoute>
              <AppLayout>
                <PromptsPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <AppLayout>
                <SettingsPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/:tab"
          element={
            <ProtectedRoute>
              <AppLayout>
                <SettingsPage />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/backups" element={<Navigate to="/settings/backups" replace />} />
        <Route path="/issues" element={<Navigate to="/settings/issues" replace />} />
        <Route
          path="/reflections/view"
          element={
            <ProtectedRoute>
              <AppLayout>
                <ReflectionView />
              </AppLayout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </HashRouter>
  );
}

export default App;

