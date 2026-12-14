import { useEffect, useRef } from 'react';

export type BurnTarget = 'left-page' | 'right-page' | 'book';

interface BurnOverlayProps {
  target: BurnTarget | null;
  onComplete: () => void;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 'ember' | 'ash' | 'smoke';
}

export function BurnOverlay({ target, onComplete }: BurnOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!target) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = target === 'book' ? 1040 : 520;
    const height = 700;
    canvas.width = width;
    canvas.height = height;

    const durationMs = 1850;
    const startTime = performance.now();
    const particles: EmberParticle[] = [];
    let rafId = 0;

    // Seed organic burn origin near bottom outer corner
    const originX = target === 'left-page' ? 48 : width - 48;
    const originY = height - 42;
    const maxRadius = Math.hypot(width, height) * 1.15;

    const spawnParticles = (burnRadius: number) => {
      for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const r = Math.max(8, burnRadius + (Math.random() - 0.5) * 32);
        const px = originX + Math.cos(angle) * r;
        const py = originY + Math.sin(angle) * r;
        if (px < -10 || px > width + 10 || py < -10 || py > height + 10) continue;

        const roll = Math.random();
        particles.push({
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 1.6,
          vy: -1.4 - Math.random() * 2.8,
          size: roll < 0.55 ? 1.5 + Math.random() * 3.2 : 2.5 + Math.random() * 5,
          life: 0,
          maxLife: 28 + Math.random() * 44,
          kind: roll < 0.6 ? 'ember' : roll < 0.88 ? 'ash' : 'smoke',
        });
      }
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-in accelerating burn front
      const eased = progress < 0.25 ? progress * 0.8 : 0.2 + Math.pow((progress - 0.25) / 0.75, 1.35) * 0.8;
      const radius = eased * maxRadius;

      ctx.clearRect(0, 0, width, height);

      // Irregular noisy burn ring via layered radial waves
      ctx.save();
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const noise =
          Math.sin(a * 7 + progress * 9) * 18 +
          Math.cos(a * 13 - progress * 6) * 11 +
          Math.sin(a * 21) * 7;
        const rr = Math.max(0, radius + noise);
        const px = originX + Math.cos(a) * rr;
        const py = originY + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      // Glowing ember & flame rim around charred zone
      ctx.shadowColor = 'rgba(255, 108, 22, 0.95)';
      ctx.shadowBlur = 24;
      ctx.lineWidth = 14;
      ctx.strokeStyle = 'rgba(255, 165, 48, 0.92)';
      ctx.stroke();

      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255, 240, 175, 0.95)';
      ctx.stroke();

      // Charred ash interior fading away to dark void
      const charGrad = ctx.createRadialGradient(
        originX,
        originY,
        Math.max(0, radius * 0.15),
        originX,
        originY,
        Math.max(10, radius + 16)
      );
      charGrad.addColorStop(0, 'rgba(18, 10, 6, 0.96)');
      charGrad.addColorStop(0.76, 'rgba(28, 15, 9, 0.93)');
      charGrad.addColorStop(0.92, 'rgba(92, 30, 8, 0.85)');
      charGrad.addColorStop(1, 'rgba(255, 120, 24, 0.72)');
      ctx.fillStyle = charGrad;
      ctx.fill();
      ctx.restore();

      if (progress < 0.92) {
        spawnParticles(radius);
      }

      // Update & render embers, ash flakes, and smoke
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += 1;
        p.x += p.vx + Math.sin(p.life * 0.25) * 0.45;
        p.y += p.vy;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const alpha = 1 - p.life / p.maxLife;
        if (p.kind === 'ember') {
          ctx.fillStyle = `rgba(255, ${Math.floor(110 + alpha * 130)}, 32, ${alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'ash') {
          ctx.fillStyle = `rgba(42, 34, 28, ${alpha * 0.8})`;
          ctx.fillRect(p.x, p.y, p.size, p.size * 0.6);
        } else {
          ctx.fillStyle = `rgba(88, 72, 62, ${alpha * 0.28})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        onCompleteRef.current();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  if (!target) return null;

  return (
    <div className={`burn-overlay burn-target-${target}`} aria-hidden="true">
      <canvas ref={canvasRef} className="burn-canvas" />
    </div>
  );
}
