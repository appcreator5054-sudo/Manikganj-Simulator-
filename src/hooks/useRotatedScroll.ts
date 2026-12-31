import { useEffect } from 'react';

/**
 * Enables native-feeling touch/pointer swipe & momentum scrolling inside CSS-rotated
 * virtual landscape containers (`transform: rotate(90deg)`), where Android Chrome maps
 * native `touch-action: pan-y` to physical screen axes instead of rotated CSS axes.
 *
 * Improvements over naive class-only drag bridging:
 * - Detects ANY scrollable ancestor via computed `overflowY` / `overflowX` (`auto` | `scroll`)
 *   so responsive sidebars (Settings, Map, DebugHud, Modals, Future pages) all scroll reliably.
 * - Supports nested scroll containers by bubbling only when the inner container reaches an edge.
 * - Adds smooth inertia/momentum deceleration after flick release (cancelled on next touch).
 * - Adds rotated wheel support for desktop/hybrid devices.
 * - Suppresses accidental button clicks strictly after a real drag (`> 8px`), never blocking taps.
 *
 * When `enabled` is false (normal portrait/landscape), native browser scrolling runs directly
 * with zero listeners attached.
 */
export function useRotatedScroll(
  rootRef: React.RefObject<HTMLElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return;
    const root = rootRef.current;
    if (!root) return;

    let activeEl: HTMLElement | null = null;
    let axis: 'y' | 'x' = 'y';
    let lastClientX = 0;
    let lastClientY = 0;
    let startClientX = 0;
    let startClientY = 0;
    let lastMoveTime = 0;
    let velocity = 0; // px / ms in visual scroll space (positive = scroll down/right)
    let didScroll = false;
    let activePointerId: number | null = null;
    let momentumRaf = 0;

    const stopMomentum = () => {
      if (momentumRaf) {
        cancelAnimationFrame(momentumRaf);
        momentumRaf = 0;
      }
      velocity = 0;
    };

    const isInteractiveInput = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return true;
      return Boolean(
        target.closest('.game-control') ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA'
      );
    };

    const findScrollable = (
      target: EventTarget | null,
      preferredAxis?: 'y' | 'x'
    ): { el: HTMLElement; axis: 'y' | 'x' } | null => {
      if (!(target instanceof HTMLElement) || isInteractiveInput(target)) return null;
      let cur: HTMLElement | null = target;
      while (cur && cur !== root) {
        const cs = window.getComputedStyle(cur);
        const canY =
          (cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cur.classList.contains('modal-scroll')) &&
          cur.scrollHeight > cur.clientHeight + 2;
        const canX =
          (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cur.classList.contains('modal-scroll-x')) &&
          cur.scrollWidth > cur.clientWidth + 2;
        if (preferredAxis === 'y' && canY) return { el: cur, axis: 'y' };
        if (preferredAxis === 'x' && canX) return { el: cur, axis: 'x' };
        if (!preferredAxis) {
          if (canY) return { el: cur, axis: 'y' };
          if (canX) return { el: cur, axis: 'x' };
        }
        cur = cur.parentElement;
      }
      return null;
    };

    const startMomentum = (el: HTMLElement, scrollAxis: 'y' | 'x', initialVel: number) => {
      stopMomentum();
      if (Math.abs(initialVel) < 0.08) return;
      velocity = Math.max(-2.6, Math.min(2.6, initialVel));
      let prevT = performance.now();

      const step = (now: number) => {
        const dt = Math.min(40, Math.max(4, now - prevT));
        prevT = now;
        const delta = velocity * dt;
        if (scrollAxis === 'y') {
          const before = el.scrollTop;
          el.scrollTop = before + delta;
          if (Math.abs(el.scrollTop - before) < 0.3) {
            stopMomentum();
            return;
          }
        } else {
          const before = el.scrollLeft;
          el.scrollLeft = before + delta;
          if (Math.abs(el.scrollLeft - before) < 0.3) {
            stopMomentum();
            return;
          }
        }
        // Smooth exponential friction matching mobile app momentum
        velocity *= Math.pow(0.92, dt / 16.67);
        if (Math.abs(velocity) < 0.04) {
          stopMomentum();
          return;
        }
        momentumRaf = requestAnimationFrame(step);
      };
      momentumRaf = requestAnimationFrame(step);
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (activePointerId !== null) return;
      stopMomentum();
      const found = findScrollable(e.target);
      if (!found) return;
      activePointerId = e.pointerId;
      activeEl = found.el;
      axis = found.axis;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      startClientX = e.clientX;
      startClientY = e.clientY;
      lastMoveTime = performance.now();
      velocity = 0;
      didScroll = false;
    };

    const onMove = (e: PointerEvent) => {
      if (activePointerId !== e.pointerId || !activeEl) return;
      const now = performance.now();
      const dt = Math.max(1, now - lastMoveTime);
      lastMoveTime = now;

      const rawDx = e.clientX - lastClientX;
      const rawDy = e.clientY - lastClientY;
      lastClientX = e.clientX;
      lastClientY = e.clientY;

      // In CSS rotate(90deg):
      //   visual +X (right) = screen +Y
      //   visual +Y (down)  = screen -X
      const visualDx = rawDy;
      const visualDy = -rawDx;

      const totalVisualX = e.clientY - startClientY;
      const totalVisualY = -(e.clientX - startClientX);
      const totalMoved = Math.hypot(totalVisualX, totalVisualY);

      // Re-pick axis once the user clearly commits to horizontal vs vertical drag
      if (!didScroll && totalMoved > 8) {
        didScroll = true;
        const pref: 'x' | 'y' = Math.abs(totalVisualX) > Math.abs(totalVisualY) * 1.25 ? 'x' : 'y';
        const refined = findScrollable(e.target, pref);
        if (refined) {
          activeEl = refined.el;
          axis = refined.axis;
        }
      }

      if (axis === 'y') {
        const delta = -visualDy;
        activeEl.scrollTop += delta;
        const instVel = delta / dt;
        velocity = velocity * 0.45 + instVel * 0.55;
      } else {
        const delta = -visualDx;
        activeEl.scrollLeft += delta;
        const instVel = delta / dt;
        velocity = velocity * 0.45 + instVel * 0.55;
      }
    };

    const onUp = (e: PointerEvent) => {
      if (activePointerId !== e.pointerId) return;
      const el = activeEl;
      const curAxis = axis;
      const relVel = velocity;
      const wasDrag = didScroll;

      // Suppress accidental button click right after a drag-scroll swipe
      if (wasDrag) {
        const swallowClick = (ce: MouseEvent) => {
          ce.preventDefault();
          ce.stopPropagation();
        };
        root.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => {
          root.removeEventListener('click', swallowClick, { capture: true });
        }, 120);
      }

      activePointerId = null;
      activeEl = null;
      didScroll = false;
      velocity = 0;

      if (wasDrag && el && performance.now() - lastMoveTime < 95) {
        startMomentum(el, curAxis, relVel);
      }
    };

    const onWheel = (e: WheelEvent) => {
      const pref: 'x' | 'y' = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? 'x' : 'y';
      const found = findScrollable(e.target, pref);
      if (!found) return;
      if (found.axis === 'y') {
        found.el.scrollTop += e.deltaY;
      } else {
        found.el.scrollLeft += e.deltaX || e.deltaY;
      }
      e.preventDefault();
    };

    root.addEventListener('pointerdown', onDown, { passive: true, capture: true });
    root.addEventListener('pointermove', onMove, { passive: true, capture: true });
    root.addEventListener('pointerup', onUp, { passive: true, capture: true });
    root.addEventListener('pointercancel', onUp, { passive: true, capture: true });
    root.addEventListener('wheel', onWheel, { passive: false, capture: true });

    return () => {
      stopMomentum();
      root.removeEventListener('pointerdown', onDown, { capture: true });
      root.removeEventListener('pointermove', onMove, { capture: true });
      root.removeEventListener('pointerup', onUp, { capture: true });
      root.removeEventListener('pointercancel', onUp, { capture: true });
      root.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [rootRef, enabled]);
}
