'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { usePathname, useRouter } from 'next/navigation';
import { GoogleLogin } from '@react-oauth/google';
import LoginDialog from './LoginDialog'; // Reusing the wrapper
import AnalyticsService from '@/services/analyticsService';
import { GA_EVENTS, trackGAEvent } from '@/lib/gaEvents';
import api from '@/lib/axiosInstance';
import toast from 'react-hot-toast';

export default function LoginNudge() {
    const { isAuthenticated, tokens, loading, login } = useAuth();
    const isLoggedIn = isAuthenticated || Boolean(tokens?.access);
    const [open, setOpen] = useState(false);
    const [canClose, setCanClose] = useState(true);
    const pathname = usePathname();
    const router = useRouter();

    useEffect(() => {
        let isMounted = true;
        let timer = null;

        // If user is already logged in (or auth is still loading), ensure modal is closed and cancel any timer
        if (isLoggedIn) {
            setOpen(false);
            return;
        }
        if (loading) return;

        // Page restriction check (don't show on blog or login pages)
        if (pathname.startsWith('/blog') || pathname.startsWith('/login')) {
            setOpen(false);
            return;
        }

        const scheduleNudge = () => {
            if (sessionStorage.getItem('gyanaangan_nudge_shown')) return;
            timer = setTimeout(() => {
                if (!isMounted) return;
                // Double-check localStorage in case login completed just before timer fired
                if (localStorage.getItem('tokens')) {
                    setOpen(false);
                    return;
                }
                setOpen(true);
                setCanClose(true);
                sessionStorage.setItem('gyanaangan_nudge_shown', 'true');
            }, 7000);
        };

        const runCheck = async () => {
            try {
                const visitorId = await AnalyticsService.getVisitorId();
                if (!isMounted || !visitorId) return;

                const response = await api.get(`/tracking/visitor-status/${visitorId}/`);
                if (!isMounted) return;

                const status = response.data.status;

                if (status === 'block') {
                    router.replace('/access-denied');
                    return;
                }

                if (status === 'force_login') {
                    if (localStorage.getItem('tokens')) {
                        setOpen(false);
                        return;
                    }
                    setOpen(true);
                    setCanClose(false);
                    return;
                }

                scheduleNudge();
            } catch (error) {
                console.error('LoginNudge: Failed to check visitor status', error);
                if (!isMounted) return;
                scheduleNudge();
            }
        };

        runCheck();

        return () => {
            isMounted = false;
            if (timer) clearTimeout(timer);
        };
    }, [isLoggedIn, loading, pathname, router]);
    const handleGoogleSuccess = async (credentialResponse) => {
        const toastId = toast.loading('Verifying account...');
        try {
            const idToken = credentialResponse.credential;
            if (!idToken) {
                toast.error("Google login failed: No ID token received.", { id: toastId });
                return;
            }

            const backendResponse = await api.post('/auth/google/', {
                id_token: idToken,
            });

            const { user, access, refresh } = backendResponse.data;
            login(user, access, refresh);
            trackGAEvent(GA_EVENTS.LOGIN_SUCCESS, {
                login_source: canClose ? 'login_nudge' : 'force_login',
                path: pathname,
            });
            toast.success('Welcome back!', { id: toastId });
            setOpen(false);

            // No redirect needed, we are already on the page!
            // Just refresh data if needed (React Query or simple reload if critical)
            router.refresh();

        } catch (error) {
            console.error('Nudge Login failed:', error);
            const errorMessage = error.response?.data?.detail || 'Login failed. Please try again.';
            toast.error(errorMessage, { id: toastId, duration: 5000 });
        }
    };

    const handleOpenChange = (isOpen) => {
        if (!isOpen && !canClose) {
            return; // Block closing
        }
        setOpen(isOpen);
    };

    // If force_login, we want a more aggressive "Full Screen" look.
    // We already hid the close button via CSS in the wrapper div and hideCloseButton prop in LoginDialog (if supported).
    // The Dialog component renders centrally with a backdrop. That functions as a "modal".
    // "Full Screen" request might imply covering everything. The backdrop does that. 
    // The previous implementation using standard Dialog is likely sufficient if the close button is gone.

    // Never render the login popup if auth is loading, user is logged in, or modal is closed
    if (loading || isLoggedIn || !open) {
        return null;
    }

    return (
        <div className={!canClose ? "[&_button[aria-label=Close]]:hidden" : ""}>
            {/* CSS trick to hide Shadcn Close button if !canClose */}
            <LoginDialog
                isOpen={open}
                onOpenChange={handleOpenChange}
                title={canClose ? "Unlock Full Experience" : "Login Required"}
                description={canClose ? "Login to track your progress and save resources." : "You must be logged in to access this resources."}
                isPage={false}
            >
                <div className="flex justify-center w-full">
                    {open && (
                        <GoogleLogin
                            onSuccess={handleGoogleSuccess}
                            onError={() => {
                                console.error('Google Login Failed');
                                toast.error('Google login failed.');
                            }}
                            theme="outline" // Matches the dark theme better or 'outline'
                            shape="rectangular"
                        // size="large"
                        // width="100%"
                        />
                    )}
                </div>
                {/* "Maybe Later" button removed as per request. Close via 'X' or backdrop. */}
            </LoginDialog>
        </div>
    );
}
