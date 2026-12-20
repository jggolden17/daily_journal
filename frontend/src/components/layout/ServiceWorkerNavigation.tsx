// Routes the app when the service worker asks (a tapped notification while the app is open), without a reload.
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export function ServiceWorkerNavigation() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      // app routes only: a leading single slash
      if (data?.type === 'navigate' && typeof data.url === 'string' && /^\/(?!\/)/.test(data.url)) {
        navigate(data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);
  return null;
}
