import type { Tour } from './protocol';

export const FRESH_TOUR_MS = 10 * 60 * 1000;

export function isFreshTour(tour: Tour, at: number = Date.now()): boolean {
  return at - tour.createdAt < FRESH_TOUR_MS;
}

export function freshTours(queue: Tour[], at: number = Date.now()): Tour[] {
  return queue.filter((tour) => isFreshTour(tour, at));
}

export function takeFreshTour(queue: Tour[], at: number = Date.now()): Tour | undefined {
  let next = queue.shift();
  while (next && !isFreshTour(next, at)) {
    next = queue.shift();
  }
  return next;
}
