import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerPublic, WheelSpinState } from '../../shared/types';
import { sound } from '../lib/sound';

interface KillerRollerProps {
  wheel: WheelSpinState;
  players: PlayerPublic[];
}

const CARD_WIDTH = 174;
const CARD_GAP = 12;
const CARD_STEP = CARD_WIDTH + CARD_GAP;
const TOTAL_SLOTS = 58;
const TARGET_SLOT = 45;

const CARD_COLORS = [
  '#22D3EE', // Electric Cyan
  '#FF2A55', // Razor Crimson
  '#FACC15', // Acid Gold
  '#4ADE80', // Toxic Emerald
  '#FB923C', // Blaze Orange
  '#F472B6', // Hot Pink
  '#38BDF8', // Sky Laser
  '#A3E635', // Lime Volt
  '#FB7185', // Coral Flash
  '#818CF8', // Bright Indigo
];

function isLightHex(hex: string): boolean {
  const h = hex.replace('#', '');
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 168;
}

/** Deterministic PRNG (Mulberry32) seeded per spin so near-miss & card strip stay stable during re-renders */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RibbonItem {
  key: string;
  player: PlayerPublic;
  color: string;
  isWinnerSlot: boolean;
}

export function KillerRoller({ wheel, players }: KillerRollerProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const needleRef = useRef<HTMLDivElement | null>(null);
  const [landed, setLanded] = useState(false);

  const segments = useMemo(
    () =>
      wheel.segmentPlayerIds
        .map((id) => players.find((p) => p.id === id))
        .filter((p): p is PlayerPublic => Boolean(p)),
    [wheel.segmentPlayerIds, players]
  );

  const killer = players.find((p) => p.id === wheel.killerId) ?? null;

  // Map each segment player to a consistent vibrant colour
  const colorById = useMemo(() => {
    const map = new Map<string, string>();
    segments.forEach((p, idx) => {
      map.set(p.id, !p.alive ? '#9333EA' : CARD_COLORS[idx % CARD_COLORS.length]);
    });
    return map;
  }, [segments]);

  // Build a 58-card horizontal strip with the server-chosen killer locked at TARGET_SLOT
  const { items, nearMissRatio } = useMemo(() => {
    if (segments.length === 0) {
      return { items: [] as RibbonItem[], nearMissRatio: 0 };
    }

    const rng = mulberry32(wheel.spinStartedAt ^ (wheel.targetIndex * 2654435761));
    const targetPlayer =
      segments[wheel.targetIndex] ??
      segments.find((p) => p.id === wheel.killerId) ??
      segments[0];

    const list: PlayerPublic[] = new Array(TOTAL_SLOTS);
    list[TARGET_SLOT] = targetPlayer;

    // Fill slots around the target avoiding adjacent duplicates whenever possible
    const pickDifferentFrom = (forbidden: Set<string>): PlayerPublic => {
      const candidates = segments.filter((p) => !forbidden.has(p.id));
      const pool = candidates.length > 0 ? candidates : segments;
      return pool[Math.floor(rng() * pool.length)];
    };

    for (let i = 0; i < TOTAL_SLOTS; i++) {
      if (i === TARGET_SLOT) continue;
      const forbidden = new Set<string>();
      if (i > 0 && list[i - 1]) forbidden.add(list[i - 1].id);
      if (i === TARGET_SLOT - 1 || i === TARGET_SLOT + 1) {
        forbidden.add(targetPlayer.id);
      }
      list[i] = pickDifferentFrom(forbidden);
    }

    // Authentic CS:GO near-miss offset: stop near left or right edge of the winning card
    // (±24% to ±39% of card width — unmistakably inside the card, tantalizingly close to the neighbor!)
    const sign = rng() < 0.5 ? -1 : 1;
    const magnitude = 0.24 + rng() * 0.15;
    const ratio = sign * magnitude;

    const built: RibbonItem[] = list.map((player, idx) => ({
      key: `${wheel.spinStartedAt}-${idx}-${player.id}`,
      player,
      color: colorById.get(player.id) ?? '#22D3EE',
      isWinnerSlot: idx === TARGET_SLOT,
    }));

    return { items: built, nearMissRatio: ratio };
  }, [segments, wheel.spinStartedAt, wheel.targetIndex, wheel.killerId, colorById]);

  useEffect(() => {
    setLanded(false);
    const viewportEl = viewportRef.current;
    const stripEl = stripRef.current;
    if (!viewportEl || !stripEl || items.length === 0) return;

    const getFinalScroll = () => {
      const viewportWidth = viewportEl.clientWidth || 960;
      const targetCenterX = TARGET_SLOT * CARD_STEP + CARD_WIDTH / 2;
      const nearMissPx = nearMissRatio * CARD_WIDTH;
      return targetCenterX + nearMissPx - viewportWidth / 2;
    };

    const startScroll = 0;
    const startTime = performance.now();
    const duration = Math.max(1200, wheel.spinDurationMs);

    let rafId = 0;
    let lastCardIdx = -1;
    let needleKickTimer: number | null = null;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Smooth quintic ease-out for dramatic long deceleration
      const eased = 1 - Math.pow(1 - t, 5);

      const viewportWidth = viewportEl.clientWidth || 960;
      const finalScroll = getFinalScroll();
      const currentScroll = startScroll + (finalScroll - startScroll) * eased;

      stripEl.style.transform = `translate3d(${-currentScroll}px, 0, 0)`;

      // Trigger Web Audio tick + needle pulse whenever a card boundary crosses center needle
      const centerXInStrip = currentScroll + viewportWidth / 2;
      const cardIdx = Math.floor(centerXInStrip / CARD_STEP);
      if (cardIdx !== lastCardIdx && t < 0.996) {
        lastCardIdx = cardIdx;
        sound.wheelTick(1 - t);
        if (needleRef.current) {
          needleRef.current.dataset.kick = '1';
          if (needleKickTimer) window.clearTimeout(needleKickTimer);
          needleKickTimer = window.setTimeout(() => {
            if (needleRef.current) needleRef.current.dataset.kick = '0';
          }, 55);
        }
      }

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        stripEl.style.transform = `translate3d(${-finalScroll}px, 0, 0)`;
        setLanded(true);
        sound.killerChosen();
      }
    };

    // Keep winning card dead-centered if TV window resizes after landing
    const handleResize = () => {
      if (!stripRef.current || !viewportRef.current) return;
      const elapsed = performance.now() - startTime;
      if (elapsed >= duration) {
        stripRef.current.style.transform = `translate3d(${-getFinalScroll()}px, 0, 0)`;
      }
    };
    window.addEventListener('resize', handleResize);

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (needleKickTimer) window.clearTimeout(needleKickTimer);
      window.removeEventListener('resize', handleResize);
    };
  }, [items, nearMissRatio, wheel.spinDurationMs, wheel.spinStartedAt]);

  return (
    <div className="roller-wrapper">
      {/* Horizontal CS:GO Case-Opening Viewport Track */}
      <div className={`roller-viewport${landed ? ' roller-viewport-landed' : ''}`} ref={viewportRef}>
        {/* Subtle edge vignette masks */}
        <div className="roller-fade roller-fade-left" aria-hidden="true" />
        <div className="roller-fade roller-fade-right" aria-hidden="true" />

        {/* Fixed Crimson Center Needle / Laser Marker */}
        <div className="roller-needle" ref={needleRef} data-kick="0" aria-hidden="true">
          <div className="roller-needle-top" />
          <div className="roller-needle-line" />
          <div className="roller-needle-bottom" />
        </div>

        {/* Scrolling Ribbon Strip */}
        <div
          className="roller-strip"
          ref={stripRef}
          style={{ gap: `${CARD_GAP}px` }}
        >
          {items.map((item) => {
            const isGhost = !item.player.alive;
            const useDarkText = !isGhost && isLightHex(item.color);
            const isWinner = landed && item.isWinnerSlot;

            return (
              <div
                key={item.key}
                className={`roller-card${isGhost ? ' roller-card-ghost' : ''}${
                  isWinner ? ' roller-card-winner' : ''
                }`}
                style={{
                  width: CARD_WIDTH,
                  minWidth: CARD_WIDTH,
                  background: isGhost ? '#5B21B6' : item.color,
                  color: useDarkText ? 'var(--ink)' : '#FFFDF7',
                }}
              >
                {isGhost && (
                  <span className="sticker-badge sticker-gold roller-ghost-badge">
                    💀 GHOST
                  </span>
                )}

                <div className="roller-card-avatar">
                  {item.player.avatar}
                </div>

                <div
                  className="heading roller-card-name"
                  style={{
                    color: useDarkText ? 'var(--ink)' : '#FFFDF7',
                    textShadow: useDarkText ? 'none' : '0 2px 0 rgba(17, 17, 24, 0.85)',
                  }}
                >
                  {item.player.name}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Result / Status Callout Below Track */}
      <div className="roller-result-zone">
        {landed && killer ? (
          <div
            className="anim-slam game-card roller-result-card"
            style={{
              background: wheel.killerWasGhost ? 'var(--violet)' : 'var(--crimson)',
              color: '#fffdf7',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.35rem' }}>
              <span className="sticker-badge sticker-gold">
                {wheel.killerWasGhost ? '👻 GHOST KILLER CHOSEN!' : '🔪 KILLER CHOSEN!'}
              </span>
            </div>
            <div className="game-logo" style={{ fontSize: 'clamp(2.4rem, 5.2vh, 3.6rem)' }}>
              {killer.avatar} {killer.name}
            </div>
          </div>
        ) : (
          <div className="sticker-badge sticker-gold" style={{ fontSize: '1.05rem', padding: '0.55rem 1.45rem' }}>
            🎰 ROLLING FOR THIS ROUND&apos;S KILLER…
          </div>
        )}
      </div>
    </div>
  );
}
