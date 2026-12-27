// Walk-On uses the actual match rail and throwpad. Swapping back to the
// detailed scorecard keeps its scroll position, controls and DMD intact.
import { eligible, isWalkOnMatch, snapshot } from "./snapshot.mjs";
import { render, talkingPoint } from "./view.mjs";
import { callFor } from "./call.mjs";
import { boardUnderlay, targetMotion } from "./board.mjs";
import { direct } from "./motion.mjs";
import { prepareRace, fitRaceLabels } from "./race.mjs";

const body = document.body;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const screenFit = matchMedia("(min-height: 490px) and (min-width: 300px)");
const host = document.createElement("div");
host.id = "sqWalkOn";
host.hidden = true;
const root = host.attachShadow({ mode: "open" });
const region = document.createElement("div");
region.setAttribute("role", "status");
region.className = "announcement";
const back = document.createElement("button");
back.id = "sqReturnToLive";
back.type = "button";
back.textContent = "‹ Live";
const game = document.getElementById("game");
const panel = document.getElementById("liveV2Panel");
const pad = document.getElementById("padBar");
const stories = new WeakMap();
let ready = false,
  scheduled = false,
  details = false,
  fromMenu = false,
  menuOpen = false,
  matrix = false;
let model = null,
  frame,
  player,
  token,
  rail,
  match,
  indicator;
const plotResize = new ResizeObserver(([entry]) => {
  if (entry.target.isConnected)
    fitRaceLabels(entry.target, entry.contentRect.height);
});
const byId = (id) => document.getElementById(id);
const utilities = ["v2QuickMenu", "v2QuickTv", "v2QuickSound"];
function styleSheet(parent, file, retry = true) {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "./assets/walk-on/" + file + ".css?v=3.12.01";
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      if (retry) resolve(styleSheet(parent, file, false));
      else reject(new Error("Could not load " + file));
    };
    parent.append(link);
  });
}
function init() {
  body.append(host);
  root.append(region);
  host.style.setProperty("--board-underlay", boardUnderlay());
  const observer = new ResizeObserver(() =>
    host.style.setProperty("--controls", pad.offsetHeight + "px"),
  );
  observer.observe(pad);
  return Promise.all([
    styleSheet(document.head, "controls"),
    styleSheet(root, "screen"),
  ])
    .then(() => {
      ready = true;
      refresh();
    })
    .catch(fallback);
}

