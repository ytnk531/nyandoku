export const FUR = "#2b2725";
export const INK = "#5c3d32";
export const CREAM = "#fffaf0";
export const EAR = "#ffb3a8";
export const IRIS = "#c9d07c";
export const PUPIL = "#1b1512";
export const NOSE = "#faa69b";

/** Traced from the reference bicolor face so the ears stay part of the head. */
export const CAT_SILHOUETTE =
  "M 33.50 15.50 Q 35.00 15.50 36.38 15.75 Q 37.75 16.00 40.00 14.63 Q 42.25 13.25 46.25 10.25 Q 50.25 7.25 52.63 8.00 Q 55.00 8.75 55.50 11.75 Q 56.00 14.75 55.88 17.50 Q 55.75 20.25 55.50 22.50 Q 55.25 24.75 54.88 26.88 Q 54.50 29.00 55.00 30.63 Q 55.50 32.25 55.88 33.88 Q 56.25 35.50 56.25 37.13 Q 56.25 38.75 57.38 40.75 Q 58.50 42.75 56.75 44.13 Q 55.00 45.50 54.13 47.00 Q 53.25 48.50 52.13 49.88 Q 51.00 51.25 49.75 52.25 Q 48.50 53.25 47.00 54.00 Q 45.50 54.75 43.88 55.25 Q 42.25 55.75 40.75 56.13 Q 39.25 56.50 37.88 56.75 Q 36.50 57.00 35.00 57.13 Q 33.50 57.25 32.00 57.25 Q 30.50 57.25 29.00 57.13 Q 27.50 57.00 26.13 56.75 Q 24.75 56.50 23.25 56.13 Q 21.75 55.75 20.13 55.25 Q 18.50 54.75 17.00 54.00 Q 15.50 53.25 14.25 52.25 Q 13.00 51.25 11.88 49.88 Q 10.75 48.50 9.88 47.00 Q 9.00 45.50 7.25 44.13 Q 5.50 42.75 6.50 40.75 Q 7.50 38.75 7.63 37.13 Q 7.75 35.50 8.13 33.88 Q 8.50 32.25 9.00 30.63 Q 9.50 29.00 9.00 26.88 Q 8.50 24.75 8.25 22.38 Q 8.00 20.00 8.00 17.38 Q 8.00 14.75 8.50 11.75 Q 9.00 8.75 11.38 8.00 Q 13.75 7.25 17.75 10.38 Q 21.75 13.50 24.00 14.75 Q 26.25 16.00 27.63 15.75 Q 29.00 15.50 30.50 15.50 Q 32.00 15.50 33.50 15.50 Z";

export const WHITE_BLAZE =
  "M32 23.2 C29.2 27.2 25.4 32.4 22.6 37.2 C19.6 42.2 19.2 47.6 23.2 52.4 C26.6 56.2 30 57.4 32.2 57.4 C34.6 57.4 38 56.2 41.2 52.4 C45.2 47.6 44.8 42.2 41.8 37.2 C39 32.4 35.2 27.2 32.4 23.2 C32.2 24.6 32.1 24.6 32 23.2 Z";

export const PINK_LEFT = "M12.2 15.2 C11.2 18.6 12.4 23.2 15.6 24.6 C18.6 25.8 20.2 22.4 19.4 18.2 C18.6 14.2 15.8 11.6 13.6 12.4 C12.6 12.8 12.4 13.8 12.2 15.2 Z";
export const PINK_RIGHT = "M51.8 15.2 C52.8 18.6 51.6 23.2 48.4 24.6 C45.4 25.8 43.8 22.4 44.6 18.2 C45.4 14.2 48.2 11.6 50.4 12.4 C51.4 12.8 51.6 13.8 51.8 15.2 Z";

export const LEFT_EYE = { cx: 21.3, cy: 37.2, r: 4.85 };
export const RIGHT_EYE = { cx: 42.7, cy: 37.2, r: 4.85 };

export const MOUTH_CALM = "M26.4 46.7 Q29.2 50.1 32.05 45.7 Q34.9 50.1 37.7 46.7";
export const WHISKER_PATHS = [
  "M9.4 39.6 L17.6 41.2",
  "M8.8 42.8 L17.8 43.2",
  "M9.8 45.8 L18.2 44.6",
  "M54.6 39.4 L46.4 41",
  "M55.2 42.6 L46.2 43",
  "M54.2 45.6 L45.8 44.4",
];

export function renderCalmIcon(size: number, background: string, radius: number, scale: number): string {
  const offset = ((1 - scale) / 2) * 64;
  const eye = (cx: number, cy: number) => `
    <circle cx="${cx}" cy="${cy}" r="4.85" fill="${IRIS}"/>
    <circle cx="${cx}" cy="${cy + 0.22}" r="3.88" fill="${PUPIL}"/>
    <circle cx="${cx - 0.3}" cy="${cy - 1.05}" r="1.05" fill="#fffdf8"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${radius}" fill="${background}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <path d="${CAT_SILHOUETTE}" fill="${FUR}"/>
    <path d="${WHITE_BLAZE}" fill="${CREAM}"/>
    <path d="${PINK_LEFT}" fill="${EAR}"/>
    <path d="${PINK_RIGHT}" fill="${EAR}"/>
    ${eye(LEFT_EYE.cx, LEFT_EYE.cy)}
    ${eye(RIGHT_EYE.cx, RIGHT_EYE.cy)}
    <ellipse cx="32.05" cy="43.05" rx="2.25" ry="1.3" fill="${NOSE}"/>
    <path d="M32.05 44.2 V45.45" fill="none" stroke="${INK}" stroke-width="1.05" stroke-linecap="round"/>
    <path d="${MOUTH_CALM}" fill="none" stroke="${INK}" stroke-width="1.35" stroke-linecap="round"/>
    <g fill="none" stroke="#5a4036" stroke-width="0.7" stroke-linecap="round">
      ${WHISKER_PATHS.map((d) => `<path d="${d}"/>`).join("")}
    </g>
    <path d="${CAT_SILHOUETTE}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
  </g>
</svg>`;
}
