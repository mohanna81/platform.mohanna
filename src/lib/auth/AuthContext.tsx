'use client';
import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { authService, userService } from '@/lib/api';
import { cookieUtils, AUTH_COOKIES } from '@/lib/utils/cookies';
import { authStorage } from '@/lib/utils/authStorage';
import { showToast } from '@/lib/utils/toast';

export type UserRole = 'Super_user' | 'Admin' | 'Organization User' | 'Facilitator';

// A role this user can switch into, each with its own consortia scope (only
// meaningful for Facilitator). Absent/empty for everyone until an admin
// explicitly gives them a second role via the multi-role Add/Edit User UI.
export interface RoleAssignment {
  id: string;
  role: UserRole;
  isActive: boolean;
  consortia: { id: string; name: string; status?: string; closedAt?: string | null }[];
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  organizationId?: string;
  consortia?: string[];
  roleAssignments?: RoleAssignment[];
}

interface AuthContextType {
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  loading: boolean;
  // Switches which of the user's own role assignments is active -- a real
  // permission change (the backend re-derives req.user.role from the live
  // DB row on every request), not a cosmetic view toggle. Reloads the page
  // on success so every role-gated spot in the app (sidebar, access checks,
  // scoping filters) picks up the change without auditing each one for
  // stale closures.
  switchRole: (roleAssignmentId: string) => Promise<{ success: boolean; message?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(false);

  // Initialize user from cookies and localStorage on mount
  useEffect(() => {
    const token = cookieUtils.getCookie(AUTH_COOKIES.TOKEN);
    const userData = cookieUtils.getCookie(AUTH_COOKIES.USER);
    
    // Try to get user data from localStorage as fallback
    const localStorageUser = typeof window !== 'undefined' ? localStorage.getItem('authUser') : null;
    
    if (token && cookieUtils.isTokenValid(token)) {
      try {
        let parsedUser: AuthUser;
        
        if (userData) {
          parsedUser = JSON.parse(userData);
        } else if (localStorageUser) {
          parsedUser = JSON.parse(localStorageUser);
        } else {
          throw new Error('No user data found');
        }
        
        setUser(parsedUser);
      } catch {
        // Invalid user data, clear everything
        cookieUtils.deleteCookie(AUTH_COOKIES.TOKEN);
        cookieUtils.deleteCookie(AUTH_COOKIES.USER);
        if (typeof window !== 'undefined') {
          localStorage.removeItem('authUser');
          localStorage.removeItem('authUserId');
          localStorage.removeItem('authUserRole');
        }
      }
    }
  }, []);

  const login = async (email: string, password: string) => {
    setLoading(true);
    
    try {
      const response = await authService.login({ email, password });
      
      if (response.success && response.data) {
        const userData = response.data.data as typeof response.data.data & Record<string, unknown>;
        const orgs = userData.organizations as unknown[] | undefined;
        const firstOrg = Array.isArray(orgs) ? orgs[0] : undefined;
        const organizationId: string | undefined =
          (typeof firstOrg === 'object' && firstOrg !== null
            ? (firstOrg as Record<string, unknown>)._id as string
            : firstOrg as string) || undefined;
        const rawConsortia = userData.consortia as unknown[] | undefined;
        const consortia = Array.isArray(rawConsortia)
          ? rawConsortia.map(c =>
              typeof c === 'object' && c !== null
                ? ((c as Record<string, unknown>)._id as string)
                : c as string
            )
          : undefined;
        const authUser: AuthUser = {
          id: userData.id,
          email: userData.email,
          name: userData.name,
          role: userData.role as UserRole,
          organizationId,
          consortia,
          roleAssignments: userData.roleAssignments as RoleAssignment[] | undefined,
        };
        
        // Store in cookies (7 days)
        cookieUtils.setCookie(AUTH_COOKIES.TOKEN, userData.token, 7);
        cookieUtils.setCookie(AUTH_COOKIES.USER, JSON.stringify(authUser), 7);
        
        // Store in localStorage for easy access
        if (typeof window !== 'undefined') {
          localStorage.setItem('authUser', JSON.stringify(authUser));
          localStorage.setItem('authUserId', userData.id);
          localStorage.setItem('authUserRole', userData.role);
        }
        
        setUser(authUser);
        setLoading(false);
        return { success: true };
      } else {
        setLoading(false);
        return { 
          success: false, 
          message: response.error || response.message || 'Login failed. Please check your credentials.' 
        };
      }
    } catch {
      setLoading(false);
      return { 
        success: false, 
        message: 'Network error. Please check your connection and try again.' 
      };
    }
  };

  const switchRole = async (roleAssignmentId: string) => {
    try {
      const response = await userService.switchRole(roleAssignmentId);
      if (!response.success || !response.data) {
        return { success: false, message: response.error || response.message || 'Failed to switch role.' };
      }

      const newRole = response.data.role as UserRole;
      // Not just role -- Calendar, Meetings, Dashboard, Action Items, Risk
      // Cards and Closed Risks all scope themselves directly off the cached
      // consortia list rather than re-fetching it, so leaving it stale here
      // would silently keep them showing the previous role's consortia.
      const newConsortia = response.data.consortia;
      const currentRaw = cookieUtils.getCookie(AUTH_COOKIES.USER) || (typeof window !== 'undefined' ? localStorage.getItem('authUser') : null);
      const current: AuthUser | null = currentRaw ? JSON.parse(currentRaw) : user;
      if (!current) return { success: false, message: 'No active session.' };

      const updatedUser: AuthUser = { ...current, role: newRole, consortia: newConsortia ?? current.consortia };
      cookieUtils.setCookie(AUTH_COOKIES.USER, JSON.stringify(updatedUser), 7);
      if (typeof window !== 'undefined') {
        localStorage.setItem('authUser', JSON.stringify(updatedUser));
        localStorage.setItem('authUserRole', newRole);
      }
      setUser(updatedUser);
      showToast.success(`Switched to ${newRole}`);

      // Hard reload rather than relying on React re-render: every role-gated
      // spot in the app (sidebar, access checks, scoping filters) reads
      // user.role fresh this way, with no risk of a stale closure anywhere.
      if (typeof window !== 'undefined') {
        setTimeout(() => window.location.reload(), 400);
      }
      return { success: true };
    } catch {
      return { success: false, message: 'Network error. Please try again.' };
    }
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch {
      console.warn('Logout error');
    } finally {
      setUser(null);
      // Clear all auth data
      authStorage.clearAll();
      // Redirect to login page
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, switchRole }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}; 