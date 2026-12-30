import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, BusinessSettings, CanonicalRole } from '../types';
import { ApiError, api, getAuthToken, removeAuthToken, setAuthToken } from '../services/api';
import { useRealtime } from '@/hooks/useRealtime';

export function getCanonicalRole(role?: string | null): CanonicalRole {
  return role === 'ADMIN' || role === 'SUPER_ADMIN' ? 'ADMIN' : 'BRANCH';
}

interface AuthContextType {
  user: User | null;
  settings: BusinessSettings | null;
  token: string | null;
  loading: boolean;
  /** Set when a saved session could not be checked because the server is unreachable */
  connectionError: string | null;
  role: CanonicalRole;
  isAdmin: boolean;
  isBranch: boolean;
  login: (token: string, user: User, settings: BusinessSettings) => void;
  logout: () => void;
  updateSettingsState: (settings: BusinessSettings) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [token, setTokenState] = useState<string | null>(getAuthToken());
  const [loading, setLoading] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const refreshUser = async () => {
    const currentToken = getAuthToken();
    if (!currentToken) {
      setUser(null);
      setSettings(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.getCurrentUser();
      setUser(res.user);
      setSettings(res.settings);
      setConnectionError(null);
    } catch (err) {
      // Only a real "not signed in" answer ends the session; a dropped connection must not
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
        removeAuthToken();
        setUser(null);
        setTokenState(null);
      } else {
        setConnectionError(err instanceof Error ? err.message : 'Connection problem');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  // A branch that is edited or deactivated by the admin finds out straight away
  useRealtime((evt) => {
    if (evt === 'branch:updated' || evt === 'focus:revalidate') refreshUser();
  }, !!user && getCanonicalRole(user.role) === 'BRANCH');

  const login = (newToken: string, newUser: User, newSettings: BusinessSettings) => {
    setAuthToken(newToken);
    setTokenState(newToken);
    setUser(newUser);
    setSettings(newSettings);
  };

  const logout = () => {
    removeAuthToken();
    setTokenState(null);
    setUser(null);
  };

  const updateSettingsState = (newSettings: BusinessSettings) => {
    setSettings(newSettings);
  };

  const role = getCanonicalRole(user?.role);
  const isAdmin = role === 'ADMIN';
  const isBranch = role === 'BRANCH';

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        token,
        loading,
        connectionError,
        role,
        isAdmin,
        isBranch,
        login,
        logout,
        updateSettingsState,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