// Request the photograph during throw order. A slow or failed request must
// never block showing the board or recording a throw.
let photo;
function prepare() {
  if (photo || !screenFit.matches || !isWalkOnMatch(state)) return;
  photo = new Image();
  photo.decoding = "async";
  photo.onerror = () => { photo = null; };
  photo.src = "./assets/walk-on/focus.webp";
}
function release() {
  plotResize.disconnect();
  cancelAnimationFrame(frame);
  player?.reset();
  player = null;
  model = null;
  host.hidden = true;
  if (rail) {
    for (const btn of [...host.children]) {
      btn.removeAttribute("slot");
      if (rail.isConnected) rail.append(btn);
      else btn.remove();
    }
    rail = null;
    game.inert = false;
  }
  body.classList.remove("sq-walk-on");
}
function fallback(error) {
  release();
  back.remove();
  console.warn("[Walk-On] Display unavailable. Scorecard retained.", error);
}
function action(key, menu = false) {
  if (key === "Scores") {
    fromMenu = menu;
    details = true;
    refresh();
    requestAnimationFrame(() => back.focus({ preventScroll: true }));
  } else {
    matrix = !matrix;
    model = null;
    refresh();
    requestAnimationFrame(() =>
      root.querySelector(".changeBoard")?.focus({ preventScroll: true }),
    );
  }
}
back.addEventListener("click", () => {
  details = false;
  refresh();
  requestAnimationFrame(() =>
    (fromMenu ? byId("v2QuickMenu") : root.querySelector(".race"))?.focus({
      preventScroll: true,
    }),
  );
});
function mount() {
  const current = panel.querySelector(".v2QuickRail");
  if (rail && rail !== current) release();
  if (!current) return false;
  if (!rail) {
    const buttons = utilities.map((id) => current.querySelector("#" + id));
    if (buttons.some((b) => !b)) return false;
    rail = current;
    for (const btn of buttons) {
      btn.slot = btn.id;
      host.append(btn);
    }
    game.inert = true;
    body.classList.add("sq-walk-on");
    host.style.setProperty("--controls", pad.offsetHeight + "px");
    host.hidden = false;
  }
  return true;
}
// Only accepted changes start a cue. A background refresh cannot replay it.
// Batch synchronous multi-miss and Quick Entry updates before painting.
function refresh() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    try {
      sync();
    } catch (error) {
      fallback(error);
    }
  });
}
function sync() {
  if (
    typeof state === "undefined" ||
    !eligible(state) ||
    // A new match can replace the roster before its score grid exists.
    !Array.isArray(state.history) ||
    !state.players.every(
      (_, idx) => state.score?.[idx]?.[state.currentRound]?.darts,
    ) ||
    !screenFit.matches ||
    body.classList.contains("sq-tv-mode-on") ||
    panel.hidden ||
    !pad.querySelector("button")
  ) {
    if (rail) release();
    back.remove();
    return;
  }
  if (token !== state.__gameToken || match !== state) {
    token = state.__gameToken;
    match = state;
    model = null;
    details = false;
    matrix = false;
  }
  if (!ready) return;
  if (details) {
    if (rail) release();
    if (!back.isConnected) byId("sqDmdTopBar").prepend(back);
    return;
  }
  back.remove();
  if (!mount()) return;
  const last = state.history.at(-1);
  const count = state.history.length;
  const feed = stories.get(last?.throw);
  const key = [
    count,
    state.currentPlayer,
    state.currentRound,
    state.currentDart,
    state.finished,
    state._decider?.winner,
    state.match.gameNumber,
    ...state.players.map((p) =>
      [p.name, p.avatar_id, window.sqPortraitFor?.(p.id)].join(":"),
    ),
  ].join("|");
  const same = model && model.last === last && key === model.key;
  if (same && model.feed === feed) return;
  const now = performance.now();
  const changed = model && model.last !== last;
  const op = same
    ? model.op
    : !model
      ? "start"
      : !changed
        ? ""
        : count < model.count
          ? "Undo"
          : last?.type
            ? "Skip"
            : last?.throw?.bounceOut
              ? "BounceOut"
              : last?.throw?.kind;
  const beats = same
    ? { ...model.d.feed, ...feed }
    : {
        ...feed,
        beforeRound: model?.d.r,
        beforePlayer: model?.d.p,
        count: Math.max(1, count - (model?.count || 0)),
      };
  const d = snapshot(state, beats);
  const winner = d.rows.filter((x) => x.active);
  const point = d.finished
    ? winner.length === 1
      ? ["GAV", winner[0].avg]
      : ["Tie", "Decider"]
    : talkingPoint(d);
  let start = now,
    past = null;
  if (same) {
    start = model.start;
    d.from = model.d.from;
    d.roll = model.d.roll;
    past = model.past;
  } else if (model && op) {
    const age = (now - model.start) * 0.06;
    const { from, ...previous } = model.d;
    d.from = { data: previous, point: model.point, age };
    d.roll = targetMotion(previous.r, d.r, op, previous.roll, age);
    if (age < 620) past = model.cue;
  }
  const cue = callFor(d, op);
  const still = reduced.matches;
  const view = render(d, op, cue, past, point, matrix, still, action);
  cancelAnimationFrame(frame);
  player?.reset();
  const focus = root.activeElement;
  const old = root.querySelector(".game");
  if (old) old.replaceWith(view);
  else root.append(view);
  if (focus)
    view
      .querySelector(focus.matches(".changeBoard") ? ".changeBoard" : ".race")
      ?.focus({ preventScroll: true });
  if (!same)
    region.textContent = d.finished
      ? winner.length === 1
        ? winner[0].name + " wins. " + d.top + " points."
        : "Level scores. Checking the result."
      : [
          cue.value,
          cue.caption,
          d.active.name,
          "Target " + d.target,
          "Dart " + (d.i + 1),
          "Visit " + d.total,
          "Total " + d.active.v,
        ]
          .filter(Boolean)
          .join(". ");
  const plot = view.querySelector(".racePlot");
  plotResize.disconnect();
  plotResize.observe(plot);
  const race = prepareRace(plot, d, still || !op ? null : model?.race, now);
  model = { key, last, count, start, d, point, cue, past, op, feed, race };
  player = direct(
    view.querySelector(".hero"),
    d,
    cue,
    op,
    matrix,
    true,
    still,
    past,
  );
  indicator =
    !d.finished &&
    d.deadline &&
    view.querySelector(".flightStage > .lead small");
  draw(now);
}
function draw(now) {
  try {
    if (!model || !player || document.hidden || menuOpen) return;
    if (match !== state || token !== state.__gameToken) {
      refresh();
      return;
    }
    const age = Math.max(0, (now - model.start) * 0.06);
    player.draw(now * 0.06, age);
    model.race.draw(now);
    if (indicator) {
      const value =
        "Return " +
        Math.max(0, Math.ceil((model.d.deadline - Date.now()) / 1000)) +
        "s";
      if (indicator.textContent !== value) indicator.textContent = value;
    }
    if (
      model.race.moving ||
      age < player.length + 5 ||
      (!reduced.matches && !model.d.finished) ||
      indicator
    )
      frame = requestAnimationFrame(draw);
  } catch (error) {
    fallback(error);
  }
}
function resume() {
  cancelAnimationFrame(frame);
  refresh();
  if (!document.hidden && model) frame = requestAnimationFrame(draw);
}
// A Game Menu covers the board. Stop painting underneath it, then pick up
// at the current match time, including any score accepted while it was open.
new MutationObserver(() => {
  const open = !!body.querySelector(":scope > .sq-menu106-bd");
  if (open === menuOpen) return;
  menuOpen = open;
  if (open) cancelAnimationFrame(frame);
  else if (rail) resume();
}).observe(body, { childList: true });
document.addEventListener("visibilitychange", resume);
window.addEventListener("pageshow", resume);
screenFit.addEventListener("change", refresh);
reduced.addEventListener("change", () => {
  model = null;
  refresh();
});
// Do not observe the effects of our own mount/release cycle. In particular,
// a rejected render during throw order must not re-queue itself in a loop.
function route() {
  return [
    body.dataset.page,
    body.classList.contains("sq-tv-mode-on"),
    body.classList.contains("livev2-on"),
    body.classList.contains("livev3-on"),
  ].join("/");
}
let lastRoute = route();
new MutationObserver(() => {
  const current = route();
  if (current === lastRoute) return;
  lastRoute = current;
  refresh();
}).observe(body, {
  attributes: true,
  attributeFilter: ["data-page", "class"],
});
window.SQWalkOn = {
  prepare,
  refresh,
  get awaitingLayout() {
    return !ready && screenFit.matches && eligible(state);
  },
  get canShowScorecard() {
    return !host.hidden && eligible(state) && !state.match.tournamentType;
  },
  showScorecard() {
    if (this.canShowScorecard) action("Scores", true);
  },
  commentary(dart, story) {
    stories.set(dart, { ...stories.get(dart), ...story });
    if (dart === model?.last?.throw) refresh();
  },
  complete(overlay) {
    if (!eligible(state)) return;
    details = false;
    overlay.classList.add("sq-walk-result");
    refresh();
  },
};
// Resolve the two small stylesheets while setup is on screen. Keep the
// optional presentation independent from DMD and the gameplay controller.
export const layoutReady = init();
refresh();
