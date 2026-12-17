// Declarative DOM for the live game. Player text is always inserted as text nodes.
import { bands, band, boardState, impactBoard, labelFor } from "./board.mjs";
import { full, targets } from "./snapshot.mjs";
const nameSize = (name) => Math.min(13, 57 / Math.max(1, name.length));
const fragment = Symbol();
const vectors = new Set([
  "svg",
  "title",
  "g",
  "path",
  "circle",
  "ellipse",
  "polyline",
]);
function h(tag, attrs, ...children) {
  if (typeof tag === "function") return tag(attrs || {});
  const svg = vectors.has(tag);
  const node =
    tag === fragment
      ? document.createDocumentFragment()
      : svg
        ? document.createElementNS("http://www.w3.org/2000/svg", tag)
        : document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null) continue;
    if (key === "onClick") node.addEventListener("click", value);
    else if (key === "style") {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith("--")) node.style.setProperty(prop, String(v));
        else node.style[prop] = v;
      }
    } else {
      const attr =
        key === "className"
          ? "class"
          : svg && /^(stroke|fill)/.test(key)
            ? key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())
            : key;
      node.setAttribute(attr, String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && typeof child !== "boolean") node.append(child);
  }
  return node;
}
const alphabet = {
  A: [126, 9, 9, 9, 126],
  B: [127, 73, 73, 73, 54],
  C: [62, 65, 65, 65, 34],
  D: [127, 65, 65, 65, 62],
  E: [127, 73, 73, 73, 65],
  F: [127, 9, 9, 9, 1],
  G: [62, 65, 73, 73, 122],
  H: [127, 8, 8, 8, 127],
  I: [65, 127, 65],
  J: [32, 64, 65, 63, 1],
  K: [127, 8, 20, 34, 65],
  L: [127, 64, 64, 64, 64],
  M: [127, 2, 12, 2, 127],
  N: [127, 4, 8, 16, 127],
  O: [62, 65, 65, 65, 62],
  P: [127, 9, 9, 9, 6],
  Q: [62, 65, 81, 33, 94],
  R: [127, 9, 25, 41, 70],
  S: [38, 73, 73, 73, 50],
  T: [1, 1, 127, 1, 1],
  U: [63, 64, 64, 64, 63],
  V: [31, 32, 64, 32, 31],
  W: [63, 64, 56, 64, 63],
  X: [99, 20, 8, 20, 99],
  Y: [3, 4, 120, 4, 3],
  Z: [97, 81, 73, 69, 67],
  0: [62, 65, 65, 65, 62],
  1: [66, 127, 64],
  2: [98, 81, 73, 73, 70],
  3: [34, 65, 73, 73, 54],
  4: [24, 20, 18, 127, 16],
  5: [39, 69, 69, 69, 57],
  6: [62, 73, 73, 73, 48],
  7: [1, 113, 9, 5, 3],
  8: [54, 73, 73, 73, 54],
  9: [6, 73, 73, 73, 62],
  "+": [8, 8, 62, 8, 8],
  "-": [8, 8, 8, 8],
  "!": [95],
  ".": [96],
  ",": [64, 32],
  "'": [3],
  ":": [54],
  "?": [2, 1, 81, 9, 6],
  "/": [96, 24, 6, 1],
  " ": [0, 0],
  "\xB7": [8],
  "\u2022": [28, 28],
  "#": [20, 127, 20, 127, 20],
};
function Matrix({ text, align = "Mid" }) {
  let line = "",
    x = 0;
  for (const letter of String(text).toUpperCase().replaceAll("\u2019", "'")) {
    for (const col of alphabet[letter] || alphabet[" "]) {
      for (let y = 0; y < 7; y++)
        if (col & (1 << y))
          line +=
            "M" +
            (x * 10 + 5) +
            " " +
            (y * 10 + 1) +
            "a4 4 0 1 1 0 8a4 4 0 1 1 0 -8";
      x++;
    }
    x++;
  }
  return h(
    "svg",
    {
      className: "matrixType",
      viewBox: "0 0 " + Math.max(10, (x - 1) * 10) + " 70",
      preserveAspectRatio: "x" + align + "YMid meet",
      "aria-hidden": "true",
    },
    h("title", null, text),
    h("path", { fill: "currentColor", d: line }),
  );
}
const colours = {
  S: "#73dbff",
  D: "#53ccff",
  T: "#3ffbb0",
  B25: "#ffb642",
  B50: "#ff9b40",
};
function Bed({ code, wide = false, ...paint }) {
  if (code === "B50") return h("circle", { r: "6.4", ...paint });
  if (code === "B25")
    return h(
      "g",
      null,
      h("path", { d: bands.B25, ...paint, stroke: "none" }),
      h("circle", { r: "6.6", ...paint, fill: "none" }),
      h("circle", { r: "15.65", ...paint, fill: "none" }),
    );
  return h("path", {
    d: wide ? band(...bounds[code], -56, 56) : bands[code],
    ...paint,
  });
}
const bounds = { D: [162, 170], S: [107.5, 161.5], T: [99, 107] };
const dim = band(60, 213, -9.1, 9.1);
const inner = band(76, 171);
function Locator({ goal, wide }) {
  const r = bounds[goal] && bounds[goal].reduce((a, b) => (a + b) / 2);
  return h(
    "g",
    { className: "locator", "data-goal": goal },
    h(Bed, {
      code: goal,
      wide,
      fill: "#ffbc24",
      fillOpacity: ".20",
      stroke: "#ffae36",
      strokeWidth: "2.7",
      strokeOpacity: ".4",
    }),
    h(Bed, {
      code: goal,
      wide,
      fill: "none",
      stroke: "#ffdf70",
      strokeWidth: "1.55",
    }),
    r &&
      !wide &&
      [-1, 1].map((k) =>
        h("path", {
          transform:
            "translate(" +
            [k * (r * 0.157 + 3), -r * 0.987].join(" ") +
            ") scale(" +
            k +
            " 1)",
          d: "M0 0 8 -4.9 8 4.9Z",
          fill: "#ffed88",
          stroke: "#e38617",
          strokeWidth: ".9",
        }),
      ),
  );
}
function Board({ state, hit }) {
  const { value, angle, goal, bull, special, marks } = state;
  const scores = [...new Set(marks)];
  return h(
    "div",
    {
      className:
        "cutaway" +
        (bull ? " bullCamera" : "") +
        (special ? " ringCamera" : ""),
      "aria-hidden": "true",
      "data-sector": value || "bull",
    },
    h(
      "div",
      { className: "boardCamera" },
      h("div", {
        className: "focusPlate",
        style: { transform: "rotate(" + angle + "deg)" },
      }),
      h(
        "svg",
        { className: "bedMap", viewBox: "-224 -224 448 448" },
        !bull &&
          !special &&
          h(
            "g",
            null,
            h("path", {
              d: "M-224 -224 H224 V224 H-224 Z " + dim,
              fillRule: "evenodd",
              fill: "#03143b",
              opacity: ".20",
            }),
            h("path", {
              d: inner,
              fill: "none",
              stroke: "#93d5ff",
              strokeWidth: ".8",
              opacity: ".75",
            }),
            h("path", { d: band(211.4, 214.2), fill: "#66e3ff" }),
          ),
        scores.map((k) =>
          h(
            "g",
            { "data-made": k },
            h(Bed, {
              code: k,
              fill: colours[k],
              fillOpacity: ".10",
              stroke: colours[k],
              strokeWidth: bull ? 0.75 : 1.68,
            }),
            !bull &&
              h("path", {
                d: band(bounds[k][0] + 0.85, bounds[k][1] - 0.85, -8.28, -6.5),
                fill: colours[k],
              }),
          ),
        ),
        goal && h(Locator, { goal, wide: special }),
        hit &&
          bands[hit] &&
          h(
            "g",
            { className: "bedHit", "data-hit": hit },
            h(Bed, {
              code: hit,
              fill: "none",
              stroke: hit === "S" ? "#ffbb46" : colours[hit],
              strokeWidth: bull ? 1.25 : 5.1,
              strokeOpacity: ".68",
            }),
            h(Bed, {
              code: hit,
              fill: "#fff9e8",
              stroke: "#fff",
              strokeWidth: bull ? 0.53 : 1.9,
            }),
          ),
      ),
    ),
    h("div", { className: "lensLight" }),
    h("div", { className: "cameraShade" }),
  );
}
const path = {
  chev: "M9 5l7 7-7 7",
  graph: "M2 19l7-8 5 3 8-10",
  cup: "M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v5m-5 1h10",
};
const Icon = ({ k }) =>
  h(
    "svg",
    {
      className: "icon",
      viewBox: "0 0 24 24",
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
    },
    h("path", { d: path[k] }),
  );
