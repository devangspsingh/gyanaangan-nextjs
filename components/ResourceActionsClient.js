'use client';

import { useState, useEffect, useRef } from 'react';
import { toggleSaveResource } from '@/services/apiService';
import toast from 'react-hot-toast';
import { BookmarkIcon as BookmarkOutlineIcon, ShareIcon, ArrowDownIcon as DownloadIconHero } from 'lucide-react';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';
import { useAuth } from '@/context/AuthContext';
import { Edit } from 'lucide-react';
import LoginDialog from '@/components/Auth/LoginDialog';
import { GoogleLogin } from '@react-oauth/google';
import api_client from '@/lib/axiosInstance';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

import { trackEvent } from '@/services/analyticsService';
import { GA_EVENTS, trackGAEvent } from '@/lib/gaEvents';
import { isUrlExpired } from '@/components/Viewer';
import OpenInAIButtons from '@/components/OpenInAIButtons';

export default function ResourceActionsClient({ resource }) {
  const { isAuthenticated, login: setAuthState, user, isResourceSaved, setResourceSaved } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [currentIsSaved, setCurrentIsSaved] = useState(resource?.is_saved || false);
  const [canEdit, setCanEdit] = useState(Boolean(resource?.can_edit));
  const [downloadUrl, setDownloadUrl] = useState(resource?.download_url || null);
  const fetchedResourceRef = useRef(null);
  const loginTriggerRef = useRef('resource_actions');

  // Sync initial state and client-side permissions
  useEffect(() => {
    setCurrentIsSaved(resource?.is_saved || false);
    setDownloadUrl(resource?.download_url || null);

    // Check if current user has edit permission on client
    if (user) {
      const isStaffOrAdmin = Boolean(user.is_staff || user.is_superuser || user.hasContentManagement);
      const isOwner = Boolean(
        resource?.uploaded_by_user &&
        String(user.id) === String(resource.uploaded_by_user.id)
      );
      if (isStaffOrAdmin || isOwner || resource?.can_edit) {
        setCanEdit(true);
      }
    } else {
      setCanEdit(false);
    }
  }, [resource?.slug, resource?.is_saved, resource?.download_url, resource?.can_edit, resource?.uploaded_by_user, user]);

  // Sync saved status from AuthContext if available
  useEffect(() => {
    if (isAuthenticated && resource?.slug && isResourceSaved) {
      if (isResourceSaved(resource.slug)) {
        setCurrentIsSaved(true);
      }
    }
  }, [isAuthenticated, resource?.slug, isResourceSaved]);

  // When authenticated, check fresh saved, edit, and download status from backend once
  useEffect(() => {
    if (!isAuthenticated || !resource?.slug) return;

    const fetchKey = `${user?.id || 'auth'}_${resource.slug}`;
    if (fetchedResourceRef.current === fetchKey) return;
    fetchedResourceRef.current = fetchKey;

    let isMounted = true;
    api_client.get(`/resources/${resource.slug}/`)
      .then((res) => {
        if (!isMounted || !res.data) return;
        if (typeof res.data.is_saved === 'boolean') {
          setCurrentIsSaved(res.data.is_saved);
          setResourceSaved?.(resource.slug, res.data.is_saved);
        }
        if (res.data.can_edit) {
          setCanEdit(true);
        }
        if (res.data.download_url) {
          setDownloadUrl(res.data.download_url);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, resource?.slug, user?.id, setResourceSaved]);

  const handleSaveToggle = async () => {
    if (!isAuthenticated) {
      loginTriggerRef.current = 'save_gate';
      trackGAEvent(GA_EVENTS.RESOURCE_SAVE, {
        blocked_by_login: true,
        resource_slug: resource?.slug,
        resource_name: resource?.name,
        resource_type: resource?.resource_type,
      });
      trackGAEvent(GA_EVENTS.LOGIN_PROMPT_OPEN, {
        login_source: 'save_gate',
        resource_slug: resource?.slug,
      });
      setIsLoginModalOpen(true);
      return;
    }
    if (!resource) return;

    setIsSaving(true);
    const response = await toggleSaveResource(resource.slug);
    if (!response.error) {
      setCurrentIsSaved(response.data.saved);
      setResourceSaved?.(resource.slug, response.data.saved);
      trackGAEvent(GA_EVENTS.RESOURCE_SAVE, {
        saved: response.data.saved,
        blocked_by_login: false,
        resource_slug: resource.slug,
        resource_name: resource.name,
        resource_type: resource.resource_type,
      });
      toast.success(response.data.saved ? 'Resource saved!' : 'Resource unsaved.');
    } else {
      toast.error(response.data?.detail || 'Failed to update save status.');
    }
    setIsSaving(false);
  };

  const handleShare = async () => {
    if (navigator.share && resource) {
      try {
        await navigator.share({
          title: resource.name,
          text: resource.description || `Check out this resource: ${resource.name}`,
          url: window.location.href,
        });
        trackGAEvent(GA_EVENTS.RESOURCE_SHARE, {
          method: 'native_share',
          resource_slug: resource.slug,
          resource_name: resource.name,
          resource_type: resource.resource_type,
        });
      } catch (error) {
        if (error.name !== 'AbortError') toast.error('Error sharing');
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      trackGAEvent(GA_EVENTS.RESOURCE_SHARE, {
        method: 'clipboard',
        resource_slug: resource?.slug,
        resource_name: resource?.name,
        resource_type: resource?.resource_type,
      });
      toast.success('Link copied to clipboard!');
    }
  };

  const handleDownload = async () => {
    if (!isAuthenticated) {
      loginTriggerRef.current = 'download_gate';
      trackGAEvent(GA_EVENTS.RESOURCE_DOWNLOAD, {
        blocked_by_login: true,
        resource_slug: resource?.slug,
        resource_name: resource?.name,
        resource_type: resource?.resource_type,
      });
      trackGAEvent(GA_EVENTS.LOGIN_PROMPT_OPEN, {
        login_source: 'download_gate',
        resource_slug: resource?.slug,
      });
      setIsLoginModalOpen(true);
      toast.error('Please login to download resources');
      return;
    }

    trackEvent('download', {
      resource_name: resource?.name,
      resource_type: resource?.resource_type,
      resource_slug: resource?.slug
    }, resource?.slug);

    trackGAEvent(GA_EVENTS.RESOURCE_DOWNLOAD, {
      blocked_by_login: false,
      resource_slug: resource?.slug,
      resource_name: resource?.name,
      resource_type: resource?.resource_type,
      subject_name: resource?.subject_name,
    });

    const targetUrl = downloadUrl || resource?.download_url;
    if (targetUrl && !isUrlExpired(targetUrl)) {
      window.open(targetUrl, '_blank');
      return;
    }

    // If download_url wasn't statically present or is expired, fetch it directly
    try {
      const res = await api_client.get(`/resources/${resource.slug}/`);
      if (res.data?.download_url) {
        setDownloadUrl(res.data.download_url);
        window.open(res.data.download_url, '_blank');
      } else {
        const backendBase = process.env.NEXT_PUBLIC_API_URL || 'https://gyanaangan.in/api';
        window.open(`${backendBase}/resources/${resource.slug}/download/`, '_blank');
      }
    } catch {
      toast.error('Failed to initiate download.');
    }
  };

  const handleGoogleLoginSuccessForModal = async (credentialResponse) => {
    try {
      const idToken = credentialResponse.credential;
      const backendResponse = await api_client.post('/auth/google/', { id_token: idToken });
      const { user: loggedInUser, access, refresh } = backendResponse.data;
      setAuthState(loggedInUser, access, refresh);
      trackGAEvent(GA_EVENTS.LOGIN_SUCCESS, {
        login_source: loginTriggerRef.current,
        resource_slug: resource?.slug,
        subject_name: resource?.subject_name,
      });
      toast.success('Logged in successfully!');
      setIsLoginModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Login failed.');
    }
  };

  return (
    <>
      {isLoginModalOpen && (
        <LoginDialog
          isOpen={isLoginModalOpen}
          onOpenChange={setIsLoginModalOpen}
          title="Unlock Full Features"
          description="By logging in, you can save resources, subscribe to courses and subjects, receive personalized reminders, and more!"
        >
          <div className="flex flex-col items-center space-y-4 p-4">
            <GoogleLogin
              onSuccess={handleGoogleLoginSuccessForModal}
              onError={() => toast.error('Google login failed.')}
              theme="outline"
              shape="rectangular"
            />
          </div>
        </LoginDialog>
      )}

      <div className="rounded-lg shadow">
        <h3 className="text-lg font-semibold text-white mb-4">Actions</h3>
        <div className="space-y-3">
          <Button
            onClick={handleSaveToggle}
            disabled={isSaving}
            variant="outline"
            className="w-full justify-start text-gray-200 hover:bg-stone-700 border-stone-600"
          >
            {currentIsSaved ? (
              <BookmarkSolidIcon className="w-5 h-5 mr-2 text-primary" />
            ) : (
              <BookmarkOutlineIcon className="w-5 h-5 mr-2" />
            )}
            {isSaving ? 'Saving...' : (currentIsSaved ? 'Unsave Resource' : 'Save Resource')}
          </Button>
          
          {canEdit && (
            <Button
              asChild
              variant="outline"
              className="w-full justify-start text-blue-400 hover:bg-stone-700 hover:text-blue-300 border-stone-600"
            >
              <Link href={`/admin-m/content/edit/${resource?.slug}`}>
                <Edit className="w-5 h-5 mr-2" />
                Edit Resource
              </Link>
            </Button>
          )}

          {/* {console.log(resource)} */}
          {resource?.privacy?.includes('download') && (
            <Button
              onClick={handleDownload}
              variant="outline"
              className="w-full justify-start text-gray-200 hover:bg-stone-700 border-stone-600"
            >
              <DownloadIconHero className="w-5 h-5 mr-2" />
              Download
            </Button>
          )}

          <Button
            onClick={handleShare}
            variant="outline"
            className="w-full justify-start text-gray-200 hover:bg-stone-700 border-stone-600"
          >
            <ShareIcon className="w-5 h-5 mr-2" />
            Share
          </Button>

          <OpenInAIButtons resource={resource} />
        </div>
      </div>
    </>
  );
}
