import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';
import { TvHostPage } from './pages/TvHostPage';
import { PhonePlayerPage } from './pages/PhonePlayerPage';
import { ClipEditorPage } from './pages/ClipEditorPage';

export function App() {
  const [locationKey, setLocationKey] = useState(
    () => window.location.pathname + window.location.search
  );

  useEffect(() => {
    const onPop = () => setLocationKey(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (path: string) => {
    window.history.pushState({}, '', path);
    setLocationKey(window.location.pathname + window.location.search);
  };

  const url = new URL(locationKey, window.location.origin);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/tv' || pathname.startsWith('/tv/')) {
    const parts = pathname.split('/').filter(Boolean);
    const code = parts[1] ? parts[1].toUpperCase() : undefined;
    return <TvHostPage initialRoomCode={code} onNavigate={navigate} />;
  }

  if (pathname === '/play' || pathname.startsWith('/play/')) {
    const roomParam = url.searchParams.get('room') ?? pathname.split('/')[2] ?? undefined;
    return <PhonePlayerPage initialRoomCode={roomParam} onNavigate={navigate} />;
  }

  if (pathname === '/clips') {
    return <ClipEditorPage onNavigate={navigate} />;
  }

  return <HomePage onNavigate={navigate} />;
}

export default App;
