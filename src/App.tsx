import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useMatch } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BasketProvider } from './context/BasketContext';

import { Button } from './components/ui/button';
import { FeedbackProvider } from './components/shared';
import { BranchLogin, ManagementLogin } from './pages/Login';
import { loginPathFor } from './services/api';
import { AdminLayout } from './components/admin/AdminLayout';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminInventory } from './pages/admin/AdminInventory';
import { AdminOrders } from './pages/admin/AdminOrders';
import { AdminBranches } from './pages/admin/AdminBranches';
import { AdminBranchDetail } from './pages/admin/AdminBranchDetail';
import { AdminMore } from './pages/admin/AdminMore';
import { CountStock } from './pages/admin/CountStock';
import { RegisterCart } from './pages/admin/RegisterCart';
import { Notifications } from './pages/Notifications';
import { BrandIllustration } from './components/BrandIllustration';
import { AdminStockHistory } from './pages/admin/AdminStockHistory';
import { AdminSettings } from './pages/admin/AdminSettings';

import { BranchLayout } from './components/branch/BranchLayout';
import { BranchHome } from './pages/branch/BranchHome';
import { OrderMaterials } from './pages/branch/OrderMaterials';
import { BranchOrders } from './pages/branch/BranchOrders';
import { BranchOrderTracking } from './pages/branch/BranchOrderTracking';
import { BranchProfile } from './pages/branch/BranchProfile';

const RequireAuth: React.FC<{ children: React.ReactNode; role?: 'ADMIN' | 'BRANCH' }> = ({
  children,
  role,
}) => {
  const { user, token, loading, isAdmin, connectionError, refreshUser } = useAuth();
  const location = useLocation();
  const branchOrder = useMatch('/branch/orders/:id');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm font-semibold text-chocolate-600">
        Loading Waffle HQ…
      </div>
    );
  }

  if (token && !user && connectionError) {
    return (
      <div className="min-h-screen flex flex-col overflow-x-hidden">
        <div aria-hidden className="awning h-20 md:h-[88px] shrink-0" />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 pb-24 text-center">
          <span className="w-44 h-44 rounded-full bg-vanilla-200 flex items-center justify-center overflow-hidden">
            <BrandIllustration name="/assets/delivery-truck.webp" alt="" className="w-32 mix-blend-multiply" />
          </span>
          <h1 className="font-display font-bold text-2xl md:text-[32px] mt-2">Can&apos;t reach the warehouse</h1>
          <p className="text-sm text-chocolate-600 max-w-sm">Check your connection and try again. You are still signed in.</p>
          <Button className="mt-2" onClick={refreshUser}>Try again</Button>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    // Remember where they were headed, e.g. an order opened from its QR code
    return <Navigate to={loginPathFor(location.pathname)} replace state={{ from: location.pathname + location.search }} />;
  }

  // The QR code on a delivery opens the branch page; send admins to the same order on their side
  if (role === 'BRANCH' && isAdmin && branchOrder) {
    return <Navigate to={`/admin/orders?orderId=${branchOrder.params.id}`} replace />;
  }

  if (role === 'ADMIN' && !isAdmin) {
    return <Navigate to="/branch/home" replace />;
  }
  if (role === 'BRANCH' && isAdmin) {
    return <Navigate to="/admin/overview" replace />;
  }

  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  const { user, token, loading, isAdmin } = useAuth();
  if (loading) return null;
  if (!token || !user) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? '/admin/overview' : '/branch/home'} replace />;
};

const AdminShell: React.FC = () => {
  return (
    <AdminLayout>
      <Routes>
        <Route path="overview" element={<AdminOverview />} />
        <Route path="inventory" element={<AdminInventory />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="inventory/count" element={<CountStock />} />
        <Route path="branches" element={<AdminBranches />} />
        <Route path="branches/new" element={<RegisterCart />} />
        <Route path="branches/:id" element={<AdminBranchDetail />} />
        <Route path="history" element={<AdminStockHistory />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="notifications" element={<Notifications home="/admin/overview" homeLabel="Overview" />} />
        <Route path="more" element={<AdminMore />} />
        <Route path="*" element={<Navigate to="/admin/overview" replace />} />
      </Routes>
    </AdminLayout>
  );
};

const BranchShell: React.FC = () => {
  return (
    <BranchLayout>
      <Routes>
        <Route path="home" element={<BranchHome />} />
        <Route path="order-materials" element={<OrderMaterials />} />
        <Route path="orders" element={<BranchOrders />} />
        <Route path="orders/:id" element={<BranchOrderTracking />} />
        <Route path="profile" element={<BranchProfile />} />
        <Route path="notifications" element={<Notifications home="/branch/home" homeLabel="Home" />} />
        <Route path="*" element={<Navigate to="/branch/home" replace />} />
      </Routes>
    </BranchLayout>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <FeedbackProvider>
        <BasketProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<BranchLogin />} />
            <Route path="/admin/login" element={<ManagementLogin />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              path="/admin/*"
              element={
                <RequireAuth role="ADMIN">
                  <AdminShell />
                </RequireAuth>
              }
            />

            <Route
              path="/branch/*"
              element={
                <RequireAuth role="BRANCH">
                  <BranchShell />
                </RequireAuth>
              }
            />

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </BasketProvider>
      </FeedbackProvider>
    </AuthProvider>
  );
};

export default App;
