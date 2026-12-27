import { API_BASE } from './config/api';
import React, { useState, useEffect, useLayoutEffect, Suspense, lazy, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, BookOpen, ScrollText, Map, TrendingUp, Play, Bell,
  User as UserIcon, LogOut, Zap, 
  Menu, X, ChevronLeft, Sun, Moon
} from 'lucide-react';
import { Logo } from './components/ui/Logo';
import { useAuthStore } from './stores/auth';
import { useAppStore } from './stores/appStore';
import PWAInstallBanner from './components/ui/PWAInstallBanner';
import { PwaUpdates, useDeferUpdate } from './components/ui/PwaUpdates';
import StudyPageLoader from './components/ui/StudyPageLoader';
import { AuthLayout } from './components/layout/AuthLayout';
import { Card } from './components/ui/Card';
import { normalizeUsername } from './utils/authForms';
import { signupRecoveryKey, hasPendingSignupRecovery, setPendingSignupRecovery } from './utils/signupRecovery';
import { Button } from './components/ui/Button';

const Dashboard = lazy(() => import('./views/dashboard/Dashboard'));
const LoginView = lazy(() => import('./views/auth/LoginView'));
import { RecoveryCard } from './components/ui/RecoveryCard';
const SecurityDialog = lazy(() => import('./views/dashboard/AccountSecurity').then(module => ({ default: module.SecurityDialog })));
const SignupView = lazy(() => import('./views/auth/SignupView'));
const ChapterView = lazy(() => import('./views/learning/ChapterView'));
const ChapterDetailView = lazy(() => import('./views/learning/ChapterDetailView'));
const QuizArena = lazy(() => import('./views/learning/QuizArena'));
const ProfileView = lazy(() => import('./views/dashboard/ProfileView'));
const AnalyticsView = lazy(() => import('./views/dashboard/AnalyticsView'));
const DesignSystemView = lazy(() => import('./views/internal/DesignSystemView'));
import { Sidebar } from './components/layout/Sidebar';
import { TopNavbar } from './components/layout/TopNavbar';
import { BackgroundPattern } from './components/layout/AuthLayout';

const routes = ['dashboard', 'profile', 'analytics', 'login', 'signup', 'recover-pin', 'chapterview', 'chapterdetail', 'quiz', 'design-system'] as const;
type Route = typeof routes[number];

function resolveRoute(requested: Route, signedIn: boolean): Route {
  if (requested === 'signup' || requested === 'recover-pin') return requested;
  if (!signedIn) return 'login';
  return requested === 'login' ? 'dashboard' : requested;
}

export default function App() {
  const { resumeStatus, logoutPending, offline, isLoading, restoreFailed, signOut } = useAuthStore();
  // Unmount all private routes, including dialogs and unsaved form state, before retrying logout.
  if (logoutPending) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg-app p-6 text-text-primary">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-black">Server sign-out pending</h1>
          <p role="status" className="text-text-secondary">
            This app is locked. {isLoading ? 'Finishing sign-out…' : offline
              ? 'Reconnect to finish signing out before anyone can sign in.'
              : 'The server has not confirmed sign-out. Retry before signing in again.'}
          </p>
          <Button onClick={() => void signOut()} isLoading={isLoading}>Retry</Button>
        </div>
      </main>
    );
  }
  return (
    <PwaUpdates blocked={isLoading || restoreFailed || offline || !!resumeStatus}>
      <AppRoutes />
      {(resumeStatus || (offline && !isLoading && !restoreFailed)) && <ResumeDialog />}
    </PwaUpdates>
  );
}

