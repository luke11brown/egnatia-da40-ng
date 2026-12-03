/**
 * Where a latitude/longitude is on the Slovenian VFR chart, and back.
 *
 * The chart (Slovenia Control, 1:250 000, 12th edition 2026) is Transverse Mercator, UTM zone 33,
 * central meridian 15° E (printed on its back). WGS84 → UTM by Krüger's series (mm-accurate in a zone),
 * then UTM metres → chart pixels by an affine transform fitted to the 78 printed 15′ graticule crosses
 * (residual 0.017 pt at worst, about 2 m on the ground). Pixels are those of the 300 dpi render the tiles
 * are cut from (11 930 × 8 268).
 */
const a = 6378137;
const f = 1 / 298.257223563;
const n = f / (2 - f);
const e = Math.sqrt(f * (2 - f));
const A = (a / (1 + n)) * (1 + (n * n) / 4 + n ** 4 / 64);
const alpha = [n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16, (13 * n * n) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
const beta = [n / 2 - (2 * n * n) / 3 + (37 * n ** 3) / 96, (n * n) / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
const delta = [2 * n - (2 * n * n) / 3 - 2 * n ** 3, (7 * n * n) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
const K0 = 0.9996;
const LON0 = 15;
const FE = 500000;
const rad = Math.PI / 180;

export interface LatLon { lat: number; lon: number }
export interface Pt { x: number; y: number }

export function toUtm({ lat, lon }: LatLon): { E: number; N: number } {
  const phi = lat * rad;
  const lam = (lon - LON0) * rad;
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam));
  const eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let E = eta;
  let N = xi;
  for (let j = 1; j <= 3; j++) {
    E += alpha[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    N += alpha[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
  }
  return { E: FE + K0 * A * E, N: K0 * A * N };
}

export function fromUtm({ E, N }: { E: number; N: number }): LatLon {
  const xi = N / (K0 * A);
  const eta = (E - FE) / (K0 * A);
  let xi1 = xi;
  let eta1 = eta;
  for (let j = 1; j <= 3; j++) {
    xi1 -= beta[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    eta1 -= beta[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  let phi = chi;
  for (let j = 1; j <= 3; j++) phi += delta[j - 1] * Math.sin(2 * j * chi);
  const lam = Math.atan2(Math.sinh(eta1), Math.cos(xi1));
  return { lat: phi / rad, lon: LON0 + lam / rad };
}

/** UTM metres → chart pixels (fit to the graticule crosses). */
const M = { a: 0.047257826410895175, b: -9.86489589708151e-7, c: -17594.431919408784,
  d: -1.143890853539642e-6, e: -0.047257739344603415, f: 245418.28607241335 };
const DET = M.a * M.e - M.b * M.d;

export const CHART = { width: 11930, height: 8268, maxZoom: 6, tile: 256, dpi: 300, scale: 250000 } as const;

export function toChart(ll: LatLon): Pt {
  const { E, N } = toUtm(ll);
  return { x: M.a * E + M.b * N + M.c, y: M.d * E + M.e * N + M.f };
}

export function fromChart({ x, y }: Pt): LatLon {
  const X = x - M.c;
  const Y = y - M.f;
  return fromUtm({ E: (M.e * X - M.b * Y) / DET, N: (M.a * Y - M.d * X) / DET });
}

/** 46°28′48″ N style, seconds rounded. */
export function dms(v: number, pos: string, neg: string, degDigits: number): string {
  const h = v < 0 ? neg : pos;
  let s = Math.round(Math.abs(v) * 3600);
  const d = Math.floor(s / 3600); s -= d * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  return `${String(d).padStart(degDigits, '0')}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″ ${h}`;
}
export const fmtLatLon = ({ lat, lon }: LatLon) => `${dms(lat, 'N', 'S', 2)}  ${dms(lon, 'E', 'W', 3)}`;
