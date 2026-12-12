import { useEffect, useRef, useState } from 'react';
import type { PlayerPublic, WheelSpinState } from '../../shared/types';
import { sound } from '../lib/sound';

interface KillerWheelProps {
  wheel: WheelSpinState;
  players: PlayerPublic[];
}

const VIBRANT_SLICE_COLORS = [
  '#06B6D4', // Electric Cyan
  '#FF2A55', // Razor Crimson
  '#FACC15', // Acid Gold
  '#22C55E', // Toxic Emerald
  '#FB923C', // Blaze Orange
  '#EC4899', // Hot Pink
  '#38BDF8', // Sky Pop
  '#A3E635', // Lime Volt
  '#F43F5E', // Punch Rose
  '#818CF8', // Bright Indigo
];

function isLightFill(hex: string): boolean {
  const h = hex.replace('#', '');
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 168;
}

export function KillerWheel({ wheel, players }: KillerWheelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [landed, setLanded] = useState(false);

  const segments = wheel.segmentPlayerIds
    .map((id) => players.find((p) => p.id === id))
    .filter((p): p is PlayerPublic => Boolean(p));

  const killer = players.find((p) => p.id === wheel.killerId) ?? null;

  useEffect(() => {
    setLanded(false);
    const canvas = canvasRef.current;
    if (!canvas || segments.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const count = segments.length;
    const sliceAngle = (Math.PI * 2) / count;
    const targetCenter = wheel.targetIndex * sliceAngle + sliceAngle / 2;
    const extraSpins = 6;
    const jitter = sliceAngle * 0.22 * ((wheel.spinStartedAt % 11) / 11 - 0.5);
    const finalAngle = extraSpins * Math.PI * 2 + (-Math.PI / 2 - targetCenter) + jitter;

    const startTime = performance.now();
    const duration = Math.max(1200, wheel.spinDurationMs);

    let rafId = 0;
    let lastSliceIdx = -1;
    let pointerKick = 0;

    const draw = (currentAngle: number, isDone: boolean) => {
      const dpr = window.devicePixelRatio || 1;
      const cssSize = 480;
      if (canvas.width !== cssSize * dpr) {
        canvas.width = cssSize * dpr;
        canvas.height = cssSize * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2 + 12;
      const radius = 194;
      const rimThickness = 18;

      // Hard offset neo-brutalist wheel shadow
      ctx.beginPath();
      ctx.arc(cx, cy + 10, radius + rimThickness + 2, 0, Math.PI * 2);
      ctx.fillStyle = '#111118';
      ctx.fill();

      // Chunky gold outer rim
      ctx.beginPath();
      ctx.arc(cx, cy, radius + rimThickness, 0, Math.PI * 2);
      ctx.fillStyle = isDone ? (wheel.killerWasGhost ? '#9333EA' : '#FF2A55') : '#FACC15';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#111118';
      ctx.stroke();

      // Inner rim ink outline
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
      ctx.fillStyle = '#111118';
      ctx.fill();

      // Draw wheel slices
      for (let i = 0; i < count; i++) {
        const player = segments[i];
        const a0 = currentAngle + i * sliceAngle;
        const a1 = a0 + sliceAngle;
        const isWinnerSlice = isDone && i === wheel.targetIndex;

        const sliceColor = !player.alive
          ? isWinnerSlice
            ? '#9333EA'
            : '#5B21B6'
          : VIBRANT_SLICE_COLORS[i % VIBRANT_SLICE_COLORS.length];

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, a0, a1);
        ctx.closePath();

        ctx.fillStyle = sliceColor;
        ctx.fill();

        // Highlight winning slice with crisp white inner flash
        if (isWinnerSlice) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.fill();
        }

        // Thick ink-black slice dividers
        ctx.lineWidth = isWinnerSlice ? 5 : 4;
        ctx.strokeStyle = '#111118';
        ctx.stroke();

        // Slice label
        const mid = (a0 + a1) / 2;
        ctx.translate(cx, cy);
        ctx.rotate(mid);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const label = `${player.alive ? player.avatar : '💀'} ${player.name}`;
        ctx.font =
          count > 7
            ? '700 15px "Space Grotesk", sans-serif'
            : '700 18px "Space Grotesk", sans-serif';

        const useDarkText = player.alive && isLightFill(sliceColor);
        if (useDarkText) {
          ctx.fillStyle = '#111118';
          ctx.fillText(label.slice(0, 14), radius - 20, 0);
        } else {
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#111118';
          ctx.strokeText(label.slice(0, 14), radius - 20, 0);
          ctx.fillStyle = '#FFFDF7';
          ctx.fillText(label.slice(0, 14), radius - 20, 0);
        }
        ctx.restore();
      }

      // Chunky rim pegs with crisp ink outlines
      for (let i = 0; i < count; i++) {
        const angle = currentAngle + i * sliceAngle;
        const px = cx + Math.cos(angle) * (radius + rimThickness * 0.5);
        const py = cy + Math.sin(angle) * (radius + rimThickness * 0.5);
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFDF7';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#111118';
        ctx.stroke();
      }

      // Bold center knife medallion
      ctx.beginPath();
      ctx.arc(cx, cy + 3, 40, 0, Math.PI * 2);
      ctx.fillStyle = '#111118';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fillStyle = '#FF2A55';
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#111118';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFDF7';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#111118';
      ctx.stroke();

      ctx.font = '26px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔪', cx, cy + 2);

      // Chunky top pointer arrow
      ctx.save();
      ctx.translate(cx, cy - radius - rimThickness - 6);
      ctx.rotate(-pointerKick * 0.28);

      // Pointer shadow
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.lineTo(-20, -6);
      ctx.lineTo(20, -6);
      ctx.closePath();
      ctx.fillStyle = '#111118';
      ctx.fill();

      // Pointer body
      ctx.beginPath();
      ctx.moveTo(0, 30);
      ctx.lineTo(-18, -10);
      ctx.lineTo(18, -10);
      ctx.closePath();
      ctx.fillStyle = '#FF2A55';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#111118';
      ctx.stroke();

      // Pointer pivot rivet
      ctx.beginPath();
      ctx.arc(0, -4, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#111118';
      ctx.stroke();

      ctx.restore();
      ctx.restore();
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 4.2);
      const currentAngle = finalAngle * eased;

      const normalized =
        (((-Math.PI / 2 - currentAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const sliceUnderPointer = Math.floor(normalized / sliceAngle);

      if (sliceUnderPointer !== lastSliceIdx && t < 0.995) {
        lastSliceIdx = sliceUnderPointer;
        pointerKick = 1;
        sound.wheelTick(1 - t);
      } else {
        pointerKick *= 0.82;
      }

      const isDone = t >= 1;
      draw(currentAngle, isDone);

      if (!isDone) {
        rafId = requestAnimationFrame(tick);
      } else {
        setLanded(true);
        sound.killerChosen();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [wheel.spinStartedAt, wheel.targetIndex, wheel.spinDurationMs, wheel.killerWasGhost, segments.length]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
      <canvas
        ref={canvasRef}
        style={{ width: 'min(480px, 86vw)', height: 'min(480px, 86vw)', display: 'block' }}
      />

      <div style={{ minHeight: 112, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {landed && killer ? (
          <div
            className="anim-slam game-card"
            style={{
              padding: '1rem 2.3rem',
              background: wheel.killerWasGhost ? 'var(--violet)' : 'var(--crimson)',
              color: '#fffdf7',
              textAlign: 'center',
              transform: 'rotate(-1deg)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.35rem' }}>
              <span className={`sticker-badge ${wheel.killerWasGhost ? 'sticker-gold' : 'sticker-gold'}`}>
                {wheel.killerWasGhost ? '👻 GHOST KILLER CHOSEN!' : '🔪 KILLER CHOSEN!'}
              </span>
            </div>
            <div className="game-logo" style={{ fontSize: '3.2rem' }}>
              {killer.avatar} {killer.name}
            </div>
          </div>
        ) : (
          <div className="sticker-badge sticker-gold" style={{ fontSize: '1.05rem', padding: '0.55rem 1.35rem' }}>
            🎡 SPINNING FOR THIS ROUND&apos;S KILLER…
          </div>
        )}
      </div>
    </div>
  );
}
