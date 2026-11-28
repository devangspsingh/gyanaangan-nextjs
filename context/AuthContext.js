'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { jwtDecode } from 'jwt-decode';
import api from '../lib/axiosInstance'; // Adjust path as needed
import { useRouter } from 'next/navigation';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';
const ACCESS_TOKEN_COOKIE_MAX_AGE = 15 * 24 * 60 * 60; // 15 days (matches SIMPLE_JWT ACCESS_TOKEN_LIFETIME)

const setAccessTokenCookie = (token) => {
  if (typeof document !== 'undefined' && token) {
    document.cookie = `access_token=${token}; path=/; max-age=${ACCESS_TOKEN_COOKIE_MAX_AGE}; SameSite=Lax`;
  }
};

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [tokens, setTokens] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savedResourceSlugs, setSavedResourceSlugs] = useState(new Set());
  const router = useRouter();

  const fetchSavedResources = useCallback(async () => {
    try {
      const res = await api.get('/saved-resources/?page_size=100');
      const list = res.data?.results || (Array.isArray(res.data) ? res.data : []);
      const slugs = new Set(list.map((r) => r.slug).filter(Boolean));
      setSavedResourceSlugs(slugs);
    } catch {
      // Ignore background fetch error
    }
  }, []);

  const isResourceSaved = useCallback((slug) => {
    return savedResourceSlugs.has(slug);
  }, [savedResourceSlugs]);

  const setResourceSaved = useCallback((slug, saved) => {
    if (!slug) return;
    setSavedResourceSlugs((prev) => {
      const exists = prev.has(slug);
      if ((saved && exists) || (!saved && !exists)) {
        return prev;
      }
      const next = new Set(prev);
      if (saved) {
        next.add(slug);
      } else {
        next.delete(slug);
      }
      return next;
    });
  }, []);

  const initializeAuth = useCallback(async () => { // Make initializeAuth async
    setLoading(true);
    try {
      const storedTokens = localStorage.getItem('tokens');
      if (storedTokens) {
        const parsedTokens = JSON.parse(storedTokens);
        let currentAccessToken = parsedTokens.access;
        let currentRefreshToken = parsedTokens.refresh;

        if (!currentAccessToken) {
          clearAuth();
          setLoading(false);
          return;
        }

        const decodedAccessToken = jwtDecode(currentAccessToken);

        if (decodedAccessToken.exp * 1000 > Date.now()) {
          // Access token is valid — set header and sync cookie
          api.defaults.headers.Authorization = `Bearer ${currentAccessToken}`;
          setTokens(parsedTokens);
          setAccessTokenCookie(currentAccessToken);

          // Fetch fresh user profile data from API
          try {
            const profileResponse = await api.get('/profiles/me/');
            const profileData = profileResponse.data;

            // Transform profile data to user object
            const userData = {
              id: profileData.user.id,
              email: profileData.user.email,
              username: profileData.user.username,
              name: profileData.user.first_name,
              picture: profileData.profile_pic_url || profileData.img_google_url,
              is_staff: profileData.user.is_staff,
              is_superuser: profileData.user.is_superuser,
              hasContentManagement: profileData.user.has_content_management_permission,
              bio: profileData.bio,
              emoji_tag: profileData.emoji_tag,
            };

            setUser(userData);
            localStorage.setItem('user', JSON.stringify(userData));
            fetchSavedResources();
          } catch (profileError) {
            console.error('❌ [Init] Failed to fetch user profile:', profileError);
            // If profile fetch fails, try to use stored user data as fallback
            const storedUser = localStorage.getItem('user');
            if (storedUser) {
              setUser(JSON.parse(storedUser));
              fetchSavedResources();
            }
          }
        } else {
          // Access token is expired — refresh using plain axios (WITHOUT expired Authorization header)
          if (currentRefreshToken) {
            try {
              const refreshResponse = await axios.post(`${API_BASE_URL}/auth/jwt/refresh/`, {
                refresh: currentRefreshToken,
              });
              const newAccessToken = refreshResponse.data.access;
              const newRefreshToken = refreshResponse.data.refresh || currentRefreshToken;

              localStorage.setItem('tokens', JSON.stringify({ access: newAccessToken, refresh: newRefreshToken }));
              setAccessTokenCookie(newAccessToken);
              setTokens({ access: newAccessToken, refresh: newRefreshToken });
              api.defaults.headers.Authorization = `Bearer ${newAccessToken}`;

              const newDecodedAccessToken = jwtDecode(newAccessToken);
              const storedUser = localStorage.getItem('user');
              if (storedUser) {
                const userObj = JSON.parse(storedUser);
                if (userObj.id === newDecodedAccessToken.user_id) {
                  setUser(userObj);
                  fetchSavedResources();
                } else {
                  console.warn("User ID mismatch after token refresh. Clearing auth.");
                  clearAuth();
                  setLoading(false);
                  return;
                }
              } else {
                // Fetch profile if user object wasn't in localStorage
                try {
                  const profileResponse = await api.get('/profiles/me/');
                  const profileData = profileResponse.data;
                  const userData = {
                    id: profileData.user.id,
                    email: profileData.user.email,
                    username: profileData.user.username,
                    name: profileData.user.first_name,
                    picture: profileData.profile_pic_url || profileData.img_google_url,
                    is_staff: profileData.user.is_staff,
                    is_superuser: profileData.user.is_superuser,
                    hasContentManagement: profileData.user.has_content_management_permission,
                    bio: profileData.bio,
                    emoji_tag: profileData.emoji_tag,
                  };
                  setUser(userData);
                  localStorage.setItem('user', JSON.stringify(userData));
                  fetchSavedResources();
                } catch {
                  console.warn("No user in local storage and profile fetch failed after token refresh.");
                }
              }
            } catch (refreshError) {
              const refreshStatus = refreshError?.response?.status;
              console.error('❌ [Init] Failed to refresh token:', refreshError);
              // Only clear auth if the refresh token itself is invalid/expired (400/401).
              // On transient network/5xx errors, keep cached session so user isn't unexpectedly logged out.
              if (refreshStatus === 401 || refreshStatus === 400) {
                clearAuth();
              } else {
                setTokens(parsedTokens);
                const storedUser = localStorage.getItem('user');
                if (storedUser) {
                  setUser(JSON.parse(storedUser));
                }
              }
            }
          } else {
            clearAuth();
          }
        }
      }
    } catch (error) {
      console.error('Error initializing auth:', error);
      clearAuth();
    } finally {
      setLoading(false);
    }
  }, []); // Removed router from dependencies as it's stable

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  const login = async (userData, access, refresh) => {
    // Store tokens first
    localStorage.setItem('tokens', JSON.stringify({ access, refresh }));

    // ALSO store access token in cookie (for server-side)
    setAccessTokenCookie(access);
    // console.log('🍪 [Login] Cookie set:', `access_token=${access.substring(0, 20)}...`);

    setTokens({ access, refresh });
    api.defaults.headers.Authorization = `Bearer ${access}`;

    // Fetch fresh profile data from API instead of using login response
    try {
      const profileResponse = await api.get('/profiles/me/');
      const profileData = profileResponse.data;

      // Transform profile data to user object
      const freshUserData = {
        id: profileData.user.id,
        email: profileData.user.email,
        username: profileData.user.username,
        name: profileData.user.first_name,
        picture: profileData.profile_pic_url || profileData.img_google_url,
        is_staff: profileData.user.is_staff,
        is_superuser: profileData.user.is_superuser,
        hasContentManagement: profileData.user.has_content_management_permission,
        bio: profileData.bio,
        emoji_tag: profileData.emoji_tag,
      };

      localStorage.setItem('user', JSON.stringify(freshUserData));
      setUser(freshUserData);
      fetchSavedResources();
      // console.log('✅ [Login] User profile fetched from API');
    } catch (error) {
      console.error('❌ [Login] Failed to fetch profile, using login data:', error);
      // Fallback to login response data
      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
      fetchSavedResources();
    }
  };

  const logout = () => {
    clearAuth();
    router.push('/login');
  };

  const refreshUserProfile = async () => {
    if (!tokens?.access) {
      console.warn('⚠️ [RefreshProfile] No access token available');
      return;
    }

    try {
      const profileResponse = await api.get('/profiles/me/');
      const profileData = profileResponse.data;

      const userData = {
        id: profileData.user.id,
        email: profileData.user.email,
        username: profileData.user.username,
        name: profileData.user.first_name,
        picture: profileData.profile_pic_url || profileData.img_google_url,
        is_staff: profileData.user.is_staff,
        is_superuser: profileData.user.is_superuser,
        hasContentManagement: profileData.user.has_content_management_permission,
        bio: profileData.bio,
        emoji_tag: profileData.emoji_tag,
      };

      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
      // console.log('✅ [RefreshProfile] User profile refreshed');
      return userData;
    } catch (error) {
      console.error('❌ [RefreshProfile] Failed to refresh profile:', error);
      throw error;
    }
  };

  const clearAuth = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('tokens');

    // ALSO remove the cookie
    document.cookie = 'access_token=; path=/; max-age=0';
    // console.log('🍪 [Logout] Cookie cleared');

    setUser(null);
    setTokens(null);
    setSavedResourceSlugs(new Set());
    delete api.defaults.headers.Authorization;
  }

  return (
    <AuthContext.Provider value={{
      user,
      tokens,
      login,
      logout,
      refreshUserProfile,
      loading,
      isAuthenticated: !!user,
      isResourceSaved,
      setResourceSaved,
      savedResourceSlugs
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
