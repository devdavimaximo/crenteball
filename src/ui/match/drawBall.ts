/** The ball seen from up close, drawn by code like everything else in the game. */
import type { Contact } from '@/engine/sim/strike';

interface Disc {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

type Vec3 = readonly [number, number, number];

const GOLDEN = (1 + Math.sqrt(5)) / 2;
/** Size of a black pentagon, in radians as seen from the centre of the ball. */
const PENTAGON = 0.36;
const LEATHER = '#f4f6f5';
const PANEL = '#161b24';
const MARK = '#5dffa0';

const normalise = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The twelve corners of an icosahedron are where a football's pentagons sit. */
const CENTRES: readonly Vec3[] = [-1, 1].flatMap((a) =>
  [-GOLDEN, GOLDEN].flatMap((b): Vec3[] => [normalise([0, a, b]), normalise([a, b, 0]), normalise([b, 0, a])]),
);

const PENTAGONS: readonly (readonly Vec3[])[] = CENTRES.map((centre) => {
  // Each pentagon points a corner at a neighbour, as the stitching does.
  const neighbour = CENTRES.reduce((best, other) => {
    const near = (v: Vec3) => (v === centre ? -2 : v[0] * centre[0] + v[1] * centre[1] + v[2] * centre[2]);
    return near(other) > near(best) ? other : best;
  });
  const side = normalise(cross(centre, neighbour));
  const up = cross(side, centre);
  return Array.from({ length: 5 }, (_, i): Vec3 => {
    const angle = (i / 5) * Math.PI * 2;
    const point = (k: 0 | 1 | 2) =>
      centre[k] * Math.cos(PENTAGON) + (up[k] * Math.cos(angle) + side[k] * Math.sin(angle)) * Math.sin(PENTAGON);
    return [point(0), point(1), point(2)];
  });
});

/** Rolls the ball by as far as it has travelled across the screen. */
function rolled([x, y, z]: Vec3, turnX: number, turnY: number): Vec3 {
  const y1 = y * Math.cos(turnX) - z * Math.sin(turnX);
  const z1 = y * Math.sin(turnX) + z * Math.cos(turnX);
  return [x * Math.cos(turnY) + z1 * Math.sin(turnY), y1, z1 * Math.cos(turnY) - x * Math.sin(turnY)];
}

export function drawIncomingBall(
  g: CanvasRenderingContext2D,
  { x, y, radius, remaining }: Disc & { readonly remaining: number },
): void {
  g.fillStyle = 'rgba(0, 0, 0, 0.35)';
  g.beginPath();
  g.ellipse(x, y + radius * 1.12, radius * 0.85, radius * 0.2, 0, 0, Math.PI * 2);
  g.fill();

  g.save();
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fillStyle = LEATHER;
  g.fill();
  g.clip();
  g.fillStyle = PANEL;
  for (const pentagon of PENTAGONS) {
    const corners = pentagon.map((corner) => rolled(corner, y / radius, x / radius));
    if (corners.every((corner) => corner[2] <= 0)) continue;
    g.beginPath();
    corners.forEach(([cx, cy], i) => (i === 0 ? g.moveTo(x + cx * radius, y + cy * radius) : g.lineTo(x + cx * radius, y + cy * radius)));
    g.closePath();
    g.fill();
  }

  const light = g.createRadialGradient(x - radius * 0.35, y - radius * 0.45, radius * 0.1, x, y, radius);
  light.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
  light.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  light.addColorStop(1, 'rgba(4, 10, 20, 0.62)');
  g.fillStyle = light;
  g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  g.restore();

  if (remaining <= 0) return;
  // Time left to hit it, closing around the ball.
  g.strokeStyle = remaining > 0.35 ? 'rgba(125, 219, 164, 0.9)' : 'rgba(255, 193, 61, 0.95)';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(x, y, radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, remaining));
  g.stroke();
}

/** Marks the spot he hit, for the instant before the pitch takes over. */
export function drawContact(g: CanvasRenderingContext2D, { x, y, radius }: Disc, contact: Contact): void {
  const at = { x: x + contact.x * radius, y: y - contact.y * radius };
  g.strokeStyle = MARK;
  g.fillStyle = MARK;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(at.x, at.y, 6, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(at.x, at.y, 17, 0, Math.PI * 2);
  g.stroke();
}
