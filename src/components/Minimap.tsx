import React, { useEffect, useRef } from 'react';
import { MAP_EDGES, MAP_NODES, NODE_MAP, RIVER_PATH } from '../data/manikganjMap';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  activeRouteNodeIds: string[];
  destinationNodeId: string | null;
  compact?: boolean;
  onClick?: () => void;
}

function shortestAngleDiff(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function drawMinimapFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  playerX: number,
  playerZ: number,
  displayHeading: number,
  activeRouteNodeIds: string[],
  destinationNodeId: string | null
) {
  const cx = width / 2;
  // Slightly lower anchor (Google Maps driving view) so upcoming roads & turns stay clearly visible
  const cy = height * 0.65;
  const scale = 0.21; // pixels per world meter
  // Diagonal distance from anchor to farthest corner so rotated roads never pop out prematurely
  const cullR = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) + 32;
  // Engine forward vector is (sin(H), cos(H)); north-up canvas has UP = (0, -1).
  // Rotating world layer by (H - PI) aligns forward vector straight UP on screen.
  const mapRot = displayHeading - Math.PI;

  ctx.clearRect(0, 0, width, height);

  // Full rectangular background (no circular clip or mask)
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#182f1c');
  bg.addColorStop(0.55, '#1f3b22');
  bg.addColorStop(1, '#142617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Rotated world layer (river, roads, active GPS route, nodes, destination)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(mapRot);

  const toLocal = (wx: number, wz: number) => ({
    x: (wx - playerX) * scale,
    y: (wz - playerZ) * scale,
  });

  // Kaliganga River
  ctx.strokeStyle = '#2584b5';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  RIVER_PATH.forEach((p, idx) => {
    const pt = toLocal(p.x, p.z);
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  ctx.strokeStyle = '#4cb4e6';
  ctx.lineWidth = 12;
  ctx.beginPath();
  RIVER_PATH.forEach((p, idx) => {
    const pt = toLocal(p.x, p.z);
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  // All connected roads with dark casing (culled to full rotated rectangle diagonal)
  for (const edge of MAP_EDGES) {
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    if (!a || !b) continue;
    const pa = toLocal(a.x, a.z);
    const pb = toLocal(b.x, b.z);
    if (
      (pa.x < -cullR && pb.x < -cullR) ||
      (pa.x > cullR && pb.x > cullR) ||
      (pa.y < -cullR && pb.y < -cullR) ||
      (pa.y > cullR && pb.y > cullR)
    ) {
      continue;
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = edge.roadClass === 'highway' ? 6.5 : 4.6;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();

    ctx.strokeStyle =
      edge.roadClass === 'highway'
        ? '#f1f5f9'
        : edge.isBridge
        ? '#fbbf24'
        : '#94a3b8';
    ctx.lineWidth = edge.roadClass === 'highway' ? 3.8 : 2.5;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  // Active A* GPS route highlight (glowing emerald-lime ribbon)
  if (activeRouteNodeIds.length >= 2) {
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.35)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    activeRouteNodeIds.forEach((id, idx) => {
      const n = NODE_MAP[id];
      if (!n) return;
      const p = toLocal(n.x, n.z);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    activeRouteNodeIds.forEach((id, idx) => {
      const n = NODE_MAP[id];
      if (!n) return;
      const p = toLocal(n.x, n.z);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Nodes, Fuel Bays & Destination Pin
  for (const n of MAP_NODES) {
    const p = toLocal(n.x, n.z);
    if (Math.hypot(p.x, p.y) > cullR) continue;
    if (n.id === destinationNodeId) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = n.hasFuel ? '#facc15' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(p.x, p.y, n.type === 'upazila' ? 3.4 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // Fixed Heading-Up Player Truck Marker (always points straight UP — no double rotation)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -8.5);
  ctx.lineTo(5.8, 6.5);
  ctx.lineTo(0, 3.6);
  ctx.lineTo(-5.8, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(2.8, 3.2);
  ctx.lineTo(0, 1.5);
  ctx.lineTo(-2.8, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Rotating North Compass Arrow inside top-left corner of fixed rectangle
  const ncx = 13;
  const ncy = 13;
  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1;
  ctx.fillRect(ncx - 9, ncy - 9, 18, 18);
  ctx.strokeRect(ncx - 9, ncy - 9, 18, 18);
  ctx.translate(ncx, ncy);
  ctx.rotate(mapRot);
  // North needle tip (amber pointing to world North)
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.lineTo(2.6, 0.8);
  ctx.lineTo(-2.6, 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(0, 5.8);
  ctx.lineTo(2, 0.8);
  ctx.lineTo(-2, 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp rectangular inner border frame
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);
}

export const Minimap: React.FC<MinimapProps> = ({
  playerX,
  playerZ,
  playerHeading,
  activeRouteNodeIds,
  destinationNodeId,
  compact = false,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothHeadingRef = useRef<number>(playerHeading);
  const targetRef = useRef({
    playerX,
    playerZ,
    playerHeading,
    activeRouteNodeIds,
    destinationNodeId,
  });
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  targetRef.current = {
    playerX,
    playerZ,
    playerHeading,
    activeRouteNodeIds,
    destinationNodeId,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderNow = () => {
      const t = targetRef.current;
      drawMinimapFrame(
        ctx,
        canvas.width,
        canvas.height,
        t.playerX,
        t.playerZ,
        smoothHeadingRef.current,
        t.activeRouteNodeIds,
        t.destinationNodeId
      );
    };

    const diff = shortestAngleDiff(smoothHeadingRef.current, playerHeading);
    if (Math.abs(diff) < 0.0008) {
      smoothHeadingRef.current = playerHeading;
      renderNow();
      return;
    }

    if (rafRef.current !== null) return;

    lastTsRef.current = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;
      const t = targetRef.current;
      const delta = shortestAngleDiff(smoothHeadingRef.current, t.playerHeading);

      if (Math.abs(delta) < 0.0008) {
        smoothHeadingRef.current = t.playerHeading;
        renderNow();
        rafRef.current = null;
        return;
      }

      const alpha = 1 - Math.exp(-10 * dt);
      smoothHeadingRef.current += delta * alpha;
      renderNow();
      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [playerX, playerZ, playerHeading, activeRouteNodeIds, destinationNodeId]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const dimClass = compact
    ? 'h-[56px] w-[78px]'
    : 'h-[64px] w-[88px] sm:h-[80px] sm:w-[112px]';

  return (
    <button
      onClick={onClick}
      aria-label="Open Manikganj Map"
      className="pointer-events-auto group relative border-[1.5px] border-slate-300/85 bg-[#0d1726] p-0.5 shadow-[0_6px_18px_rgba(2,6,23,0.65),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:border-amber-400 active:scale-95"
    >
      <canvas ref={canvasRef} width={136} height={98} className={`block ${dimClass}`} />
      <span className="pointer-events-none absolute bottom-0.5 right-0.5 border border-slate-500/60 bg-slate-950/90 px-1 py-[0.5px] text-[7px] font-bold tracking-wider text-slate-200 group-hover:text-amber-300">
        Map
      </span>
    </button>
  );
};
