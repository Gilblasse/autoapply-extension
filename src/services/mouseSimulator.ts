/**
 * Mouse Movement Simulator
 *
 * Generates natural-looking mouse movements using Bezier curves with jitter.
 * Dispatches real MouseEvent sequences instead of using .click().
 */

import { humanDelay, gaussianRandom, shouldOccur, clickOffset, sleep } from './humanBehavior';

interface Point {
  x: number;
  y: number;
}

/**
 * Calculate a point on a cubic Bezier curve at parameter t.
 */
function bezierPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;

  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

/**
 * Generate randomized control points for a Bezier curve.
 * Creates natural-looking arcs rather than straight lines.
 */
function generateControlPoints(start: Point, end: Point): { cp1: Point; cp2: Point } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distance = Math.sqrt(dx * dx + dy * dy);

  // Control point offset is proportional to distance
  const offsetRange = Math.max(distance * 0.3, 20);

  const cp1: Point = {
    x: start.x + dx * 0.25 + gaussianRandom(0, offsetRange),
    y: start.y + dy * 0.25 + gaussianRandom(0, offsetRange),
  };

  const cp2: Point = {
    x: start.x + dx * 0.75 + gaussianRandom(0, offsetRange),
    y: start.y + dy * 0.75 + gaussianRandom(0, offsetRange),
  };

  return { cp1, cp2 };
}

/**
 * Generate points along a Bezier curve path with micro-jitter.
 *
 * @param start - Starting position
 * @param end - Target position
 * @param steps - Number of intermediate points
 * @returns Array of points forming the mouse path
 */
export function generateMousePath(start: Point, end: Point, steps: number = 20): Point[] {
  const { cp1, cp2 } = generateControlPoints(start, end);
  const points: Point[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    // Easing: accelerate from start, decelerate near end
    const easedT = t < 0.5
      ? 2 * t * t
      : 1 - Math.pow(-2 * t + 2, 2) / 2;

    const point = bezierPoint(start, cp1, cp2, end, easedT);

    // Add micro-jitter (subtle hand tremor)
    const jitter = Math.max(1, (steps - i) * 0.3); // Less jitter as we approach target
    point.x += gaussianRandom(0, jitter);
    point.y += gaussianRandom(0, jitter);

    points.push({
      x: Math.round(point.x),
      y: Math.round(point.y),
    });
  }

  return points;
}

/**
 * Dispatch a full mouse movement along a path with realistic timing.
 *
 * @param points - Array of points to move through
 * @param target - The DOM element we're moving toward (for event dispatch)
 */
export async function animateMouseMovement(points: Point[], target: Element): Promise<void> {
  const totalDuration = humanDelay(200, 600); // Total movement time
  const stepDelay = totalDuration / points.length;

  for (const point of points) {
    const event = new MouseEvent('mousemove', {
      clientX: point.x,
      clientY: point.y,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);

    // Variable delay between points (faster in middle, slower at edges)
    await sleep(Math.max(5, stepDelay + gaussianRandom(0, stepDelay * 0.3)));
  }
}

/**
 * Simulate a complete click on an element with natural mouse behavior.
 *
 * Full event sequence: mousemove → mouseenter → mouseover → mousedown → mouseup → click
 *
 * @param element - The element to click
 * @param currentPosition - Current mouse position (for path generation)
 * @returns The new mouse position after the click
 */
export async function simulateClick(
  element: Element,
  currentPosition: Point = { x: 0, y: 0 }
): Promise<Point> {
  const rect = element.getBoundingClientRect();
  const offset = clickOffset(rect.width, rect.height);

  const target: Point = {
    x: rect.left + rect.width / 2 + offset.x,
    y: rect.top + rect.height / 2 + offset.y,
  };

  // 1. Move mouse to element
  const path = generateMousePath(currentPosition, target);
  await animateMouseMovement(path, element);

  // 2. Hover pause (reading/aiming)
  await sleep(humanDelay(100, 400));

  // 3. Mouse enter/over events
  element.dispatchEvent(new MouseEvent('mouseenter', {
    clientX: target.x, clientY: target.y, bubbles: true,
  }));
  element.dispatchEvent(new MouseEvent('mouseover', {
    clientX: target.x, clientY: target.y, bubbles: true,
  }));

  // 4. Brief pause before click
  await sleep(humanDelay(50, 150));

  // 5. Mouse down
  element.dispatchEvent(new MouseEvent('mousedown', {
    clientX: target.x, clientY: target.y, bubbles: true, cancelable: true, button: 0,
  }));

  // 6. Hold duration (50-150ms like a real click)
  await sleep(humanDelay(50, 150));

  // 7. Mouse up
  element.dispatchEvent(new MouseEvent('mouseup', {
    clientX: target.x, clientY: target.y, bubbles: true, cancelable: true, button: 0,
  }));

  // 8. Click event
  element.dispatchEvent(new MouseEvent('click', {
    clientX: target.x, clientY: target.y, bubbles: true, cancelable: true, button: 0,
  }));

  // 9. Occasionally overshoot and correct (5% chance)
  if (shouldOccur(0.05)) {
    const overshoot: Point = {
      x: target.x + gaussianRandom(0, 15),
      y: target.y + gaussianRandom(0, 10),
    };
    const correctionPath = generateMousePath(target, overshoot, 5);
    await animateMouseMovement(correctionPath, element);
    await sleep(humanDelay(100, 300));
    const returnPath = generateMousePath(overshoot, target, 5);
    await animateMouseMovement(returnPath, element);
  }

  return target;
}

/**
 * Simulate hovering over an element without clicking.
 */
export async function simulateHover(
  element: Element,
  currentPosition: Point = { x: 0, y: 0 },
  duration?: number
): Promise<Point> {
  const rect = element.getBoundingClientRect();
  const target: Point = {
    x: rect.left + rect.width / 2 + gaussianRandom(0, rect.width / 8),
    y: rect.top + rect.height / 2 + gaussianRandom(0, rect.height / 8),
  };

  const path = generateMousePath(currentPosition, target);
  await animateMouseMovement(path, element);

  element.dispatchEvent(new MouseEvent('mouseenter', {
    clientX: target.x, clientY: target.y, bubbles: true,
  }));
  element.dispatchEvent(new MouseEvent('mouseover', {
    clientX: target.x, clientY: target.y, bubbles: true,
  }));

  // Hold hover
  await sleep(duration || humanDelay(300, 1500));

  return target;
}
