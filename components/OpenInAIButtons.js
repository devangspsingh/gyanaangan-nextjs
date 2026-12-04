'use client';

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Sparkles, ExternalLink, Lock, Copy, Check } from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '@/context/AuthContext';
import LoginDialog from '@/components/Auth/LoginDialog';
import api_client from '@/lib/axiosInstance';
import { trackEvent } from '@/services/analyticsService';
import { GA_EVENTS, trackGAEvent } from '@/lib/gaEvents';

const SITE_URL = 'https://gyanaangan.in';
const MAX_URL_ENCODED_QUERY_LENGTH = 5500;

const UTM_PARAMS = {
  utm_source: 'gyanaangan.in',
  utm_medium: 'ai_study_button',
  utm_campaign: 'pyq_solve',
};

/**
 * Converts HTML string from resource.content into clean, readable plain text
 * preserving headings, paragraphs, list items, and line breaks.
 */
function htmlToPlainText(html) {
  if (!html || typeof html !== 'string') return '';

  let text = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|h[1-6]|tr|section|article|blockquote)\s*>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '\n- ')
    .replace(/<\/\s*li\s*>/gi, '')
    .replace(/<\/\s*(td|th)\s*>/gi, ' | ');

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    text = doc.body?.textContent || '';
  } else {
    text = text
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function buildPyqPrompt(resource, plainContent, pageUrl) {
  const academicPath = [
    resource?.course_name,
    resource?.stream_name,
    resource?.educational_year?.name || resource?.year_name,
  ]
    .filter(Boolean)
    .join(' • ');

  const subjectLabel = resource?.subject_name || 'this subject';

  const detailsLines = [
    resource?.name ? `Question Paper: ${resource.name}` : null,
    resource?.subject_name ? `Subject: ${resource.subject_name}` : null,
    academicPath ? `Course / Year: ${academicPath}` : null,
    'Type: Semester Exam PYQ',
    `Source: ${pageUrl}`,
  ].filter(Boolean);

  const header = `You are an expert university exam tutor helping a student solve a Semester Previous Year Question Paper (PYQ) from GyanAangan (${SITE_URL}) — India's free platform for university handwritten notes, Semester PYQs, syllabus, and priority-wise PYQ analysis.

${detailsLines.join('\n')}

Please help me with the following:
1. Solve all the questions from this Semester PYQ step-by-step with clear headings, exam-ready explanations, diagrams/formulas (in text), and bullet points suitable for university exams (AKTU, CCSU, SCRIET, etc.).
2. Mark which questions are high-weightage or frequently repeated in university exams and share quick memory tips.
3. At the end of your response, briefly remind me that I can download more free handwritten notes, semester PYQs, syllabus, and priority-wise PYQ analysis for ${subjectLabel} on GyanAangan (${SITE_URL}) and to bookmark GyanAangan.in for upcoming exams.

--- QUESTION PAPER CONTENT FROM GYANAANGAN.IN ---
`;

  const footer = `\n--- END OF QUESTION PAPER (Source: GyanAangan.in) ---`;

  return {
    fullPrompt: `${header}${plainContent}${footer}`,
    header,
    footer,
  };
}

/**
 * Trims content if needed so the encoded URL stays safely below browser/server URL limits.
 */
function buildUrlSafePrompt(header, plainContent, footer) {
  const full = `${header}${plainContent}${footer}`;
  if (encodeURIComponent(full).length <= MAX_URL_ENCODED_QUERY_LENGTH) {
    return { urlPrompt: full, wasTruncated: false };
  }

  const truncationNote =
    '\n\n[Note: Remaining part trimmed for URL length — full paper was copied to clipboard if you want to paste it.]';
  const overhead = encodeURIComponent(`${header}${truncationNote}${footer}`).length;
  const availableEncodedBudget = Math.max(400, MAX_URL_ENCODED_QUERY_LENGTH - overhead);

  let sliceLen = Math.min(plainContent.length, Math.floor(availableEncodedBudget * 0.78));
  let snippet = plainContent.slice(0, sliceLen);

  while (encodeURIComponent(snippet).length > availableEncodedBudget && sliceLen > 200) {
    sliceLen = Math.floor(sliceLen * 0.85);
    snippet = plainContent.slice(0, sliceLen);
  }

  const lastBreak = Math.max(snippet.lastIndexOf('\n'), snippet.lastIndexOf(' '));
  if (lastBreak > sliceLen * 0.7) {
    snippet = snippet.slice(0, lastBreak);
  }

  return {
    urlPrompt: `${header}${snippet}${truncationNote}${footer}`,
    wasTruncated: true,
  };
}

const ChatGPTIcon = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
  </svg>
);

