import { useState, useEffect, useCallback } from 'react';
import { authApi, type User, MOCK_GOOGLE_ID_TOKEN } from '../api/auth';
import { syncEngine } from '../sync';

const isLocalEnvironment = !import.meta.env.PROD;

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        // Check if user is already logged in
        const userData = await authApi.getMe();
        
        if (userData) {
          setUser(userData);
          return;
        }

        // If not logged in and in local dev mode, auto-login with mock token
        if (isLocalEnvironment) {
          try {
            const mockUserData = await authApi.loginWithGoogle(MOCK_GOOGLE_ID_TOKEN);
            setUser(mockUserData);
          } catch (error) {
            console.error('Auto-login failed in dev mode:', error);
            setUser(null);
          }
        } else {
          setUser(null);
        }
      } catch (error) {
        console.error('Error checking auth:', error);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  const login = useCallback(async (idToken: string) => {
    try {
      const userData = await authApi.loginWithGoogle(idToken);
      setUser(userData);
      return userData;
    } catch (error) {
      console.error('Login failed:', error);
      throw error;
    }
  }, []);

  /** Sign out and clear this device's outbox; resolves false if the user kept unsynced edits by cancelling. */
  const logout = useCallback(async (): Promise<boolean> => {
    const { pending } = syncEngine.getStatus();
    if (pending > 0) {
      const edits = pending === 1 ? '1 unsynced edit' : `${pending} unsynced edits`;
      if (!window.confirm(`${edits} on this phone will be lost. Sign out anyway?`)) {
        return false;
      }
    }
    try {
      await authApi.logout();
      setUser(null);
    } catch (error) {
      console.error('Logout failed:', error);
    }
    // Nothing of the journal may stay on the device after sign-out
    await syncEngine.clear().catch((error) => console.error('Failed to clear offline outbox', error));
    return true;
  }, []);

  return {
    user,
    loading,
    login,
    logout,
    isAuthenticated: !!user,
  };
}
