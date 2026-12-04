'use client';

import { useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import LoginDialog from '@/components/Auth/LoginDialog';
import { GoogleLogin } from '@react-oauth/google';
import api from '@/lib/axiosInstance';
import toast from 'react-hot-toast';
import { GA_EVENTS, trackGAEvent } from '@/lib/gaEvents';
import {
  BookOpen,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  Search,
  X,
} from 'lucide-react';

const FREE_TOPIC_PREVIEW_COUNT = 3;

function getDifficultyLabel(level) {
  if (level >= 4) return { text: 'Hard', cls: 'text-red-300' };
  if (level >= 2) return { text: 'Medium', cls: 'text-amber-300' };
  return { text: 'Easy', cls: 'text-emerald-300' };
}

export default function SubjectInsightsSection({
  subject,
  pyqAnalysis = [],
  courseSlug = null,
  streamSlug = null,
  yearSlug = null,
}) {
  const { isAuthenticated, login: setAuthState } = useAuth();
  const [activePanel, setActivePanel] = useState(null); // null | 'syllabus' | 'pyq'
  const [expandedTopics, setExpandedTopics] = useState({});
  const [topicSearch, setTopicSearch] = useState('');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const loginTriggerRef = useRef('pyq_analysis_gate');

  const hasSyllabus = Boolean(subject?.syllabus_text && subject.syllabus_text.trim());
  const hasPyqAnalysis = Array.isArray(pyqAnalysis) && pyqAnalysis.length > 0;

  const sortedTopics = useMemo(() => {
    if (!hasPyqAnalysis) return [];
    return [...pyqAnalysis].sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }, [pyqAnalysis, hasPyqAnalysis]);

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return sortedTopics;
    return sortedTopics.filter(
      (t) =>
        t.name?.toLowerCase().includes(q) ||
        (t.questions || []).some((m) => m.question_text?.toLowerCase().includes(q))
    );
  }, [sortedTopics, topicSearch]);

  const totalMappedQuestions = useMemo(() => {
    return sortedTopics.reduce((sum, t) => sum + (t.pyq_frequency || t.questions?.length || 0), 0);
  }, [sortedTopics]);

  const maxPriority = useMemo(() => {
    return sortedTopics.reduce((mx, t) => Math.max(mx, Number(t.priority) || 0), 1);
  }, [sortedTopics]);

  if (!hasSyllabus && !hasPyqAnalysis) {
    return null;
  }

  const togglePanel = (panel) => {
    setActivePanel((prev) => {
      const next = prev === panel ? null : panel;
      if (next === 'syllabus') {
        trackGAEvent(GA_EVENTS.VIEW_SYLLABUS, {
          subject_slug: subject?.slug,
          subject_name: subject?.name,
          is_authenticated: isAuthenticated,
        });
      } else if (next === 'pyq') {
        trackGAEvent(GA_EVENTS.VIEW_PYQ_ANALYSIS, {
          subject_slug: subject?.slug,
          subject_name: subject?.name,
          topics_count: sortedTopics.length,
          is_authenticated: isAuthenticated,
        });
      }
      return next;
    });
  };

  const toggleTopic = (topic) => {
    const topicId = topic.id;
    setExpandedTopics((prev) => {
      const nextExpanded = !prev[topicId];
      if (nextExpanded) {
        trackGAEvent(GA_EVENTS.PYQ_TOPIC_EXPAND, {
          subject_slug: subject?.slug,
          subject_name: subject?.name,
          topic_name: topic.name,
          is_authenticated: isAuthenticated,
        });
      }
      return { ...prev, [topicId]: nextExpanded };
    });
  };

  const openLoginGate = (source) => {
    loginTriggerRef.current = source;
    trackGAEvent(GA_EVENTS.LOGIN_PROMPT_OPEN, {
      login_source: source,
      subject_slug: subject?.slug,
      subject_name: subject?.name,
    });
    setIsLoginModalOpen(true);
  };

  const getResourceHref = (resSlug) => {
    if (!resSlug) return '#';
    if (courseSlug && streamSlug && yearSlug && subject?.slug) {
      return `/${courseSlug}/${streamSlug}/${yearSlug}/${subject.slug}/${resSlug}`;
    }
    return `/resources/${resSlug}`;
  };

  const handleGoogleLoginSuccess = async (credentialResponse) => {
    try {
      const idToken = credentialResponse.credential;
      if (!idToken) {
        toast.error('Google login failed: No ID token received.');
        return;
      }
      const backendResponse = await api.post('/auth/google/', { id_token: idToken });
      const { user: loggedInUser, access, refresh } = backendResponse.data;
      await setAuthState(loggedInUser, access, refresh);
      trackGAEvent(GA_EVENTS.LOGIN_SUCCESS, {
        login_source: loginTriggerRef.current,
        subject_slug: subject?.slug,
        subject_name: subject?.name,
      });
      toast.success('Logged in! Full Syllabus & PYQ Analysis unlocked.');
      setIsLoginModalOpen(false);
    } catch (error) {
      console.error('Login failed:', error);
      const errorMessage =
        error.response?.data?.detail || error.response?.data?.error || 'Login failed. Please try again.';
      toast.error(errorMessage);
    }
  };

  const visibleTopics = isAuthenticated
    ? filteredTopics
    : filteredTopics.slice(0, FREE_TOPIC_PREVIEW_COUNT);
  const lockedTopicsCount = isAuthenticated
    ? 0
    : Math.max(0, filteredTopics.length - FREE_TOPIC_PREVIEW_COUNT);

  return (
    <section className="mb-6 sm:mb-8">
      {isLoginModalOpen && (
        <LoginDialog
          isOpen={isLoginModalOpen}
          onOpenChange={setIsLoginModalOpen}
          title="Unlock Full PYQ Analysis"
          description="Sign in for free to access all priority-ranked topics, past exam questions, and the complete syllabus."
        >
          <div className="flex flex-col items-center space-y-4 p-4">
            <GoogleLogin
              onSuccess={handleGoogleLoginSuccess}
              onError={() => toast.error('Google login failed. Please try again.')}
              theme="outline"
              shape="rectangular"
            />
            <p className="text-xs text-gray-400 text-center">
              100% free access to all GyanAangan study insights, PYQ priority topics, and notes.
            </p>
          </div>
        </LoginDialog>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {hasSyllabus && (
          <button
            type="button"
            onClick={() => togglePanel('syllabus')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all border cursor-pointer ${
              activePanel === 'syllabus'
                ? 'bg-secondary text-primary-dark border-secondary shadow-md'
                : 'bg-stone-800 text-gray-100 border-stone-600 hover:border-secondary/60 hover:bg-stone-700'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>View Syllabus</span>
            {activePanel === 'syllabus' ? (
              <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
        )}

        {hasPyqAnalysis && (
          <button
            type="button"
            onClick={() => togglePanel('pyq')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-all border cursor-pointer ${
              activePanel === 'pyq'
                ? 'bg-secondary text-primary-dark border-secondary shadow-md'
                : 'bg-stone-800 text-gray-100 border-stone-600 hover:border-secondary/60 hover:bg-stone-700'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>PYQ Analysis</span>
            <span
              className={`px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs rounded-full ${
                activePanel === 'pyq'
                  ? 'bg-primary-dark/15 text-primary-dark'
                  : 'bg-primary/20 text-secondary'
              }`}
            >
              {sortedTopics.length} Topics
            </span>
            {activePanel === 'pyq' ? (
              <ChevronUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
        )}
      </div>

      {/* Syllabus Panel */}
      {activePanel === 'syllabus' && hasSyllabus && (
        <div className="mt-3 sm:mt-4 bg-stone-800/90 border border-stone-700 rounded-xl sm:rounded-2xl p-3 sm:p-5 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-stone-700/80">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-secondary shrink-0" />
              <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                Syllabus — {subject.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 rounded-full text-gray-400 hover:text-white hover:bg-stone-700 transition shrink-0"
              aria-label="Close syllabus"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          <div className="relative">
            <div
              className={`prose prose-invert prose-sm sm:prose-base max-w-none text-gray-200 leading-relaxed [&_h1]:text-white [&_h2]:text-secondary [&_h3]:text-secondary [&_strong]:text-white ${
                !isAuthenticated ? 'max-h-56 overflow-hidden select-none' : ''
              }`}
              dangerouslySetInnerHTML={{ __html: subject.syllabus_text }}
            />

            {!isAuthenticated && (
              <div className="relative -mt-20 pt-24 pb-2 bg-gradient-to-t from-stone-900 via-stone-900/95 to-transparent flex flex-col items-center text-center rounded-b-xl px-3">
                <div className="inline-flex items-center gap-1.5 text-secondary text-xs sm:text-sm font-semibold mb-1">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Full Syllabus Locked</span>
                </div>
                <p className="text-gray-300 text-xs sm:text-sm mb-3 max-w-md">
                  Sign in for free to view the complete unit-wise syllabus for {subject.name}.
                </p>
                <button
                  type="button"
                  onClick={() => openLoginGate('syllabus_gate')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary text-primary-dark font-semibold text-xs sm:text-sm hover:opacity-90 transition shadow-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Login to View Full Syllabus</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PYQ Analysis Panel */}
      {activePanel === 'pyq' && hasPyqAnalysis && (
        <div className="mt-3 sm:mt-4 bg-stone-800/90 border border-stone-700 rounded-xl sm:rounded-2xl p-3 sm:p-5 shadow-xl">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 mb-3 pb-2.5 sm:mb-4 sm:pb-3 border-b border-stone-700/80">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-secondary shrink-0" />
                <h2 className="text-base sm:text-lg font-semibold text-white leading-tight">
                  PYQ Topic Analysis
                </h2>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Ranked by real exam frequency &amp; marks weightage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 rounded-full text-gray-400 hover:text-white hover:bg-stone-700 transition shrink-0"
              aria-label="Close PYQ analysis"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Compact 3-Column Summary Strip */}
          <div className="grid grid-cols-3 divide-x divide-stone-700/80 bg-stone-900/80 border border-stone-700/80 rounded-xl mb-3 sm:mb-4">
            <div className="px-2.5 py-2 sm:px-4 sm:py-2.5 min-w-0">
              <p className="text-[10px] sm:text-xs text-gray-400 uppercase tracking-wide truncate">
                Topics
              </p>
              <p className="text-base sm:text-xl font-bold text-white leading-tight mt-0.5">
                {sortedTopics.length}
              </p>
            </div>
            <div className="px-2.5 py-2 sm:px-4 sm:py-2.5 min-w-0">
              <p className="text-[10px] sm:text-xs text-gray-400 uppercase tracking-wide truncate">
                Questions
              </p>
              <p className="text-base sm:text-xl font-bold text-secondary leading-tight mt-0.5">
                {totalMappedQuestions}
              </p>
            </div>
            <div className="px-2.5 py-2 sm:px-4 sm:py-2.5 min-w-0">
              <p className="text-[10px] sm:text-xs text-gray-400 uppercase tracking-wide truncate">
                #1 Priority
              </p>
              <p
                className="text-xs sm:text-sm font-semibold text-white leading-tight mt-1 truncate"
                title={sortedTopics[0]?.name}
              >
                {sortedTopics[0]?.name}
              </p>
            </div>
          </div>

          {/* Search bar (when logged in) */}
          {isAuthenticated && (
            <div className="relative mb-3 w-full sm:max-w-md">
              <input
                type="search"
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Search topic or past question..."
                className="w-full pl-9 pr-3 py-1.5 sm:py-2 text-xs sm:text-sm rounded-lg sm:rounded-full bg-stone-900 border border-stone-600/80 text-gray-100 placeholder-gray-400 focus:outline-none focus:border-secondary"
              />
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-400 absolute left-3 top-2 sm:top-2.5" />
            </div>
          )}

          {/* Priority Topics List */}
          <div className="space-y-2 sm:space-y-2.5">
            {visibleTopics.map((topic) => {
              const rank = sortedTopics.findIndex((t) => t.id === topic.id) + 1;
              const isExpanded = Boolean(expandedTopics[topic.id]);
              const qCount = topic.pyq_frequency || topic.questions?.length || 0;
              const pct = Math.min(100, Math.round(((Number(topic.priority) || 0) / maxPriority) * 100));
              const diff = getDifficultyLabel(topic.difficulty);
              const questionsList = topic.questions || [];

              return (
                <div
                  key={topic.id}
                  className="bg-stone-900/75 border border-stone-700/80 rounded-xl overflow-hidden transition hover:border-stone-600"
                >
                  <button
                    type="button"
                    onClick={() => toggleTopic(topic)}
                    className="w-full text-left px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col gap-2 cursor-pointer"
                  >
                    {/* Top Row: Rank + Name + Question Count + Chevron */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`shrink-0 inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full text-[11px] sm:text-xs font-bold ${
                            rank <= 3
                              ? 'bg-secondary text-primary-dark'
                              : 'bg-stone-800 text-gray-300 border border-stone-600'
                          }`}
                        >
                          #{rank}
                        </span>
                        <h3 className="text-sm sm:text-base font-semibold text-white leading-snug truncate">
                          {topic.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-stone-800 text-gray-100 border border-stone-700 whitespace-nowrap">
                          {qCount} {qCount === 1 ? 'Q' : 'Qs'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-gray-400" />
                        )}
                      </div>
                    </div>

                    {/* Second Row: Slim Priority Bar + Compact Inline Meta */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-8 sm:pl-9">
                      <div className="w-24 sm:w-36 h-1.5 bg-stone-800 rounded-full overflow-hidden shrink-0">
                        <div
                          className="h-full bg-gradient-to-r from-primary to-secondary rounded-full"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-gray-400">
                        {rank <= 3 && (
                          <span className="font-semibold text-secondary">High Priority</span>
                        )}
                        <span className={diff.cls}>{diff.text}</span>
                        <span>Wt {topic.marks_weight}</span>
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-stone-800 bg-stone-950/45">
                      {questionsList.length > 0 ? (
                        <ul className="divide-y divide-stone-800/80">
                          {(isAuthenticated ? questionsList : questionsList.slice(0, 2)).map((q) => (
                            <li key={q.id} className="px-3 py-2.5 sm:px-4 sm:py-3">
                              <p className="text-[13px] sm:text-sm text-gray-200 leading-relaxed">
                                {q.question_text}
                              </p>
                              <div className="mt-2 flex items-center justify-between gap-2">
                                <span
                                  className={`px-2 py-0.5 text-[10px] sm:text-[11px] font-medium rounded-full border ${
                                    q.marks_type === 'long'
                                      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                      : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                  }`}
                                >
                                  {q.marks_type_display || q.marks_type} · Wt {q.weight}
                                </span>
                                {q.resource?.slug && (
                                  <Link
                                    href={getResourceHref(q.resource.slug)}
                                    className="text-xs font-medium text-secondary hover:underline whitespace-nowrap"
                                  >
                                    View Paper →
                                  </Link>
                                )}
                              </div>
                            </li>
                          ))}
                          {!isAuthenticated && questionsList.length > 2 && (
                            <li className="px-3 py-2 sm:px-4 text-xs text-gray-400">
                              +{questionsList.length - 2} more question(s) —{' '}
                              <button
                                type="button"
                                onClick={() => openLoginGate('pyq_analysis_gate')}
                                className="text-secondary hover:underline font-medium cursor-pointer"
                              >
                                login to view all
                              </button>
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="px-3 py-2.5 sm:px-4 text-xs text-gray-400">
                          Covered in syllabus — no mapped PYQ questions yet.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Blurred Preview + Login Gate for Unauthenticated Users */}
          {!isAuthenticated && lockedTopicsCount > 0 && (
            <div className="relative mt-3">
              <div className="space-y-2 blur-sm opacity-45 pointer-events-none select-none" aria-hidden="true">
                {filteredTopics
                  .slice(FREE_TOPIC_PREVIEW_COUNT, FREE_TOPIC_PREVIEW_COUNT + 2)
                  .map((topic, idx) => (
                    <div
                      key={topic.id}
                      className="bg-stone-900/75 border border-stone-700 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold bg-stone-800 text-gray-300 shrink-0">
                          #{FREE_TOPIC_PREVIEW_COUNT + idx + 1}
                        </span>
                        <span className="text-sm font-semibold text-white truncate">{topic.name}</span>
                      </div>
                      <span className="text-xs text-gray-300 shrink-0">
                        {topic.pyq_frequency || 0} Qs · Wt {topic.marks_weight}
                      </span>
                    </div>
                  ))}
              </div>

              <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-900/80 backdrop-blur-[2px] rounded-xl p-4 text-center border border-stone-700">
                <div className="inline-flex items-center gap-1.5 text-secondary text-xs sm:text-sm font-semibold mb-1">
                  <Lock className="w-3.5 h-3.5" />
                  <span>+{lockedTopicsCount} More Priority Topics Locked</span>
                </div>
                <p className="text-gray-300 text-xs sm:text-sm mb-3 max-w-md">
                  Sign in for free to unlock all {sortedTopics.length} priority-ranked topics &amp; {totalMappedQuestions} past questions.
                </p>
                <button
                  type="button"
                  onClick={() => openLoginGate('pyq_analysis_gate')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary text-primary-dark font-semibold text-xs sm:text-sm hover:opacity-90 transition shadow-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Login to Unlock Full PYQ Analysis</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
