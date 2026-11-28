import axios from 'axios';

const NEXT_PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

const api = axios.create({
  baseURL: NEXT_PUBLIC_API_URL,
});

import AnalyticsService from '@/services/analyticsService';

// Request interceptor to add the token and visitor ID
api.interceptors.request.use(

  async (config) => {
    // Add Auth Token (handled by headers manipulation mostly, but good to be safe if strictly needed here)
    // Note: The original code relied on api.defaults or manual usage. 
    // We will append Visitor ID here.
    try {
      // Use await to ensure we get the ID. The backend now allows 'X-Visitor-Id' header, preventing CORS errors.
      const visitorId = await AnalyticsService.getVisitorId();
      if (visitorId) {
        config.headers['X-Visitor-Id'] = visitorId;
      }
    } catch (e) {
      // Ignore analytics errors to not block app
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for token refresh (simplified for static export context)
// For a true static export, refresh token logic is complex as it requires a secure place
// to call the refresh endpoint. This example assumes the backend API handles refresh.
// If a token expires, the user might need to re-login.
// More robust refresh logic would typically involve a backend-for-frontend (BFF) or secure cookie handling,
// which are not typical for pure static exports.

const ACCESS_TOKEN_COOKIE_MAX_AGE = 15 * 24 * 60 * 60; // 15 days (matches SIMPLE_JWT ACCESS_TOKEN_LIFETIME)

let refreshPromise = null;

const setAccessTokenCookie = (token) => {
  if (typeof document !== 'undefined' && token) {
    document.cookie = `access_token=${token}; path=/; max-age=${ACCESS_TOKEN_COOKIE_MAX_AGE}; SameSite=Lax`;
  }
};

const clearAccessTokenCookie = () => {
  if (typeof document !== 'undefined') {
    document.cookie = 'access_token=; path=/; max-age=0';
  }
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isRefreshEndpoint = originalRequest?.url?.includes('/auth/jwt/refresh/');

    if (
      typeof window !== 'undefined' &&
      error.response &&
      error.response.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isRefreshEndpoint
    ) {
      originalRequest._retry = true;
      const storedTokens = localStorage.getItem('tokens');
      if (storedTokens) {
        let currentRefreshToken = null;
        try {
          currentRefreshToken = JSON.parse(storedTokens)?.refresh;
        } catch {
          currentRefreshToken = null;
        }

        if (currentRefreshToken) {
          try {
            // Deduplicate concurrent refresh requests so parallel 401s share a single refresh call
            if (!refreshPromise) {
              refreshPromise = axios
                .post(`${NEXT_PUBLIC_API_URL}/auth/jwt/refresh/`, {
                  refresh: currentRefreshToken,
                })
                .finally(() => {
                  refreshPromise = null;
                });
            }

            const { data } = await refreshPromise;
            const newAccessToken = data.access;
            const newRefreshToken = data.refresh || currentRefreshToken;

            localStorage.setItem(
              'tokens',
              JSON.stringify({ access: newAccessToken, refresh: newRefreshToken })
            );
            setAccessTokenCookie(newAccessToken);

            api.defaults.headers.Authorization = `Bearer ${newAccessToken}`;
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
            return api(originalRequest);
          } catch (refreshError) {
            const refreshStatus = refreshError?.response?.status;
            console.error('Token refresh failed:', refreshError);

            // Only clear auth & redirect if the refresh token itself is invalid/expired (400/401).
            // Do NOT log out on transient network errors or 5xx backend restarts.
            if (refreshStatus === 401 || refreshStatus === 400) {
              localStorage.removeItem('user');
              localStorage.removeItem('tokens');
              delete api.defaults.headers.Authorization;
              clearAccessTokenCookie();
              window.location.href = '/login';
            }
            return Promise.reject(refreshError);
          }
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
