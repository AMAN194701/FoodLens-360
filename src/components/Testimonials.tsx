import { useId, useLayoutEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';

export type Review = { id: string; quote: string; displayName: string; rating: 1 | 2 | 3 | 4 | 5; topic: string };

function geometry(track: HTMLUListElement, count: number) {
  const card = (index: number) => track.children.item(index)?.getBoundingClientRect().left;
  const origin = card(0) ?? 0;
  const middle = (card(count) ?? origin) - origin;
  const step = (card(1) ?? origin) - origin;
  return { middle, step };
}

export function Testimonials({ reviews, illustrative = false }: { reviews: readonly Review[]; illustrative?: boolean }) {
  const title = useId();
  const id = useId();
  const track = useRef<HTMLUListElement>(null);
  const drag = useRef<{ pointer: number; x: number; left: number; moved: boolean } | undefined>(undefined);
  const looping = reviews.length > 1;
  const count = reviews.length;

  useLayoutEffect(() => {
    const element = track.current;
    if (!element || !looping) return;
    let timer = 0;
    let previousStep = 0;
    let previousMiddle = 0;
    function resizeTrack() {
      if (!element) return;
      const { middle, step } = geometry(element, count);
      if (Math.abs(previousStep - step) < .01 && Math.abs(previousMiddle - middle) < .01) return;
      const index = previousStep ? Math.round((element.scrollLeft - previousMiddle) / previousStep) : 0;
      previousStep = step;
      previousMiddle = middle;
      element.scrollLeft = middle + ((index % count + count) % count) * step;
    }
    function settle() {
      if (!element || drag.current) return;
      const { middle } = geometry(element, count);
      if (middle && (element.scrollLeft < middle - 2 || element.scrollLeft >= 2 * middle - 2)) {
        element.scrollLeft += element.scrollLeft < middle - 2 ? middle : -middle;
      }
    }
    const resize = new ResizeObserver(resizeTrack);
    resizeTrack();
    resize.observe(element);
    function onScroll() {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 110);
    }
    element.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener('scrollend', settle);
    return () => {
      resize.disconnect();
      element.removeEventListener('scroll', onScroll);
      element.removeEventListener('scrollend', settle);
      window.clearTimeout(timer);
    };
  }, [count, looping]);

  function move(direction: number) {
    const element = track.current;
    if (!element || !looping) return;
    const { step } = geometry(element, count);
    if (!step) return;
    const index = Math.round(element.scrollLeft / step);
    element.scrollTo({ left: (index + direction) * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  function release(event: PointerEvent<HTMLUListElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    const moved = drag.current.moved;
    drag.current = undefined;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (moved) move(0);
  }

  if (!count) return null;
  return <section className="home-section reviews-section" aria-labelledby={title}>
    <div className="reviews-heading">
      <div><h2 id={title}>{illustrative ? 'Illustrative feedback' : 'User reviews'}</h2>
        {illustrative && <p className="muted">Fictional examples with sample ratings, shown until genuine reviews are collected.</p>}</div>
      {looping && <div className="reviews-controls">
        <button className="icon-button" type="button" aria-label="Previous review" aria-controls={id} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
        <button className="icon-button" type="button" aria-label="Next review" aria-controls={id} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
      </div>}
    </div>
    <ul ref={track} id={id} className="reviews-track" tabIndex={0} aria-label="Scrollable review cards"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowRight' ? 1 : -1);
      }}
      onPointerDown={(event) => {
        if (!looping || event.pointerType !== 'mouse' || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        drag.current = { pointer: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        if (state?.pointer !== event.pointerId) return;
        const delta = event.clientX - state.x;
        if (!state.moved && Math.abs(delta) < 5) return;
        state.moved = true;
        const element = event.currentTarget;
        element.dataset.dragging = 'true';
        element.scrollLeft = state.left - delta;
      }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      {(looping ? [-1, 0, 1] : [0]).flatMap((copy) => reviews.map(({ id, quote, displayName, rating, topic }) => (
        <li key={`${copy}:${id}`} className="panel review-card" aria-hidden={copy !== 0 || undefined} data-review={id}>
          <div className="review-stars" role="img" aria-label={`${rating} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((value) => <Star key={value} size={16} fill={value <= rating ? 'currentColor' : 'none'} aria-hidden="true" />)}
          </div>
          <p className="font-semibold">{topic}</p>
          <blockquote>{quote}</blockquote>
          <div className="review-author"><span className="avatar" aria-hidden="true">{displayName.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
            <span>{displayName}</span></div>
        </li>
      )))}
    </ul>
  </section>;
}
