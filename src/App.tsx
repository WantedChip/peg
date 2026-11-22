import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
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

export const App: React.FC = () => {
  return (
    <BrowserRouter>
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
