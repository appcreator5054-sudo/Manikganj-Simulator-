import React, { useEffect, useRef } from 'react';

interface Droplet {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  r: number; // px radius
  vy: number; // normalized drip speed per sec
  trail: number;
  alpha: number;
}

interface WindshieldRainOverlayProps {
  active: boolean;
  wipersOn: boolean;
  wiperPhase: number; // 0..1 synchronized with 3D wipers
  speedKmh: number;
}

/**
 * Lightweight 2D Canvas overlay for cockpit windshield rain droplets & flowing streaks.
 * Droplets accumulate continuously while raining and are actively cleared inside the twin
 * wiper blade sweep arcs when the windshield wipers are turned ON.
 */
export const WindshieldRainOverlay: React.FC<WindshieldRainOverlayProps> = ({
  active,
  wipersOn,
  wiperPhase,
  speedKmh,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dropletsRef = useRef<Droplet[]>([]);
  const wipersOnRef = useRef(wipersOn);
  const speedRef = useRef(speedKmh);
  const prevPhaseRef = useRef(wiperPhase);
  const localSweepRef = useRef(0);

  wipersOnRef.current = wipersOn;
  speedRef.current = speedKmh;

  // Keep synchronized with engine wiper sweep when available
  useEffect(() => {
    prevPhaseRef.current = wiperPhase;
  }, [wiperPhase]);

  useEffect(() => {
    if (!active) {
      dropletsRef.current = [];
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Seed initial light layer of droplets when rain starts
    const drops = dropletsRef.current;
    if (drops.length === 0) {
      for (let i = 0; i < 65; i++) {
        drops.push({
          x: Math.random(),
          y: Math.random(),
          r: 1.4 + Math.random() * 2.8,
          vy: 0.015 + Math.random() * 0.05,
          trail: 0,
          alpha: 0.35 + Math.random() * 0.4,
        });
      }
    }

    let rafId = 0;
    let last = performance.now();
    let bladeAngleNorm = 0; // 0 parked -> 1 swept left

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      ctx.clearRect(0, 0, w, h);

      // Smooth local animation synced to engine wiper state (zero jitter between 11Hz HUD updates)
      if (wipersOnRef.current) {
        localSweepRef.current += dt * 4.4;
        bladeAngleNorm = (1 - Math.cos(localSweepRef.current)) * 0.5;
      } else {
        bladeAngleNorm += (0 - bladeAngleNorm) * Math.min(1, dt * 8);
        if (bladeAngleNorm < 0.01) bladeAngleNorm = 0;
        localSweepRef.current = 0;
      }

      // Accumulate new raindrops across windshield glass
      const maxDrops = 165;
      const spawnCount = drops.length < maxDrops ? Math.min(3, Math.floor(Math.random() * 4)) : 0;
      for (let s = 0; s < spawnCount; s++) {
        drops.push({
          x: Math.random(),
          y: Math.random() * 0.92,
          r: 1.2 + Math.random() * 3.1,
          vy: 0.012 + Math.random() * 0.055,
          trail: 0,
          alpha: 0.32 + Math.random() * 0.44,
        });
      }

      // Twin wiper pivots anchored along bottom windshield edge (matching 3D cabin wipers)
      const pivots = [w * 0.27, w * 0.71];
      const pivotY = h * 0.99;
      const bladeLen = Math.min(w * 0.44, h * 0.84);
      const sweptAngle = 0.08 + bladeAngleNorm * 2.15; // radians sweeping right -> left across glass

      // Erase droplets hit by the moving twin wiper blades
      const bladeHitRad = 0.14;
      const spdFactor = 1 + Math.min(2.8, speedRef.current / 35);

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.y += d.vy * dt * spdFactor * (d.r > 2.3 ? 1.45 : 0.65);
        d.x += (Math.sin(now * 0.001 + i) * 0.004) * dt;
        d.trail = Math.min(18, d.trail + d.vy * spdFactor * 90 * dt);

        const px = d.x * w;
        const py = d.y * h;

        let wiped = false;
        if (wipersOnRef.current || bladeAngleNorm > 0.03) {
          for (let p = 0; p < pivots.length; p++) {
            const dx = px - pivots[p];
            const dy = pivotY - py;
            const dist = Math.hypot(dx, dy);
            if (dist < bladeLen && dy > 4) {
              const ang = Math.atan2(dy, dx); // 0 = right, PI/2 = straight up, PI = left
              if (Math.abs(ang - sweptAngle) < bladeHitRad) {
                wiped = true;
                break;
              }
            }
          }
        }

        if (wiped || d.y > 1.04) {
          drops.splice(i, 1);
          continue;
        }

        // Subtle curved rain streak trail behind larger dripping droplets
        if (d.trail > 2.5 && d.r > 1.9) {
          ctx.beginPath();
          ctx.moveTo(px, py - d.trail);
          ctx.lineTo(px, py);
          ctx.strokeStyle = `rgba(219, 234, 254, ${d.alpha * 0.28})`;
          ctx.lineWidth = Math.max(0.8, d.r * 0.5);
          ctx.stroke();
        }

        // Glass refraction droplet bead + specular highlight
        ctx.beginPath();
        ctx.arc(px, py, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(186, 230, 253, ${d.alpha * 0.26})`;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = `rgba(255, 255, 255, ${d.alpha * 0.52})`;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px - d.r * 0.3, py - d.r * 0.3, Math.max(0.5, d.r * 0.28), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${d.alpha * 0.7})`;
        ctx.fill();
      }

      // Draw crisp translucent rubber wiper blade arcs sweeping across the windshield
      if (wipersOnRef.current || bladeAngleNorm > 0.02) {
        const cosA = Math.cos(sweptAngle);
        const sinA = Math.sin(sweptAngle);
        ctx.lineCap = 'round';
        for (let p = 0; p < pivots.length; p++) {
          const ex = pivots[p] + cosA * bladeLen;
          const ey = pivotY - sinA * bladeLen;
          ctx.beginPath();
          ctx.moveTo(pivots[p], pivotY);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(pivots[p] + cosA * (bladeLen * 0.25), pivotY - sinA * (bladeLen * 0.25));
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.92)';
          ctx.lineWidth = 8;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 h-full w-full"
    />
  );
};
