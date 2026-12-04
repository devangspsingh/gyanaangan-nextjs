'use client';

import { sendGAEvent } from '@next/third-parties/google';

/**
 * Central registry of client-side Google Analytics 4 (GA4) custom events.
 * Keep all GA4 event names here so they are easy to audit, rename, or toggle.
 *
 * NOTE: Strictly client-side (GA4 only). Does NOT call Django backend tracking.
 */
export const GA_EVENTS = {
  // AI Study Tools
  OPEN_IN_AI: 'open_in_ai',

  // Resource Viewer & Actions
  VIEWER_FULLSCREEN: 'viewer_fullscreen',
  RESOURCE_DOWNLOAD: 'resource_download',
  RESOURCE_SAVE: 'resource_save',
  RESOURCE_SHARE: 'resource_share',

  // Subject Insights (Syllabus & PYQ Analysis)
  VIEW_SYLLABUS: 'view_syllabus',
  VIEW_PYQ_ANALYSIS: 'view_pyq_analysis',
  PYQ_TOPIC_EXPAND: 'pyq_topic_expand',

  // Auth / Login Funnel
  LOGIN_PROMPT_OPEN: 'login_prompt_open',
  LOGIN_SUCCESS: 'login_success',
};

/**
 * Sends a clean, client-only GA4 event without ever throwing or affecting server tracking.
 *
 * @param {string} eventName - One of GA_EVENTS
 * @param {Record<string, any>} [params={}] - Event parameters (null/undefined values are stripped)
 */
export function trackGAEvent(eventName, params = {}) {
  if (typeof window === 'undefined' || !eventName) return;
  if (process.env.NEXT_PUBLIC_DEV) return;

  try {
    const cleanParams = {};
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        cleanParams[key] = value;
      }
    }

    if (typeof sendGAEvent === 'function') {
      sendGAEvent('event', eventName, cleanParams);
    } else if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, cleanParams);
    }
  } catch {
    // Never break UI if GA4 is blocked by an ad-blocker or unavailable
  }
}
