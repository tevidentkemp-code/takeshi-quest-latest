// This order is also used by the physical model in art/board_hd.py.
const sectors = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
];
export const labelFor = (r) =>
  r < 11 ? String(10 + r) : ["DBL", "TRB", "BULL"][r - 11];
// Work in millimetres relative to the centre of the board.
export function band(r, R, from = -8.86, to = 8.86) {
  const pt = (radius, deg) =>
    [
      radius * Math.sin((deg * Math.PI) / 180),
      -radius * Math.cos((deg * Math.PI) / 180),
    ]
      .map((n) => n.toFixed(3))
      .join(" ");
  const large = to - from > 180 ? 1 : 0;
  return (
    "M" +
    pt(R, from) +
    "A" +
    R +
    " " +
    R +
    " 0 " +
    large +
    " 1 " +
    pt(R, to) +
    "L" +
    pt(r, to) +
    "A" +
    r +
    " " +
    r +
    " 0 " +
    large +
    " 0 " +
    pt(r, from) +
    "Z"
  );
}
// Two half-arcs keep the end points distinct at any SVG precision.
const ring = (r, R) => band(r, R, -180, 0) + " " + band(r, R, 0, 180);
export const bands = {
  D: band(162, 170),
  S: band(107.5, 161.5),
  T: band(99, 107),
  B25: ring(6.6, 15.65),
  B50: ring(0.01, 6.4),
};
// First paint and offline fallback. The vector plate uses the exact origin,
// radii and rotation of the HD plate and the animated scoring overlay.
// Build it once per screen, never on the dart input path.
export function boardUnderlay() {
  const face = sectors.map((n, i) => {
    const bed = i % 2 ? "#e8d9b7" : "#20252b";
    const stripe = i % 2 ? "#138760" : "#cb332d";
    return `<g transform="rotate(${18 * i})">
      <path fill="${bed}" d="${band(15.9, 162, -9, 9)}"/>
      <path fill="${stripe}" d="${band(99, 107, -9, 9)} ${band(162, 170, -9, 9)}"/>
      <text y="-182" fill="#fff9e8" stroke="none">${n}</text>
    </g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-224 -224 448 448"
      text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="22"
      stroke="#c1bec0" stroke-width=".68" stroke-linejoin="round">
    <circle r="219" fill="#11151e"/>
    <circle r="190" fill="none" stroke="#767880" stroke-width=".7"/>
    ${face.join("")}
    <circle r="15.9" fill="#12845b"/>
    <circle r="6.45" fill="#cf322e"/>
  </svg>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

export function boardState(d, point) {
  const standard = d.r < 11,
    bull = d.r === 13,
    special = !standard && !bull;
  const suggestion = /^([SDT])(\d+)$/.exec(point[0]);
  const last = d.shots
    .slice(0, d.i)
    .filter((x) => /^[TD]\d+$/.test(x))
    .at(-1);
  const value = standard
    ? d.r + 10
    : special
      ? Number(last?.slice(1) || suggestion?.[2] || 20)
      : 0;
  const marks = d.shots
    .slice(0, d.i)
    .filter((x) => x && x !== "X" && x !== "BO")
    .filter((x) => !special || Number(x.slice(1)) === value)
    .map((x) => (bull ? x : x[0]));
  const goal = standard
    ? suggestion?.[1]
    : bull
      ? point[0] === "Bull"
        ? "B50"
        : point[0] === "Outer"
          ? "B25"
          : null
      : d.r === 11
        ? "D"
        : "T";
  return {
    value,
    angle: bull ? 0 : -18 * sectors.indexOf(value),
    goal,
    bull,
    special,
    marks,
  };
}

// A second throw may arrive inside the target's quarter-second change.
// Continue on the original clock. Undo runs the same path backwards.
export function targetMotion(before, after, op, prior, elapsed) {
  const age = (prior?.age || 0) + elapsed;
  const ongoing = prior && age < 24;
  if (before === after) return ongoing ? { ...prior, age } : null;
  if (ongoing && prior.was === after && age < 15)
    return { was: before, direction: -prior.direction, age: 15 - age };
  return { was: before, direction: op === "Undo" ? -1 : 1, age: 0 };
}

// Derive the camera that actually took the shot. A third dart can commit
// the next target (or next player) before the broadcast graphic starts.
export function impactBoard(d, op, point = []) {
  const prev = d.prev;
  if (
    !op ||
    op === "start" ||
    op === "Undo" ||
    !prev?.lastPoints ||
    prev.missing
  )
    return null;
  const token = prev.token;
  const hit = token.startsWith("B") ? token : token[0];
  if (!bands[hit]) return null;
  const shots = prev.visit;
  const state = boardState({ r: prev.round, shots, i: shots.length }, point);
  return { state, hit, token };
}
