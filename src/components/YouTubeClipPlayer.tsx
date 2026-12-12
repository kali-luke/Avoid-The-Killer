import { forwardRef, type ReactNode, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, SkipForward, AlertTriangle } from 'lucide-react';

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    elementId: string,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YouTubePlayerInstance }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function extractYouTubeVideoId(input: string): string {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(parts[1])) return parts[1];
      }
    }
  } catch {
    const shortsMatch = trimmed.match(/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) return shortsMatch[1];
  }
  return trimmed;
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API failed to initialize'));
      }
    };

    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(script);
    }

    // Fallback polling in case script already loaded
    const poll = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(poll);
        resolve(window.YT);
      }
    }, 120);
    setTimeout(() => clearInterval(poll), 10000);
  });

  return ytApiPromise;
}

export interface YouTubeClipPlayerHandle {
  replay: () => void;
}

interface YouTubeClipPlayerProps {
  youtubeId: string;
  startSeconds: number;
  endSeconds: number;
  autoPlay?: boolean;
  onEnded?: () => void;
  showHostControls?: boolean;
  onSkip?: () => void;
  footerLeft?: ReactNode;
  aspectRatio?: '16/9' | '9/16';
  hideFooterCard?: boolean;
}

export const YouTubeClipPlayer = forwardRef<YouTubeClipPlayerHandle, YouTubeClipPlayerProps>(function YouTubeClipPlayer(
  {
    youtubeId,
    startSeconds,
    endSeconds,
    autoPlay = true,
    onEnded,
    showHostControls = false,
    onSkip,
    footerLeft,
    aspectRatio = '16/9',
    hideFooterCard = false,
  },
  ref
) {
  const videoId = useMemo(() => extractYouTubeVideoId(youtubeId), [youtubeId]);
  const reactId = useId().replace(/:/g, '');
  const containerId = `yt-player-${reactId}`;
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const endedFiredRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const duration = Math.max(1, endSeconds - startSeconds);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState<'loading' | 'playing' | 'needsClick' | 'ended' | 'error'>(
    'loading'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    endedFiredRef.current = false;
    setElapsed(0);
    setStatus('loading');
    setErrorMsg(null);

    let progressInterval: number | null = null;
    let autoplayCheckTimeout: number | null = null;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;

        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // ignore
          }
          playerRef.current = null;
        }

        const player = new YT.Player(containerId, {
          videoId,
          playerVars: {
            autoplay: autoPlay ? 1 : 0,
            controls: 1,
            start: startSeconds,
            end: endSeconds,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            fs: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              e.target.seekTo(startSeconds, true);
              if (autoPlay) {
                e.target.playVideo();
                autoplayCheckTimeout = window.setTimeout(() => {
                  if (cancelled) return;
                  try {
                    const st = e.target.getPlayerState();
                    if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) {
                      setStatus('needsClick');
                    }
                  } catch {
                    setStatus('needsClick');
                  }
                }, 2600);
              } else {
                setStatus('needsClick');
              }
            },
            onStateChange: (e) => {
              if (cancelled) return;
              if (e.data === YT.PlayerState.PLAYING) {
                setStatus('playing');
                if (autoplayCheckTimeout) {
                  clearTimeout(autoplayCheckTimeout);
                  autoplayCheckTimeout = null;
                }
              } else if (e.data === YT.PlayerState.ENDED) {
                setElapsed(duration);
                setStatus('ended');
                if (!endedFiredRef.current) {
                  endedFiredRef.current = true;
                  onEndedRef.current?.();
                }
              }
            },
            onError: (e) => {
              if (cancelled) return;
              const code = e.data;
              const reason =
                code === 101 || code === 150
                  ? 'The YouTube uploader disabled embedding for this video.'
                  : code === 100
                    ? 'This YouTube video was removed or is private.'
                    : `YouTube playback error (code ${code}).`;
              setErrorMsg(reason);
              setStatus('error');
            },
          },
        });

        playerRef.current = player;

        progressInterval = window.setInterval(() => {
          if (cancelled || !playerRef.current) return;
          try {
            const st = playerRef.current.getPlayerState();
            if (st === YT.PlayerState.PLAYING) {
              const current = playerRef.current.getCurrentTime();
              const rel = Math.max(0, current - startSeconds);
              setElapsed(Math.min(duration, rel));

              if (current >= endSeconds - 0.15 && !endedFiredRef.current) {
                endedFiredRef.current = true;
                playerRef.current.pauseVideo();
                setElapsed(duration);
                setStatus('ended');
                onEndedRef.current?.();
              }
            }
          } catch {
            // Player might not be ready yet
          }
        }, 120);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg((err as Error).message || 'Could not load YouTube player.');
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      if (progressInterval) clearInterval(progressInterval);
      if (autoplayCheckTimeout) clearTimeout(autoplayCheckTimeout);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [videoId, startSeconds, endSeconds, autoPlay, containerId, duration]);

  const handleManualPlay = () => {
    if (!playerRef.current) return;
    endedFiredRef.current = false;
    playerRef.current.seekTo(startSeconds, true);
    playerRef.current.playVideo();
    setStatus('playing');
  };

  const handleReplay = () => {
    if (!playerRef.current) return;
    endedFiredRef.current = false;
    setElapsed(0);
    playerRef.current.seekTo(startSeconds, true);
    playerRef.current.playVideo();
    setStatus('playing');
  };

  useImperativeHandle(ref, () => ({
    replay: handleReplay,
  }));

  const pct = Math.min(100, Math.max(0, (elapsed / duration) * 100));
  const isVertical = aspectRatio === '9/16';

  return (
    <div className={isVertical ? 'yt-shorts-wrap' : 'yt-landscape-wrap'}>
      {/* Video Bezel */}
      <div className={isVertical ? 'yt-shorts-bezel' : 'yt-landscape-bezel'}>
        <div id={containerId} style={{ width: '100%', height: '100%' }} />

        {status === 'needsClick' && (
          <div
            onClick={handleManualPlay}
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(17, 17, 24, 0.78)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.85rem',
              padding: '1rem',
              textAlign: 'center',
              cursor: 'pointer',
              zIndex: 4,
            }}
          >
            <button type="button" className="game-btn game-btn-crimson game-btn-lg anim-pop">
              <Play size={22} fill="currentColor" /> PLAY CLIP
            </button>
            <span className="sticker-badge sticker-gold" style={{ whiteSpace: 'normal', textAlign: 'center' }}>
              Tap to start playback with audio
            </span>
          </div>
        )}

        {status === 'error' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(17, 17, 24, 0.94)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.85rem',
              padding: '1.1rem',
              textAlign: 'center',
              zIndex: 5,
            }}
          >
            <div className="game-card" style={{ padding: '1.25rem 1.35rem', maxWidth: 420 }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.45rem' }}>
                <AlertTriangle size={34} color="var(--crimson)" />
              </div>
              <div className="heading" style={{ fontSize: '1.15rem', marginBottom: '0.35rem' }}>
                Unable to Embed Clip
              </div>
              <p style={{ color: 'var(--ink-soft)', margin: '0 0 0.85rem', fontSize: '0.88rem' }}>
                {errorMsg}
              </p>
              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <a
                  href={`https://www.youtube.com/shorts/${videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="game-btn game-btn-cream game-btn-sm"
                >
                  Open on YouTube ↗
                </a>
                {onSkip && (
                  <button type="button" className="game-btn game-btn-crimson game-btn-sm" onClick={onSkip}>
                    <SkipForward size={15} /> Start Answers
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Smooth Visual Progress Bar (No Timer Pill) */}
      {hideFooterCard ? (
        <div className="yt-progress-track">
          <div className="yt-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div
          className="game-card-sm"
          style={{
            padding: '0.68rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            flexWrap: 'wrap',
            width: '100%',
          }}
        >
          {footerLeft}

          <div className="yt-progress-track" style={{ flex: 1, minWidth: 140 }}>
            <div className="yt-progress-fill" style={{ width: `${pct}%` }} />
          </div>

          {showHostControls && (
            <div style={{ display: 'flex', gap: '0.55rem' }}>
              <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={handleReplay}>
                <RotateCcw size={15} /> Replay
              </button>
              {onSkip && (
                <button type="button" className="game-btn game-btn-cyan game-btn-sm" onClick={onSkip}>
                  <SkipForward size={15} /> Start Answers
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
