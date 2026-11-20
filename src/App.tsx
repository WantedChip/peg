import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Landing from './pages/Landing';

// Stub components for upcoming sub-phases (v0.1.2 static pages and v0.2 /app)
const AppStub: React.FC = () => <div>App</div>;
const AboutStub: React.FC = () => <div>About</div>;
const DataStub: React.FC = () => <div>Data</div>;
const PrivacyStub: React.FC = () => <div>Privacy</div>;
const TermsStub: React.FC = () => <div>Terms</div>;
const LegalStub: React.FC = () => <div>Legal</div>;
const NotFoundStub: React.FC = () => <div>404 Not Found</div>;

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app/*" element={<AppStub />} />
        <Route path="/about" element={<AboutStub />} />
        <Route path="/data" element={<DataStub />} />
        <Route path="/privacy" element={<PrivacyStub />} />
        <Route path="/terms" element={<TermsStub />} />
        <Route path="/legal" element={<LegalStub />} />
        <Route path="*" element={<NotFoundStub />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