function Face({ i, d }) {
  const el = h("span", { className: "face", "aria-hidden": "true" });
  window.__sqApplyAvatarSprite(el, d.rows[i].avatar);
  return el;
}
function Top() {
  return h(
    "header",
    { className: "top" },
    h("slot", { name: "v2QuickMenu" }),
    h("span", { className: "word" }, "Shateki ", h("em", null, "Quest")),
    h("b", null, h("i", null), " Live"),
    h("div", { className: "space" }),
    h("slot", { name: "v2QuickTv" }),
    h("slot", { name: "v2QuickSound" }),
  );
}
function Shots({ d }) {
  return h(
    "div",
    { className: "shots" },
    d.shots.map((v, j) =>
      h(
        "span",
        {
          className: (v ? v[0] : "") + (j === d.i ? " next" : ""),
        },
        v ||
          (d.i === j ? h(fragment, null, h("i", null), " ", j + 1) : "\u2013"),
      ),
    ),
  );
}
const targetStr = (d) =>
  d.r > 10 ? ["DBL", "TRB", "BULL"][d.r - 11] : d.target;
export function talkingPoint(d) {
  if (d.catchUp) return ["Return", "Catch-up visit"];
  if (d.pending) return ["Return", "Target " + d.pending];
  const kinds = d.shots.slice(0, 2).map((hit) => hit[0]);
  if (d.i === 2 && d.r < 11) {
    if (d.target === "20" && kinds.join("") === "TT") return ["T20", "For 180"];
    const left = ["S", "D", "T"].filter((k) => !kinds.includes(k));
    if (left.length === 1) return [left[0] + d.target, "For Shanghai"];
  }
  const other = Math.max(...d.rows.filter((x) => !x.active).map((x) => x.v));
  const margin = d.active.v - other;
  if (!d.top)
    return d.r === 0
      ? ["Game " + d.game, "Opening round"]
      : ["Game " + d.game, "Level scores"];
  if (!margin) return [d.top, "Level at the top"];
  if (margin > 0) return [d.active.name, "Leads by " + margin];
  const shots =
    d.r < 11
      ? ["S", "D", "T"].map((kind, i) => [
          kind + d.target,
          Number(d.target) * (i + 1),
        ])
      : d.r === 13
        ? [
            ["Outer", 25],
            ["Bull", 50],
          ]
        : [[d.r === 11 ? "D20" : "T20", d.r === 11 ? 40 : 60]];
  const next = shots.find(([, value]) => value > -margin);
  return next ? [next[0], "For the lead"] : [-margin, "Off the lead"];
}
function recents(r) {
  return Array.from({ length: 4 }, (_, i) => Math.max(3, r) - 3 + i);
}
function Table({ d }) {
  const last = recents(d.r);
  return h(
    "div",
    { className: "table" },
    h(
      "div",
      { className: "tableHead" },
      h("b", null, "Player"),
      last.map((r) =>
        h("span", { className: r === d.r ? "now" : "" }, targets[r]),
      ),
      h("b", null, "Total"),
    ),
    d.rows.map((x) =>
      h(
        "div",
        {
          className: x.active ? "hot" : "",
          style: { "--clr": x.colour },
        },
        h(
          "div",
          { className: "person" },
          h(Face, { i: x.idx, d }),
          h(
            "div",
            null,
            h(
              "b",
              {
                title: x.name,
                style: { "--name-columns": Math.max(1, x.name.length) },
              },
              x.name,
            ),
            h("small", null, "GAV ", x.avg),
            x.wins > 0 &&
              h(
                "span",
                { className: "won", "aria-label": x.wins + " games won" },
                x.wins,
              ),
          ),
        ),
        last.map((r) =>
          h(
            "span",
            { className: r === d.r ? "now" : "" },
            x.scores[r] ??
              (!d.finished && d.r === r
                ? h(
                    "span",
                    {
                      className: "waiting",
                      role: "img",
                      "aria-label": "Waiting to throw",
                    },
                    "\u2022\u2022\u2022",
                  )
                : "\xB7"),
          ),
        ),
        h(
          "div",
          { className: "points" + (x.v >= 1e3 ? " large" : "") },
          h("strong", null, x.v),
          x.v === d.top && d.top > 0 && h(Icon, { k: "cup" }),
        ),
      ),
    ),
  );
}
function Race({ d, action }) {
  const scale = Math.max(80, Math.ceil(d.top / 40) * 40);
  const end = Math.max(4, ...d.rows.map((x) => x.totals.length - 1));
  const px = (i) => 6 + i * (338 / end),
    py = (n) => 67 - (n / scale) * 60;
  return h(
    "button",
    {
      type: "button",
      className: "race",
      onClick: () => action("Scores"),
      "aria-label": "Full scorecard and averages",
    },
    h(
      "div",
      { className: "raceHead" },
      h("b", null, h(Icon, { k: "graph" }), " Game race"),
      h(
        "div",
        { className: "legend" },
        d.rows.map((x) =>
          h(
            "span",
            { style: { "--clr": x.colour } },
            h("i", null),
            h("span", null, x.name),
          ),
        ),
      ),
      h(Icon, { k: "chev" }),
    ),
    h(
      "svg",
      {
        className: "chart",
        viewBox: "0 0 350 74",
        preserveAspectRatio: "none",
        "aria-hidden": "true",
      },
      Array.from({ length: end + 1 }, (_, i) =>
        h("path", {
          stroke: "#b0d4ff26",
          strokeDasharray: "2 3",
          d: "M" + px(i) + ",5v63",
        }),
      ),
      [7, 27, 47, 67].map((y) =>
        h("path", { stroke: "#b0d4ff18", d: "M6," + y + "H344" }),
      ),
      d.rows
        .slice()
        .reverse()
        .map((x) =>
          h(
            "g",
            { "data-runner": x.idx, fill: x.colour },
            h("polyline", {
              fill: "none",
              stroke: x.colour,
              strokeWidth: x.active ? 2.8 : 1.8,
              strokeLinejoin: "round",
              points: x.totals.map((n, i) => px(i) + "," + py(n)).join(" "),
            }),
            x.totals.map((n, i) =>
              h("ellipse", {
                cx: px(i),
                cy: py(n),
                rx: i === x.totals.length - 1 ? 3.7 : 2.1,
                ry: i === x.totals.length - 1 ? 3.7 : 2.1,
                stroke: "#050e21",
                strokeWidth: ".9",
              }),
            ),
          ),
        ),
    ),
    h(
      "div",
      { className: "axis" },
      ["0", ...targets.slice(0, end)].map((x) => h("span", null, x)),
    ),
  );
}
function Deck({ d, action }) {
  return h(
    "div",
    { className: "onDeck" },
    d.finished
      ? h(
          fragment,
          null,
          h("span", null, "Classic"),
          h("span", null, "14 rounds"),
        )
      : h(
          fragment,
          null,
          h(
            "span",
            null,
            d.pending
              ? "Return \xB7 " + d.pending
              : d.catchUp
                ? "Catch-up"
                : d.r === 13 && d.p === d.rows.length - 1
                  ? "Final visit"
                  : "Up next",
            " ",
            h(
              "b",
              null,
              !d.pending && !d.catchUp && (d.p < d.rows.length - 1 || d.r < 13)
                ? d.next.name
                : "",
            ),
          ),
          h(
            "span",
            null,
            d.r === 13
              ? "Bull"
              : d.p === d.rows.length - 1
                ? "Next target  " + full[d.r + 1]
                : "Dart  " + (d.i + 1) + " / 3",
          ),
        ),
    h(
      "button",
      { onClick: () => action("Scores") },
      "Scorecard ",
      h(Icon, { k: "chev" }),
    ),
  );
}
function Display({ word, dots, width = 43 }) {
  const n = String(word).length;
  return dots
    ? h(Matrix, { text: word })
    : h(
        "strong",
        {
          style: {
            "--fit": Math.min(11.6, (width * 1.9) / Math.max(n, 1)) + "cqw",
          },
        },
        word,
      );
}
function Hit({ cue: c, matrix }) {
  const text = String(c.value);
  const dots = matrix || /^[+0-9]/.test(text);
  const long = text.length > 12 && !text.includes("...");
  let parts = [text.replace(/\.{3,}/g, "...")];
  if (long) {
    const words = text.split(" "),
      cuts = words.map((_, i) => words.slice(0, i).join(" ").length);
    const split = cuts
      .map((n) => Math.abs(n - text.length / 2))
      .indexOf(Math.min(...cuts.map((n) => Math.abs(n - text.length / 2))));
    if (split > 0)
      parts = [words.slice(0, split).join(" "), words.slice(split).join(" ")];
  }
  return h(
    "span",
    { className: "impact reaction-" + c.type, "aria-hidden": "true" },
    h("span", { className: "glass" }),
    h("span", { className: "reflex" }),
    h(
      "span",
      { className: "impactDecor" },
      c.type === "eyes"
        ? h("span", { className: "eyes" }, h("i", null), h("i", null))
        : c.type === "bull"
          ? h("span", { className: "rings" })
          : c.type === "sea"
            ? h("span", { className: "waves" })
            : h("span", { className: "slashes" }),
    ),
    h(
      "span",
      { className: "signal" + (c.scored ? " noHeader" : "") },
      c.top && h("small", null, c.top),
      h(
        "span",
        {
          className:
            "impactWord " +
            (dots ? "digits " : "") +
            (parts.length > 1 ? "two" : ""),
        },
        parts.map((word, i) => h(Display, { word, dots })),
      ),
      h("b", null, c.caption),
    ),
  );
}
function Story({ s, matrix }) {
  const n = s.headline?.length || 0;
  return h(
    "span",
    {
      className: "analysisLine",
      style: {
        "--headline": Math.min(5.76, 84 / Math.max(1, n)) + "cqw",
        "--sub":
          Math.min(2.81, 68 / Math.max(1, s.subline?.length || 1)) + "cqw",
      },
      "aria-hidden": "true",
    },
    h("span", { className: "glass" }),
    h(
      "span",
      { className: "analysisType" },
      h("span", { className: "bar" }, h("i", null), h("i", null), h("i", null)),
      matrix && n <= 12
        ? h(Matrix, { text: s.headline })
        : h(
            "strong",
            {
              style: {
                fontSize:
                  "min(" +
                  Math.min(7.65, 157 / Math.max(n, 1)) +
                  "cqw, 3.8cqh)",
              },
            },
            s.headline,
          ),
      h("b", null, s.subline),
    ),
  );
}
function Result({ cue, matrix, past = false }) {
  if (!cue?.life) return null;
  return h(
    "div",
    {
      className: past ? "resultWindow departed" : "resultWindow present",
      style: { "--hit": cue.hue },
      "aria-hidden": "true",
    },
    h(Hit, { cue, matrix }),
    !cue.champion && cue.stories.map((s, i) => h(Story, { s, matrix })),
  );
}
function Celebration({ winner }) {
  return h(
    "div",
    {
      className: "celebration",
      "data-winner": winner.name,
      "aria-hidden": "true",
    },
    h(
      "div",
      { className: "winnerStage" },
      h("div", { className: "victoryLights" }),
      h("div", { className: "winnerPortrait" }),
      h("div", { className: "goldSweep" }),
      h(
        "div",
        { className: "streamers" },
        Array.from({ length: 18 }, (_, i) =>
          h("i", {
            style: {
              left: ((i * 37) % 100) + "%",
              top: -18 - ((i * 13) % 47) + "%",
            },
          }),
        ),
      ),
    ),
  );
}
function Note({ point }) {
  const length = String(point[0]).length * 1.28 + point[1].length;
  return h(
    "div",
    {
      className: "broadcastNote",
      style: { "--note": Math.min(1, 16 / Math.max(1, length)) },
    },
    h("span", null, h("b", null, point[0]), " ", point[1]),
  );
}
function Target({ text, old }) {
  const special = text.length > 2;
  return h(
    "div",
    { className: "target" },
    h(
      "div",
      { className: "silk" },
      h("div", { className: "ribbon" }),
      h("div", { className: "colourHit" }),
      h("i", null),
    ),
    h("span", { className: "targetRule" }),
    h("small", null, "Target"),
    h(
      "span",
      { className: "numberTrack" },
      h("strong", { className: special ? "special" : "" }, text),
      old &&
        old !== text &&
        h(
          "b",
          {
            className: "oldTarget" + (old.length > 2 ? " special" : ""),
            "aria-hidden": "true",
          },
          old,
        ),
    ),
  );
}
function Broadcast({ d, op, reduced, matrix, toggle, point, cue, past }) {
  const target = targetStr(d);
  const oldTarget = d.roll
    ? labelFor(d.roll.was)
    : d.from
      ? labelFor(d.from.data.r)
      : null;
  const current = boardState(d, point);
  const impact = impactBoard(d, op, d.from?.point);
  const outgoing = d.from && d.from.data;
  const earlier =
    impact?.state || (outgoing && boardState(outgoing, d.from.point || []));
  const change =
    earlier &&
    (earlier.value !== current.value ||
      earlier.special !== current.special ||
      cue.hand);
  const rank = 1 + d.rows.filter((x) => x.v > d.active.v).length;
  const cueName = d.catchUp ? "Catch-up" : d.pending ? "Returning" : "To throw";
  const finalVisit = d.r === 13 && d.p === d.rows.length - 1;
  const tied = d.finished && d.rows.filter((x) => x.active).length > 1;
  const winner = d.rows.find((x) => x.active);
  const champion = d.finished && !tied ? winner : null;
  const displayName = d.finished
    ? tied
      ? "Level"
      : winner.name
    : d.active.name;
  const hold =
    !champion && cue.scored && cue.hand && outgoing && !reduced && !matrix;
  const label = d.finished
    ? tied
      ? "Level scores"
      : winner.name + " wins"
    : "" + d.active.name + " to throw. Target " + d.target;
  return h(
    "section",
    {
      className:
        "hero onAir" +
        (!current.bull ? " keepBed" : "") +
        (champion ? " win" : "") +
        ((matrix ? " ledMode" : "") + (reduced ? " still" : "")),
      style: { "--hit": cue.hue, "--player": d.active.colour },
    },
    h(
      "div",
      { className: "meta" },
      h(
        "span",
        null,
        "Classic ",
        h("i", null),
        " Game ",
        d.game,
        d.firstTo > 1 ? "  /  FT" + d.firstTo : "",
      ),
      h("span", { className: "ledSwitch" }, h("em", null), "LED"),
      h(
        "span",
        { className: "roundLabel" },
        "Round ",
        h("b", null, d.r + 1),
        " / 14",
      ),
      h(
        "span",
        { className: "track" },
        h("i", {
          style: {
            width:
              (d.finished
                ? 100
                : ((d.r + (d.p + d.i / 3) / d.rows.length) / 14) * 100) + "%",
          },
        }),
      ),
    ),
    h(
      "div",
      { className: "flightStage" },
      h("div", { className: "atmo" }),
      h("div", { className: "streaks" }),
      h("div", { className: "beam" }),
      h("div", { className: "lamps" }),
      h("div", { className: "flare" }),
      !matrix && h(Board, { state: current, hit: change ? null : impact?.hit }),
      !matrix &&
        change &&
        !reduced &&
        h(
          "div",
          { className: "outgoingBoard", "aria-hidden": "true" },
          h(Board, { state: earlier, hit: impact?.hit }),
        ),
      champion && h(Celebration, { winner: champion }),
      h("span", { className: "seam" }),
      matrix &&
        !champion &&
        h(
          "div",
          { className: "statistics" },
          d.finished
            ? h(
                "span",
                { className: "statLine" },
                h("small", null, "Final score"),
                h(Matrix, { text: d.top }),
                h("b", null, "Game ", d.game),
              )
            : h(
                fragment,
                null,
                h("div", { className: "glass" }),
                h(
                  "span",
                  { className: "statLine" },
                  h(
                    "small",
                    null,
                    "Position\u3000",
                    rank,
                    " / ",
                    d.rows.length,
                  ),
                  h(Matrix, { text: d.active.v }),
                  h("b", null, "Game total"),
                ),
                h(
                  "span",
                  { className: "statLine" },
                  h("small", null, d.active.name, "\u3000 /\u3000 Game"),
                  h(Matrix, { text: d.active.avg }),
                  h("b", null, "3-dart average"),
                ),
                h(
                  "span",
                  { className: "statLine" },
                  h("small", null, finalVisit ? "Last visit" : "Up next"),
                  h(Matrix, { text: finalVisit ? d.active.name : d.next.name }),
                  h(
                    "b",
                    null,
                    finalVisit ? "Final round" : d.next.v + " points",
                  ),
                ),
              ),
        ),
      cue.life > 0 && !reduced && h(Result, { cue: past, matrix, past: true }),
      h(Result, { cue, matrix }),
      h("div", { className: "scoreEdge" }),
      h(
        "div",
        {
          className: "lead",
          style: { "--nameSize": nameSize(displayName) },
        },
        h(
          "small",
          null,
          champion ? "Game winner" : d.finished ? "Game complete" : cueName,
        ),
        h("strong", null, displayName),
        matrix &&
          h(
            "span",
            { className: "dotName" },
            h(Matrix, { text: displayName, align: "Min" }),
          ),
      ),
      h(Note, { point }),
      hold &&
        h(
          "div",
          { className: "handHold", "aria-hidden": "true" },
          h(
            "div",
            {
              className: "lead",
              style: {
                "--nameSize": nameSize(outgoing.active.name),
              },
            },
            h(
              "small",
              null,
              outgoing.catchUp
                ? "Catch-up"
                : outgoing.pending
                  ? "Returning"
                  : "To throw",
            ),
            h("strong", null, outgoing.active.name),
          ),
          h(Note, { point: d.from.point }),
        ),
      h("div", { className: "wipe" }, h("i", null), h("i", null), h("i", null)),
      h(
        "div",
        { className: "speed" },
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null),
      ),
    ),
    d.finished
      ? h(
          "div",
          { className: "ticket resultBar" },
          h(
            "small",
            null,
            tied ? "Level scores" : d.decided ? "Won on" : "Won by",
          ),
          h(
            "strong",
            null,
            tied
              ? "Decider"
              : d.decided
                ? "Shootout"
                : d.top -
                  Math.max(...d.rows.filter((x) => !x.active).map((x) => x.v)),
          ),
          h("small", null, "Final score"),
          h("strong", null, d.top),
        )
      : h(
          "div",
          { className: "ticket" },
          h(
            "div",
            { className: "visitDarts" },
            h("small", null, "Dart ", d.i + 1, " of 3"),
            h(Shots, { d }),
          ),
          h(
            "div",
            { className: "visit" },
            h("small", null, "Visit"),
            h("strong", null, d.total),
          ),
          h(Target, { text: target, old: oldTarget }),
          h(
            "div",
            { className: "sparkMask" },
            h("div", { className: "electric" }),
          ),
        ),
    h("button", {
      className: "changeBoard",
      "aria-label": "Dot-matrix display. " + label + ". " + point.join(" "),
      "aria-pressed": matrix,
      onClick: toggle,
      title: matrix ? "Show live board" : "Show dot-matrix display",
    }),
  );
}
export function render(d, op, cue, past, point, matrix, reduced, action) {
  const toggle = () => action("LED");
  const article = h(
    "article",
    {
      className:
        "game g0" +
        (d.r === 11 || d.r === 12 ? " isSector" : "") +
        (d.rows.length >= 5 ? " five" : ""),
      style: { "--count": d.rows.length },
    },
    h(
      "div",
      { className: "inside" },
      h(Top, null),
      h(
        "div",
        { className: "feature" },
        h(Broadcast, {
          ...{ d, op, reduced, matrix, toggle, point, cue, past },
        }),
      ),
      h("main", null, h(Table, { d }), h(Race, { d, action })),
      h(Deck, { d, action }),
    ),
  );
  const winner = article.querySelector(".winnerPortrait");
  if (winner)
    window.__sqApplyCelebrationSprite(
      winner,
      d.rows.find((x) => x.active).avatar,
    );
  return article;
}
