// dte:B1 hexTorus, dte:C3 closedLoops
/**
 * The world is 7 by 7 hexes in axial coordinates (q, r), wrapping both ways. A tile is numbered
 * r * 7 + q. The number q + 3r (mod 7) splits it into seven flowers: 0 is a centre, and the other
 * six values say which petal of the nearest centre a tile is.
 */
export const N = 7
export const SIZE = N * N
export const mod = (n: number): number => ((n % N) + N) % N
export const tileAt = (q: number, r: number): number => mod(r) * N + mod(q)
export const coords = (i: number): [number, number] => [i % N, Math.floor(i / N)]

export const DIRS: readonly [number, number][] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
/** Which way a petal lies from its centre, by q + 3r (mod 7). */
const PETAL: readonly ([number, number] | null)[] = [null, [1, 0], [-1, 1], [0, 1], [0, -1], [1, -1], [-1, 0]]

export const neighbours = (i: number): number[] => {
  const [q, r] = coords(i)
  return DIRS.map(([a, b]) => tileAt(q + a, r + b))
}
export const isCentre = (i: number): boolean => {
  const [q, r] = coords(i)
  return mod(q + 3 * r) === 0
}
export const centreOf = (i: number): number => {
  const [q, r] = coords(i)
  const d = PETAL[mod(q + 3 * r)]
  return d ? tileAt(q - d[0], r - d[1]) : i
}
/** Regions are numbered 0 to 6; region 0 is home, centred on tile 0. */
export const regionOf = (i: number): number => coords(centreOf(i))[1]
export const centreTile = (region: number): number => tileAt(-3 * region, region)
export const petalsOf = (region: number): number[] => neighbours(centreTile(region))

/** The 21 straight lines of seven, each running round the torus and back to its start. */
export const LINES: readonly (readonly number[])[] = [[1, 0], [0, 1], [1, -1]].flatMap(([a, b]) =>
  Array.from({ length: N }, (_, k) => {
    const [q, r] = a ? [0, k] : [k, 0]
    return Array.from({ length: N }, (_, s) => tileAt(q + a * s, r + b * s))
  }),
)
export const linesThrough = (i: number): number[] => LINES.flatMap((l, k) => (l.includes(i) ? [k] : []))
