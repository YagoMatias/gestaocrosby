import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { AuthProvider } from './components/AuthContext';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { instalarRecargaDeChunk } from './utils/recarregarSeChunkFalhou';
import { getSupabaseAuth } from './lib/supabase';

// Aba aberta durante um deploy: recarrega uma vez se um chunk novo falhar
instalarRecargaDeChunk();

// API Key vem da variável de ambiente (VITE_ prefix para Vite injetar no build)
const API_KEY = import.meta.env.VITE_API_KEY || '';

// Interceptor global: adiciona x-api-key em toda request para a API
const originalFetch = window.fetch;
window.fetch = function (input, init) {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (url.includes('apigestaocrosby') || url.startsWith('/api/')) {
    init = init || {};
    init.headers =
      init.headers instanceof Headers
        ? (() => {
            init.headers.set('x-api-key', API_KEY);
            return init.headers;
          })()
        : { ...init.headers, 'x-api-key': API_KEY };
  }
  // Usuário "só consulta" (Yago, 14/12/2026): toda chamada que altera algo na API vai com o
  // login dele, para a API recusar (middlewares/somenteConsulta.js). Para os outros usuários nada muda.
  const metodo = String(init?.method || (typeof input !== 'string' && input?.method) || 'GET').toUpperCase();
  if ((url.includes('apigestaocrosby') || url.startsWith('/api/')) && metodo !== 'GET' && metodo !== 'HEAD') {
    const h = init.headers instanceof Headers ? init.headers : new Headers(init.headers || {});
    if (!h.has('Authorization')) {
      return getSupabaseAuth()
        .auth.getSession()
        .then(({ data }) => {
          const sessao = data?.session;
          if (sessao?.user?.user_metadata?.somente_consulta === true) {
            h.set('Authorization', `Bearer ${sessao.access_token}`);
            init.headers = h;
          }
        })
        .catch(() => {})
        .then(() => originalFetch.call(this, input, init));
    }
  }
  return originalFetch.call(this, input, init);
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <AuthProvider>
      <App />
    </AuthProvider>
  </ErrorBoundary>,
);
