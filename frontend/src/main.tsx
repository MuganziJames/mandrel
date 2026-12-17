import React from 'react';
import ReactDOM from 'react-dom/client';
import { Landing } from './Landing';

const App = React.lazy(() => import('./App'));
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname === '/workspace' ? (
      <React.Suspense fallback={<p className="p-6">Opening Mandrel...</p>}>
        <App />
      </React.Suspense>
    ) : <Landing />}
  </React.StrictMode>
);
