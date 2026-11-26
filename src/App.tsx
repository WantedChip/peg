import React from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import Landing from './pages/Landing';
import About from './pages/About';
import Data from './pages/Data';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import Legal from './pages/Legal';
import NotFound from './pages/NotFound';
import { AppContainer } from './app/ui/AppContainer';
import { syncPlanFromHash } from './app/hooks/usePlanHashSync';

// Detect and synchronize #plan= hash parameter into state on initial browser execution
if (typeof window !== 'undefined') {
  syncPlanFromHash(undefined, { clearHashOnInvalid: true });
}

export const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation();
  const prevPathnameRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      if (!hash && typeof window !== 'undefined') {
        const scrollTopNow = () => {
          if (typeof window === 'undefined') return;
          if (typeof document !== 'undefined') {
            document.documentElement.scrollTop = 0;
            if (document.body) document.body.scrollTop = 0;
          }
          if (typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          }
        };
        scrollTopNow();
        let rafId: number | undefined;
        if (typeof window.requestAnimationFrame === 'function') {
          rafId = window.requestAnimationFrame(scrollTopNow);
        }
        const timerId = typeof setTimeout === 'function' ? setTimeout(scrollTopNow, 0) : undefined;
        return () => {
          if (rafId !== undefined && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(rafId);
          }
          if (timerId !== undefined) {
            clearTimeout(timerId);
          }
        };
      }
    }
    return undefined;
  }, [pathname, hash]);

  return null;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app/*" element={<AppContainer />} />
        <Route path="/about" element={<About />} />
        <Route path="/data" element={<Data />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/legal" element={<Legal />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
