'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import LoginDialog from '@/components/Auth/LoginDialog';
import { GoogleLogin } from '@react-oauth/google';
import api from '@/lib/axiosInstance';
import toast from 'react-hot-toast';
import {
  BookOpen,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  FileText,
  Clock,
  Search,
  X,
} from 'lucide-react';

const FREE_TOPIC_PREVIEW_COUNT = 3;

function getDifficultyLabel(level) {
  if (level >= 4) return { text: 'Hard', cls: 'bg-red-500/15 text-red-300 border-red-500/30' };
  if (level >= 2) return { text: 'Medium', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
  return { text: 'Easy', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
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
    setActivePanel((prev) => (prev === panel ? null : panel));
  };

  const toggleTopic = (topicId) => {
    setExpandedTopics((prev) => ({ ...prev, [topicId]: !prev[topicId] }));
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
    <section className="mb-8">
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
      <div className="flex flex-wrap items-center gap-3">
        {hasSyllabus && (
          <button
            type="button"
            onClick={() => togglePanel('syllabus')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-all border ${
              activePanel === 'syllabus'
                ? 'bg-secondary text-primary-dark border-secondary shadow-md'
                : 'bg-stone-800 text-gray-100 border-stone-600 hover:border-secondary/60 hover:bg-stone-700'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>View Syllabus</span>
            {activePanel === 'syllabus' ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        )}

        {hasPyqAnalysis && (
          <button
            type="button"
            onClick={() => togglePanel('pyq')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-all border ${
              activePanel === 'pyq'
                ? 'bg-secondary text-primary-dark border-secondary shadow-md'
                : 'bg-stone-800 text-gray-100 border-stone-600 hover:border-secondary/60 hover:bg-stone-700'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>PYQ Analysis</span>
            <span
              className={`px-2 py-0.5 text-xs rounded-full ${
                activePanel === 'pyq'
                  ? 'bg-primary-dark/15 text-primary-dark'
                  : 'bg-primary/20 text-secondary'
              }`}
            >
              {sortedTopics.length} Topics
            </span>
            {activePanel === 'pyq' ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Syllabus Panel */}
      {activePanel === 'syllabus' && hasSyllabus && (
        <div className="mt-4 bg-stone-800/90 border border-stone-700 rounded-2xl p-5 md:p-6 shadow-xl">
          <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-stone-700">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-secondary" />
              <h2 className="text-xl font-semibold text-white">
                Syllabus — {subject.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-stone-700 transition"
              aria-label="Close syllabus"
            >
              <X className="w-5 h-5" />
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
              <div className="relative -mt-20 pt-24 pb-2 bg-gradient-to-t from-stone-900 via-stone-900/95 to-transparent flex flex-col items-center text-center rounded-b-xl">
                <div className="inline-flex items-center gap-2 text-secondary text-sm font-semibold mb-1.5">
                  <Lock className="w-4 h-4" />
                  <span>Full Syllabus Locked</span>
                </div>
                <p className="text-gray-300 text-sm mb-4 max-w-md">
                  Sign in for free to view the complete unit-wise syllabus for {subject.name}.
                </p>
                <button
                  type="button"
                  onClick={() => setIsLoginModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-secondary text-primary-dark font-semibold text-sm hover:opacity-90 transition shadow-lg"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Login to View Full Syllabus</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PYQ Analysis Panel */}
      {activePanel === 'pyq' && hasPyqAnalysis && (
        <div className="mt-4 bg-stone-800/90 border border-stone-700 rounded-2xl p-5 md:p-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-stone-700">
            <div>
              <div className="flex items-center gap-2.5">
                <BarChart3 className="w-5 h-5 text-secondary" />
                <h2 className="text-xl font-semibold text-white">
                  PYQ Topic Analysis (Priority Order)
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-gray-400 mt-1">
                Topics ranked by real previous year question frequency and marks weightage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="self-end sm:self-auto p-1.5 rounded-full text-gray-400 hover:text-white hover:bg-stone-700 transition"
              aria-label="Close PYQ analysis"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
            <div className="bg-stone-900/80 border border-stone-700 rounded-xl p-3.5">
              <p className="text-xs text-gray-400 uppercase tracking-wide">Topics Analyzed</p>
              <p className="text-2xl font-bold text-white mt-0.5">{sortedTopics.length}</p>
            </div>
            <div className="bg-stone-900/80 border border-stone-700 rounded-xl p-3.5">
              <p className="text-xs text-gray-400 uppercase tracking-wide">Questions Mapped</p>
              <p className="text-2xl font-bold text-secondary mt-0.5">{totalMappedQuestions}</p>
            </div>
            <div className="bg-stone-900/80 border border-stone-700 rounded-xl p-3.5">
              <p className="text-xs text-gray-400 uppercase tracking-wide">#1 Highest Priority</p>
              <p className="text-sm font-semibold text-white mt-1 truncate" title={sortedTopics[0]?.name}>
                {sortedTopics[0]?.name}
              </p>
            </div>
          </div>

          {/* Search bar (when logged in) */}
          {isAuthenticated && (
            <div className="relative mb-4 max-w-md">
              <input
                type="search"
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Search topic or past question..."
                className="w-full pl-10 pr-4 py-2 text-sm rounded-full bg-stone-900 border border-stone-600 text-gray-100 placeholder-gray-400 focus:outline-none focus:border-secondary"
              />
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-2.5" />
            </div>
          )}

          {/* Priority Topics List */}
          <div className="space-y-3">
            {visibleTopics.map((topic, idx) => {
              const rank = sortedTopics.findIndex((t) => t.id === topic.id) + 1;
              const isExpanded = Boolean(expandedTopics[topic.id]);
              const qCount = topic.pyq_frequency || topic.questions?.length || 0;
              const pct = Math.min(100, Math.round(((Number(topic.priority) || 0) / maxPriority) * 100));
              const diff = getDifficultyLabel(topic.difficulty);
              const questionsList = topic.questions || [];

              return (
                <div
                  key={topic.id}
                  className="bg-stone-900/75 border border-stone-700/90 rounded-xl overflow-hidden transition hover:border-stone-600"
                >
                  <button
                    type="button"
                    onClick={() => toggleTopic(topic.id)}
                    className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold ${
                          rank <= 3
                            ? 'bg-secondary text-primary-dark'
                            : 'bg-stone-800 text-gray-300 border border-stone-600'
                        }`}
                      >
                        #{rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-white">{topic.name}</h3>
                          {rank <= 3 && (
                            <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded-full bg-secondary/20 text-secondary border border-secondary/30">
                              High Priority
                            </span>
                          )}
                          <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${diff.cls}`}>
                            {diff.text}
                          </span>
                        </div>
                        <div className="mt-2 w-full max-w-xs h-1.5 bg-stone-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-primary to-secondary rounded-full"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center flex-wrap gap-2 sm:gap-3 pl-11 sm:pl-0 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-stone-800 text-white border border-stone-700">
                        <FileText className="w-3.5 h-3.5 text-secondary" />
                        {qCount} {qCount === 1 ? 'Question' : 'Questions'}
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-stone-800 text-gray-300 border border-stone-700">
                        Marks Wt: {topic.marks_weight}
                      </span>
                      {topic.estimated_time && (
                        <span className="hidden md:inline-flex items-center gap-1 text-xs text-gray-400">
                          <Clock className="w-3.5 h-3.5" />
                          {topic.estimated_time}h
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-1 border-t border-stone-800 bg-stone-950/40">
                      {questionsList.length > 0 ? (
                        <ul className="space-y-2.5 mt-2">
                          {(isAuthenticated ? questionsList : questionsList.slice(0, 2)).map((q) => (
                            <li
                              key={q.id}
                              className="p-3 rounded-lg bg-stone-900 border border-stone-800 text-sm text-gray-200 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                            >
                              <p className="leading-relaxed">{q.question_text}</p>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${
                                    q.marks_type === 'long'
                                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                  }`}
                                >
                                  {q.marks_type_display || q.marks_type} · Wt {q.weight}
                                </span>
                                {q.resource?.slug && (
                                  <Link
                                    href={getResourceHref(q.resource.slug)}
                                    className="text-xs text-secondary hover:underline whitespace-nowrap"
                                  >
                                    View Paper →
                                  </Link>
                                )}
                              </div>
                            </li>
                          ))}
                          {!isAuthenticated && questionsList.length > 2 && (
                            <li className="text-xs text-gray-400 pt-1">
                              +{questionsList.length - 2} more question(s) in this topic —{' '}
                              <button
                                type="button"
                                onClick={() => setIsLoginModalOpen(true)}
                                className="text-secondary hover:underline font-medium"
                              >
                                login to view all
                              </button>
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="text-xs text-gray-400 py-2">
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
            <div className="relative mt-4">
              <div className="space-y-3 blur-sm opacity-45 pointer-events-none select-none" aria-hidden="true">
                {filteredTopics
                  .slice(FREE_TOPIC_PREVIEW_COUNT, FREE_TOPIC_PREVIEW_COUNT + 2)
                  .map((topic, idx) => (
                    <div
                      key={topic.id}
                      className="bg-stone-900/75 border border-stone-700 rounded-xl p-4 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold bg-stone-800 text-gray-300">
                          #{FREE_TOPIC_PREVIEW_COUNT + idx + 1}
                        </span>
                        <span className="text-base font-semibold text-white">{topic.name}</span>
                      </div>
                      <span className="text-xs text-gray-300">
                        {topic.pyq_frequency || 0} Questions · Wt {topic.marks_weight}
                      </span>
                    </div>
                  ))}
              </div>

              <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-900/75 backdrop-blur-[2px] rounded-xl p-5 text-center border border-stone-700">
                <div className="inline-flex items-center gap-2 text-secondary text-sm font-semibold mb-1.5">
                  <Lock className="w-4 h-4" />
                  <span>+{lockedTopicsCount} More Priority Topics Locked</span>
                </div>
                <p className="text-gray-300 text-sm mb-4 max-w-md">
                  Sign in for free to unlock all {sortedTopics.length} priority-ranked topics, full question bank ({totalMappedQuestions} questions), and search.
                </p>
                <button
                  type="button"
                  onClick={() => setIsLoginModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-secondary text-primary-dark font-semibold text-sm hover:opacity-90 transition shadow-lg"
                >
                  <Sparkles className="w-4 h-4" />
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