function ResumeDialog() {
  const { resumeStatus, checkResume, signOut, offline, user, restoreSession } = useAuthStore();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="resume-title" onCancel={event => event.preventDefault()}
      className="m-auto w-11/12 max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center text-text-primary backdrop:bg-bg-app">
      <h1 id="resume-title" aria-live="polite" className="text-xl font-black">
        {offline ? 'You’re offline' : resumeStatus === 'checking' ? 'Checking your session…' : 'Could not verify your session'}
      </h1>
      {(offline || resumeStatus === 'failed') && (
        <>
          <p role="alert" className="my-4 text-sm text-text-secondary">Your page is paused. Check your connection and try again.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => void (user ? checkResume() : restoreSession())}>Retry</Button>
            {user && <Button variant="ghost" onClick={() => void signOut()}>Sign Out</Button>}
          </div>
        </>
      )}
    </dialog>
  );
}

function AppRoutes() {
  const { user, isLoading, offline, restoreFailed, restoreSession, logout, signOut, fetchUser } = useAuthStore();
  const [requestedRoute, setCurrentRoute] = useState<Route>(() => {
    if (window.location.pathname === '/design-system') return 'design-system';
    return 'dashboard';
  });
  // Keep the intended route while AuthProvider validates the cookie, including retries.
  const validatingSession = isLoading || restoreFailed;
  const currentRoute = validatingSession ? requestedRoute : resolveRoute(requestedRoute, Boolean(user));
  const [isTransitioning, setIsTransitioning] = useState(false);
  const marker = user?.signupRecoveryKey;
  const pendingRecovery = !!marker && hasPendingSignupRecovery(marker);
  useDeferUpdate(isTransitioning || pendingRecovery || currentRoute === 'signup'
    || currentRoute === 'recover-pin' || currentRoute === 'quiz');
  const [loginUsername, setLoginUsername] = useState('');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [regeneratingFor, setRegeneratingFor] = useState('');
  const [, refreshSignupRecovery] = useState(0);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.storageArea === localStorage) refreshSignupRecovery(value => value + 1);
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  const previousRoute = useRef(currentRoute);

  useLayoutEffect(() => {
    if (isLoading || restoreFailed) {
      setIsTransitioning(false);
      return;
    }
    if (previousRoute.current === currentRoute) return;
    previousRoute.current = currentRoute;
    setIsTransitioning(true);
    const timer = window.setTimeout(() => setIsTransitioning(false), 450);
    return () => window.clearTimeout(timer);
  }, [currentRoute, isLoading, restoreFailed]);
  const { 
    theme, toggleTheme,
    selectedSubject, setSelectedSubject,
    selectedChapter, setSelectedChapter,
    chaptersCache, setChaptersCache, updateChapterInCache
  } = useAppStore();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState<any>(null);
  const [selectedNextTopic, setSelectedNextTopic] = useState<any>(null);
  const [quizSettings, setQuizSettings] = useState<{ difficulty?: 'easy'|'medium'|'hard'|'adaptive', type?: 'practice'|'assignment'|'mistakes', assignmentId?: number }>({});

  useEffect(() => {
    useAppStore.setState({ chaptersCache: {}, selectedChapter: null, selectedSubject: 'math' });
    setSelectedTopic(null);
    setSelectedNextTopic(null);
  }, [user?.id]);

  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [currentRoute, selectedSubject, selectedChapter]);


  useEffect(() => {
    if (currentRoute !== requestedRoute) setCurrentRoute(currentRoute);
  }, [currentRoute, requestedRoute]);

  useEffect(() => {
     // Force dark theme until light theme is fine-tuned
     document.documentElement.classList.add('dark');
     document.documentElement.classList.remove('light');
  }, []);

  const handleNavigation = (targetRoute: string, data?: any) => {
    if (targetRoute === 'recover-pin') {
      const username = typeof data === 'string' ? data : user?.username || '';
      setRecoveryIdentifier(normalizeUsername(username));
      setLoginNotice('');
      if (!window.history.state?.pinRecovery) window.history.pushState({ pinRecovery: true }, '');
      setCurrentRoute('recover-pin');
      setIsMobileMenuOpen(false);
      return;
    }
    // Navigation Bridge: Catches legacy string emits from child views
    const routeDictionary: Record<string, string> = {
      'dashboard': 'dashboard',
      'profile': 'profile',
      'profileview': 'profile',
      'analytics': 'analytics'
    };

    if (targetRoute === 'chapterview' && data !== undefined) {
      setSelectedSubject(data);
      setCurrentRoute('chapterview');
      setIsMobileMenuOpen(false);
      return;
    }

    if (targetRoute.startsWith('subject_')) {
      const subjectCode = targetRoute.split('_')[1];
      setSelectedSubject(subjectCode);
      setCurrentRoute('chapterview');
      setIsMobileMenuOpen(false);
      return;
    }

    const targetLower = targetRoute.toLowerCase();
    const mappedRouteName = routeDictionary[targetLower] || targetLower;
    const route = routes.find(candidate => candidate === mappedRouteName);
    if (route) {
      setCurrentRoute(route);
    } else {
      // Dynamic Subject Fallback: treat any unknown route as a subject name
      setSelectedSubject(mappedRouteName);
      setCurrentRoute('chapterview');
    }
    
    setIsMobileMenuOpen(false);
  };

  const returnToLogin = (username = '', notice = '') => {
    setLoginUsername(username);
    setLoginNotice(notice);
    setCurrentRoute('login');
    setIsMobileMenuOpen(false);
  };

  const openDashboard = () => {
    setLoginUsername('');
    setLoginNotice('');
    setCurrentRoute('dashboard');
  };

  const handleLogout = () => { void signOut(); };

  if (isLoading) {
    return <StudyPageLoader />;
  }

  if (restoreFailed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg-app p-6 text-text-primary">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="text-2xl font-black">{offline ? 'You’re offline' : 'Could not verify your session'}</h1>
          <p role="alert" className="text-text-secondary">
            {offline ? 'Connect to the internet to open SchollyGo, then retry.' : 'Check your connection and retry. If the server is busy, try again in a moment.'}
          </p>
          <Button onClick={() => void restoreSession()}>Retry</Button>
          <Button variant="ghost" onClick={handleLogout}>Sign Out</Button>
        </div>
      </main>
    );
  }


  const LoadingFallback = <StudyPageLoader />;

  if (user && marker && currentRoute !== 'signup' && pendingRecovery) {
    const username = user.username;
    return (
      <AuthLayout tagline="YOUR ACCOUNT RECOVERY">
        <Card className="space-y-4">
          <h1 className="text-2xl font-black">Finish setting up account recovery</h1>
          <p className="text-sm text-text-secondary">Generate a replacement recovery code with your current PIN. Save it and acknowledge it to continue to the dashboard.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => setRegeneratingFor(username)}>Generate New Recovery Code</Button>
            <Button type="button" variant="ghost" onClick={handleLogout}>Sign Out</Button>
          </div>
          <Suspense fallback={LoadingFallback}>
            {regeneratingFor === username && (
              <SecurityDialog key={username} action="recovery-code" apiBase={API_BASE} username={username}
                onClose={() => setRegeneratingFor('')}
                onRecoveryAcknowledged={() => {
                  setPendingSignupRecovery(marker, false);
                  setRegeneratingFor('');
                  openDashboard();
                }} />
            )}
          </Suspense>
        </Card>
      </AuthLayout>
    );
  }

  if (currentRoute === 'recover-pin' || currentRoute === 'login') {
    return (
      <>
        <Suspense fallback={LoadingFallback}>
          <LoginView
            apiBase={API_BASE}
            prefilledUsername={loginUsername}
            notice={loginNotice}
            onLoginSuccess={openDashboard}
            onNavigate={handleNavigation}
            recoveryCard={currentRoute === 'recover-pin' && (
              <RecoveryCard
                apiBase={API_BASE}
                initialUsername={recoveryIdentifier}
                onClose={() => {
                  setCurrentRoute(user ? 'profile' : 'login');
                  if (window.history.state?.pinRecovery) window.history.back();
                }}
                onReturnToLogin={async (username, confirmed = true) => {
                  if (confirmed) setPendingSignupRecovery(await signupRecoveryKey(username), false);
                  returnToLogin(username, confirmed ? 'PIN reset. Sign in with your new PIN.' : '');
                  if (window.history.state?.pinRecovery) window.history.back();
                }}
              />
            )}
          />
        </Suspense>
        {isTransitioning && <StudyPageLoader overlay />}
      </>
    );
  }

  if (currentRoute === 'signup') {
    return (
      <>
        <Suspense fallback={LoadingFallback}>
          <SignupView
            apiBase={API_BASE}
            onContinueToDashboard={openDashboard}
            onToggleLogin={returnToLogin}
          />
        </Suspense>
        {isTransitioning && <StudyPageLoader overlay />}
      </>
    );
  }

  const renderContent = () => {
    switch (currentRoute) {
      case 'design-system':
        return <DesignSystemView />;
      case 'dashboard':
        return <Dashboard apiBase={API_BASE} onNavigate={handleNavigation} />;
      case 'chapterview':
        return (
          <ChapterView 
             apiBase={API_BASE}
             onNavigate={handleNavigation}
             onViewChapter={(chapter) => {
               setSelectedChapter(chapter);
               setCurrentRoute('chapterdetail');
             }} 
          />
        );
      case 'chapterdetail':
        return (
          <ChapterDetailView
            chapter={selectedChapter}
            apiBase={API_BASE}
            onBack={() => setCurrentRoute('chapterview')}
            onStartQuiz={(topic, nextTopic) => {
              setSelectedTopic(topic);
              setSelectedNextTopic(nextTopic);
              setQuizSettings({ difficulty: topic ? ((topic.accuracy || 0) >= 90 ? undefined : 'easy') : 'adaptive' });
              setCurrentRoute('quiz');
            }}
          />
        );
      case 'quiz':
        return (
          <QuizArena
            chapter={selectedChapter}
            topic={selectedTopic}
            previewOnly={Boolean(selectedTopic)}
            apiBase={API_BASE}
            onBack={() => {
              setCurrentRoute('chapterdetail');
            }}
            onNavigate={handleNavigation}
            predefinedDifficulty={quizSettings.difficulty}
            quizType={quizSettings.type || 'practice'}
            onNextWarmup={selectedNextTopic ? () => {
              setSelectedTopic(selectedNextTopic);
              setSelectedNextTopic(null); // Or recalculate, but easier to just clear it if we don't have the full list here
              setQuizSettings({ difficulty: (selectedNextTopic.accuracy || 0) >= 90 ? undefined : 'easy' });
              // We trigger a re-render with the new topic. But QuizArena resets internal state on mount. 
              // Since it's the same component, we need to ensure QuizArena reacts to topic prop change, 
              // or we unmount and remount.
              setCurrentRoute('quiz'); 
            } : undefined}
            onStartAdaptive={() => {
              setSelectedTopic(null);
              setSelectedNextTopic(null);
              setQuizSettings({ difficulty: 'adaptive' });
              setCurrentRoute('quiz');
            }}
            onQuizComplete={(result) => {
              fetchUser(); // Refresh user data
              
              if (selectedChapter && !selectedTopic) {
                 const prevAttempts = selectedChapter.attempts || 0;
                 const newAttempts = prevAttempts + 1;
                 const prevAcc = selectedChapter.accuracy || 0;
                 // Use new_chapter_mastery for the chapter's mastery update
                 const finalAcc = result.new_chapter_mastery !== undefined && result.new_chapter_mastery !== null 
                                     ? result.new_chapter_mastery 
                                     : prevAcc;

                 const updatedChapter = {
                     ...selectedChapter,
                     attempts: newAttempts,
                     accuracy: finalAcc
                 };
                 
                 setSelectedChapter(updatedChapter);

                 if (selectedSubject) {
                     const subjStr = typeof selectedSubject === 'string' ? selectedSubject : (selectedSubject as any).id;
                     if (subjStr) {
                         updateChapterInCache(subjStr, selectedChapter.id, { attempts: newAttempts, accuracy: finalAcc });
                     }
                 }
              }
            }}
          />
        );

      case 'analytics':
        return <AnalyticsView apiBase={API_BASE} onNavigate={handleNavigation} />;
      case 'profile':
        return (
          <ProfileView apiBase={API_BASE} onNavigate={handleNavigation}
            isSigningOut={isLoading} onSignOut={handleLogout}
            onPinChanged={username => {
              logout();
              returnToLogin(username, 'PIN changed. Sign in with your new PIN.');
            }} />
        );
      default:
        return (
          <div className="flex flex-col items-center justify-center h-full space-y-4 text-center p-8 max-w-sm mx-auto">
             <h2 className="text-2xl font-bold text-red-400">Sector Not Found</h2>
             <p className="text-gray-400 text-sm">The route "{currentRoute}" is currently unreachable.</p>
             <button 
               onClick={() => handleNavigation('dashboard')} 
               className="bg-brand-primary hover:bg-yellow-400 text-deep-space font-bold py-3 px-8 rounded-xl transition-all shadow-[0_0_15px_rgba(250,204,21,0.3)]"
             >
               Return to Basecamp
             </button>
          </div>
        );
    }
  }

  const navItems = [
    { id: 'dashboard', label: 'Basecamp', icon: LayoutDashboard },
    { id: 'analytics', label: 'Progress', icon: TrendingUp },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="flex h-dvh w-full overflow-hidden overflow-x-hidden bg-bg-app text-text-primary font-sans selection:bg-brand-primary/30 selection:text-white relative">
      <PWAInstallBanner />
      
      {/* Desktop Sidebar / Navigation */}
      <Sidebar 
        currentRoute={currentRoute}
        isSidebarCollapsed={isSidebarCollapsed}
        setIsSidebarCollapsed={setIsSidebarCollapsed}
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        onNavigate={handleNavigation}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <main ref={mainRef} className="peer min-w-0 flex-1 overflow-y-auto relative bg-transparent pb-24 md:pb-8 [--quiz-header:4rem] has-[.quiz-active]:overflow-hidden has-[.quiz-active]:pb-0">
        
        {/* Decorative Background Glows & Pattern */}
        <BackgroundPattern />
        <div className="fixed top-[-10%] left-[20%] w-[40%] h-[40%] bg-blue-500/10 rounded-full blur-[100px] pointer-events-none z-0"></div>
        <div className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-brand-primary/5 rounded-full blur-[100px] pointer-events-none z-0"></div>

        {/* Header Section */}
        <TopNavbar 
          currentRoute={currentRoute}
          fullName={user?.fullName}
          username={user?.username}
          avatar={user?.avatar_url}
          onNavigate={handleNavigation}
          onToggleMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          onLogout={handleLogout}
        />

        <div className="relative z-10 min-h-full w-full">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentRoute}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="min-h-full w-full"
            >
              <Suspense fallback={<StudyPageLoader overlay />}>
                {renderContent()}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <div className="peer-has-[.quiz-active]:hidden md:hidden fixed bottom-0 left-0 w-full bg-bg-app border-t border-white/5 pb-4 z-50">
        <div className="flex justify-around items-center h-16 px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentRoute === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigation(item.id)}
                className="flex flex-col items-center justify-center gap-1 w-16 focus:outline-none"
              >
                <Icon className={`w-6 h-6 ${isActive ? 'text-brand-primary' : 'text-text-muted hover:text-text-secondary'}`} />
                <span className={`text-[10px] font-bold tracking-wide ${isActive ? 'text-brand-primary' : 'text-text-muted'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {isTransitioning && <StudyPageLoader overlay />}
    </div>
  );
}
