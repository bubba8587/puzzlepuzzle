// dte:B1 hexTorus
import { DIRS } from '../world/torus'

/**
 * The flat map rolled into a torus. A point is given as (u, v), its share of the way round each of
 * the two wraps, from -0.5 to 0.5. `m` runs from 0 (flat) to 1 (closed).
 */
const W = Math.sqrt(3) * 7
const H = 1.5 * 7
const TUBE = 1.85
/** With this ratio hexagons keep their proportions all over the surface. */
const RING = TUBE * 1.528
const OUTER = RING + TUBE
const STRETCH = Math.sqrt((RING + TUBE) / (RING - TUBE))

export const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

export interface Pose {
  m: number
  spin: number
  /** Turn through the tube, as a share of a full turn. */
  roll: number
  tilt: number
}
export type P3 = [number, number, number]

export function bend(u: number, v: number, pose: Pose): P3 {
  const k1 = smooth(pose.m / 0.55)
  const k2 = smooth((pose.m - 0.3) / 0.7)
  if (pose.m >= 1) {
    v += pose.roll
    v -= Math.round(v)
  }
  const uu = u + ((1 - k1) * v) / 2
  const even = v * Math.PI * 2
  // Near the seam tan runs off to infinity; the clamp keeps it on the far side of the tube.
  const t = Math.tan(Math.PI * Math.max(-0.49999, Math.min(0.49999, v)))
  const true_ = 2 * Math.atan(STRETCH * t)
  const phi = mix(even, true_, k2) * k1
  const hy = mix(H, 2 * Math.PI * TUBE, k1)
  let y = v * hy
  let w = 0
  if (k1 > 0.001) {
    const rad = hy / (2 * Math.PI * k1)
    y = Math.sin(phi) * rad
    w = -(1 - Math.cos(phi)) * rad
  }
  let x = uu * W
  let z = w
  if (k2 > 0.001) {
    const rho = mix(W, 2 * Math.PI * OUTER, k2) / (2 * Math.PI * k2)
    const th = uu * 2 * Math.PI * k2
    x = Math.sin(th) * (rho + w)
    z = Math.cos(th) * (rho + w) - rho + OUTER * k2
  }
  const spin = pose.spin * k2
  const [cs, ss] = [Math.cos(spin), Math.sin(spin)]
  ;[x, z] = [x * cs + z * ss, z * cs - x * ss]
  const tilt = pose.tilt * k2
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)]
  // Screen y runs down, and the ring is seen from above.
  ;[y, z] = [y * ct + z * st, z * ct - y * st]
  return [x, y, z]
}

/** Half the width of the drawing, in the same units as `bend`. */
export const reach = (m: number): number => mix(W * 0.78, OUTER * 1.08, smooth(m))

const CORNERS: [number, number][] = DIRS.map((_, i) => {
  // Corners sit between two neighbouring directions, a third of the way to both.
  const [a, b] = [DIRS[i], DIRS[(i + 1) % 6]]
  return [(a[0] + b[0]) / 3, (a[1] + b[1]) / 3]
})
/** The outline of one hexagon in axial coordinates, with extra points so it can bend. */
export const OUTLINE: [number, number][] = CORNERS.flatMap((c, i) => {
  const n = CORNERS[(i + 1) % 6]
  return [0, 1 / 3, 2 / 3].map((t) => [mix(c[0], n[0], t), mix(c[1], n[1], t)] as [number, number])
})