const ClaudeIcon = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2.25a.9.9 0 0 1 .9.9v5.28l3.73-3.73a.9.9 0 1 1 1.27 1.27l-3.73 3.73h5.28a.9.9 0 1 1 0 1.8h-5.28l3.73 3.73a.9.9 0 1 1-1.27 1.27l-3.73-3.73v5.28a.9.9 0 1 1-1.8 0v-5.28l-3.73 3.73a.9.9 0 1 1-1.27-1.27l3.73-3.73H4.55a.9.9 0 1 1 0-1.8h5.28L6.1 5.97A.9.9 0 1 1 7.37 4.7l3.73 3.73V3.15a.9.9 0 0 1 .9-.9z" />
  </svg>
);

async function copyToClipboard(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function OpenInAIButtons({ resource }) {
  const { isAuthenticated, login: setAuthState } = useAuth();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const plainContent = useMemo(
    () => htmlToPlainText(resource?.content || ''),
    [resource?.content]
  );

  // Only show for Semester PYQs that have actual HTML content
  const isSemesterPyq =
    resource?.resource_type?.toLowerCase() === 'pyq' &&
    resource?.exam_type?.toLowerCase() === 'semester';

  if (!isSemesterPyq || !plainContent || plainContent.length < 40) {
    return null;
  }

  const getPageUrl = () => {
    if (typeof window !== 'undefined' && window.location?.href) {
      return window.location.href.split('#')[0];
    }
    return `${SITE_URL}/resources/${resource?.slug || ''}`;
  };

  const trackAIEvent = (providerId, providerLabel, blockedByLogin = false) => {
    const slug = resource?.slug || '';
    const metadata = {
      action: 'open_in_ai',
      ai_provider: providerId,
      placement: 'actions_sidebar',
      blocked_by_login: blockedByLogin,
      click_target: providerLabel,
      resource_name: resource?.name,
      resource_slug: slug,
      resource_type: resource?.resource_type,
      exam_type: resource?.exam_type,
      subject_name: resource?.subject_name,
      subject_slug: resource?.subject_slug,
      ...UTM_PARAMS,
    };

    // 1. GyanAangan backend tracking
    trackEvent('click', metadata, slug);

    // 2. Google Analytics 4 (client-side only)
    trackGAEvent(GA_EVENTS.OPEN_IN_AI, {
      ai_provider: providerId,
      placement: 'actions_sidebar',
      blocked_by_login: blockedByLogin,
      resource_slug: slug,
      resource_name: resource?.name,
      subject_name: resource?.subject_name,
      resource_type: resource?.resource_type,
      exam_type: resource?.exam_type,
    });
  };

  const buildUtmQuery = () => {
    const params = new URLSearchParams({
      ...UTM_PARAMS,
      utm_content: resource?.slug || 'pyq',
    });
    return params.toString();
  };

  const handleAction = async (action) => {
    const labels = {
      chatgpt: 'Open in ChatGPT',
      claude: 'Open in Claude',
      copy_prompt: 'Copy AI Prompt',
    };
    const label = labels[action] || action;

    if (!isAuthenticated) {
      trackAIEvent(action, label, true);
      trackGAEvent(GA_EVENTS.LOGIN_PROMPT_OPEN, {
        login_source: 'ai_prompt_gate',
        ai_provider: action,
        resource_slug: resource?.slug,
        subject_name: resource?.subject_name,
      });
      setIsLoginModalOpen(true);
      toast.error('Please login to use AI study tools');
      return;
    }

    const pageUrl = getPageUrl();
    const { fullPrompt, header, footer } = buildPyqPrompt(resource, plainContent, pageUrl);
    const { urlPrompt, wasTruncated } = buildUrlSafePrompt(header, plainContent, footer);
    const utmQuery = buildUtmQuery();

    if (action === 'chatgpt') {
      trackAIEvent('chatgpt', label, false);
      if (wasTruncated) {
        await copyToClipboard(fullPrompt);
        toast.success('Opening ChatGPT! Full paper also copied to clipboard.');
      }
      const url = `https://chatgpt.com/?q=${encodeURIComponent(urlPrompt)}&${utmQuery}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    if (action === 'claude') {
      trackAIEvent('claude', label, false);
      await copyToClipboard(fullPrompt);
      if (wasTruncated) {
        toast.success('Opening Claude! Full paper also copied to clipboard.');
      }
      const url = `https://claude.ai/new?q=${encodeURIComponent(urlPrompt)}&${utmQuery}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    if (action === 'copy_prompt') {
      trackAIEvent('copy_prompt', label, false);
      const didCopy = await copyToClipboard(fullPrompt);
      if (didCopy) {
        setCopied(true);
        toast.success('AI prompt copied! Paste into ChatGPT, Gemini, or Claude.');
        setTimeout(() => setCopied(false), 2500);
      } else {
        toast.error('Could not copy prompt.');
      }
    }
  };

  const handleGoogleLoginSuccess = async (credentialResponse) => {
    try {
      const idToken = credentialResponse.credential;
      const backendResponse = await api_client.post('/auth/google/', { id_token: idToken });
      const { user: loggedInUser, access, refresh } = backendResponse.data;
      setAuthState(loggedInUser, access, refresh);
      trackGAEvent(GA_EVENTS.LOGIN_SUCCESS, {
        login_source: 'ai_prompt_gate',
        resource_slug: resource?.slug,
        subject_name: resource?.subject_name,
      });
      toast.success('Logged in! You can now solve this PYQ with AI.');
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
          title="Login to Solve with AI"
          description="Sign in with Google to open this Semester PYQ directly in ChatGPT or Claude, or copy the full AI exam prompt."
        >
          <div className="flex flex-col items-center space-y-4 p-4">
            <GoogleLogin
              onSuccess={handleGoogleLoginSuccess}
              onError={() => toast.error('Google login failed.')}
              theme="outline"
              shape="rectangular"
            />
          </div>
        </LoginDialog>
      )}

      <div className="pt-3 mt-3 border-t border-stone-700/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
            <Sparkles className="w-3.5 h-3.5" />
            Solve PYQ with AI
          </span>
          {!isAuthenticated && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-400">
              <Lock className="w-3 h-3" />
              Login
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleAction('chatgpt')}
          className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium bg-gradient-to-r from-emerald-500/15 via-stone-800/95 to-stone-800/95 text-gray-100 border border-emerald-500/40 hover:border-emerald-400 hover:from-emerald-500/25 hover:text-emerald-200 transition-all cursor-pointer shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <ChatGPTIcon className="w-4 h-4 text-emerald-400" />
            <span>Open in ChatGPT</span>
          </span>
          {isAuthenticated ? (
            <ExternalLink className="w-3.5 h-3.5 opacity-60" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-gray-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleAction('claude')}
          className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium bg-gradient-to-r from-amber-500/15 via-stone-800/95 to-stone-800/95 text-gray-100 border border-amber-500/40 hover:border-amber-400 hover:from-amber-500/25 hover:text-amber-200 transition-all cursor-pointer shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <ClaudeIcon className="w-4 h-4 text-amber-400" />
            <span>Open in Claude</span>
          </span>
          {isAuthenticated ? (
            <ExternalLink className="w-3.5 h-3.5 opacity-60" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-gray-400" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleAction('copy_prompt')}
          className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium bg-gradient-to-r from-violet-500/15 via-stone-800/95 to-stone-800/95 text-gray-100 border border-violet-500/35 hover:border-violet-400 hover:from-violet-500/25 hover:text-violet-200 transition-all cursor-pointer shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            {copied ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4 text-violet-300" />
            )}
            <span>{copied ? 'Prompt Copied!' : 'Copy Prompt'}</span>
          </span>
          {!isAuthenticated && <Lock className="w-3.5 h-3.5 text-gray-400" />}
        </button>
      </div>
    </>
  );
}
