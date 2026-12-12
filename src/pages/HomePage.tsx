import { Tv, Smartphone, Skull, ShieldAlert, Sparkles, Bot, Wrench } from 'lucide-react';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="stage-wrap stage-cobalt">
      <div className="home-shell">
        <div style={{ maxWidth: 960, width: '100%', textAlign: 'center' }}>
          {/* Floating Sticker Pills */}
          <div
            style={{
              display: 'inline-flex',
              gap: '0.7rem',
              marginBottom: '1.35rem',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span className="sticker-badge sticker-crimson sticker-tilt-l">
              <Skull size={14} /> 4–10 PLAYERS
            </span>
            <span className="sticker-badge sticker-cyan">
              TV + PHONES
            </span>
            <span className="sticker-badge sticker-gold sticker-tilt-r">
              🏆 LAST SURVIVOR WINS
            </span>
          </div>

          {/* Chunky 3D Extruded Game Logo */}
          <h1
            className="game-logo-hero anim-pop"
            style={{
              fontSize: 'clamp(4.4rem, 12vw, 8.2rem)',
              margin: '0 0 0.85rem',
            }}
          >
            AVOID THE KILLER
          </h1>

          {/* Punchy 1-Line Tagline */}
          <p
            className="heading text-pop-light"
            style={{
              fontSize: 'clamp(1.1rem, 2.2vw, 1.45rem)',
              maxWidth: 700,
              margin: '0 auto 2.3rem',
              lineHeight: 1.4,
            }}
          >
            Watch the clip on TV. Answer secretly on your phone.{' '}
            <span
              style={{
                background: 'var(--gold)',
                color: 'var(--ink)',
                padding: '0.1rem 0.55rem',
                borderRadius: 10,
                border: '2.5px solid var(--ink)',
                boxShadow: '2px 2px 0 var(--ink)',
                textShadow: 'none',
                display: 'inline-block',
                transform: 'rotate(-1deg)',
              }}
            >
              Match the Killer and you&apos;re OUT!
            </span>
          </p>

          {/* Bold 2-Card Action Split */}
          <div className="home-cards-grid">
            {/* Host on TV */}
            <div
              className="game-card game-card-interactive"
              onClick={() => onNavigate('/tv')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onNavigate('/tv');
              }}
              style={{
                overflow: 'hidden',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  background: 'var(--crimson)',
                  borderBottom: '3px solid var(--ink)',
                  padding: '1.35rem 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div
                  className="wiggle-on-hover"
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 18,
                    background: 'var(--card-light)',
                    border: '3px solid var(--ink)',
                    boxShadow: '0 4px 0 var(--ink)',
                    color: 'var(--crimson)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Tv size={36} strokeWidth={2.5} />
                </div>
                <span className="sticker-badge sticker-gold sticker-tilt-r">BIG SCREEN</span>
              </div>

              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
                <div className="display-title" style={{ fontSize: '2.45rem', color: 'var(--ink)' }}>
                  HOST ON TV
                </div>
                <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '1rem', lineHeight: 1.48, fontWeight: 500 }}>
                  Launch the shared game stage with room code, QR code, Killer case roller, curated viral clips, and reveal drama.
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
                  <button
                    type="button"
                    className="game-btn game-btn-crimson"
                    style={{ width: '100%' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('/tv');
                    }}
                  >
                    Open TV Room →
                  </button>
                </div>
              </div>
            </div>

            {/* Join on Phone */}
            <div
              className="game-card game-card-interactive"
              onClick={() => onNavigate('/play')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onNavigate('/play');
              }}
              style={{
                overflow: 'hidden',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  background: 'var(--cyan)',
                  borderBottom: '3px solid var(--ink)',
                  padding: '1.35rem 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div
                  className="wiggle-on-hover"
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 18,
                    background: 'var(--card-light)',
                    border: '3px solid var(--ink)',
                    boxShadow: '0 4px 0 var(--ink)',
                    color: 'var(--cyan-deep)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Smartphone size={36} strokeWidth={2.5} />
                </div>
                <span className="sticker-badge sticker-cream sticker-tilt-l">CONTROLLER</span>
              </div>

              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
                <div className="display-title" style={{ fontSize: '2.45rem', color: 'var(--ink)' }}>
                  JOIN ON PHONE
                </div>
                <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '1rem', lineHeight: 1.48, fontWeight: 500 }}>
                  Enter the 4-letter TV room code or scan the QR code to jump right in from your mobile browser.
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
                  <button
                    type="button"
                    className="game-btn game-btn-cyan"
                    style={{ width: '100%' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('/play');
                    }}
                  >
                    Enter Room Code →
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Compact Sticker-Style Callout Pills */}
          <div className="home-features-grid">
            <div
              className="game-card-sm"
              style={{
                padding: '0.95rem 1.1rem',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start',
                background: 'var(--card-warm)',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--violet)',
                  border: '2.5px solid var(--ink)',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={19} />
              </div>
              <div style={{ fontSize: '0.88rem', lineHeight: 1.4, color: 'var(--ink-soft)' }}>
                <strong style={{ color: 'var(--ink)', display: 'block', fontFamily: 'var(--font-heading)' }}>
                  Ghost Killers
                </strong>
                Eliminated players stay in the Killer roll and can still hunt survivors.
              </div>
            </div>

            <div
              className="game-card-sm"
              style={{
                padding: '0.95rem 1.1rem',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start',
                background: 'var(--card-warm)',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--gold)',
                  border: '2.5px solid var(--ink)',
                  color: 'var(--ink)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Sparkles size={19} />
              </div>
              <div style={{ fontSize: '0.88rem', lineHeight: 1.4, color: 'var(--ink-soft)' }}>
                <strong style={{ color: 'var(--ink)', display: 'block', fontFamily: 'var(--font-heading)' }}>
                  Smart Pool Scaling
                </strong>
                Answer pools tighten automatically each round without pure coin flips.
              </div>
            </div>

            <div
              className="game-card-sm"
              style={{
                padding: '0.95rem 1.1rem',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start',
                background: 'var(--card-warm)',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--emerald)',
                  border: '2.5px solid var(--ink)',
                  color: 'var(--ink)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Bot size={19} />
              </div>
              <div style={{ fontSize: '0.88rem', lineHeight: 1.4, color: 'var(--ink-soft)' }}>
                <strong style={{ color: 'var(--ink)', display: 'block', fontFamily: 'var(--font-heading)' }}>
                  Solo Bot Testing
                </strong>
                Add AI bots straight from the TV lobby to test full rounds instantly.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Bottom-Right Host/Admin Link to Clip Studio */}
      <button
        type="button"
        className="admin-corner-link"
        onClick={() => onNavigate('/clips')}
        title="Admin: Clip Pack Studio"
      >
        <Wrench size={13} /> Admin: Clip Studio
      </button>
    </div>
  );
}
