// Turn the scorer's three DMD zones into one immediate stinger and
// contextual follow-ups. Later inputs always supersede this whole set.
import { makeMessage } from "../dmd/controller.mjs";
export function callFor(d, op, banter = true) {
  const h = d.prev,
    f = d.feed || {},
    z = f.zones || [];
  const hand = !!(op && op !== "Undo" && op !== "start" && h?.end);
  const undo = op === "Undo",
    changed = undo ? d.p !== f.beforePlayer : hand || op === "start";
  const round = undo
    ? d.r !== f.beforeRound
    : hand && h.round !== d.r && !d.pending && !d.catchUp;
  const wrap = (type, top, value, caption, hue, life, extras = {}) => ({
    type,
    top,
    value,
    caption,
    hue,
    life,
    stories: [],
    changed,
    round,
    hand,
    ...extras,
  });
  if (undo)
    return wrap(
      "undo",
      "Score restored",
      "UNDO",
      d.active.name + "  /  Dart " + (d.i + 1),
      "#78e6ff",
      34,
    );
  if (!op || op === "start" || !h)
    return wrap("ready", "", "", "", "#ffa83b", 0);
  if (h.missing)
    return wrap(
      "skip",
      "Visit skipped",
      h.who,
      "Score unchanged",
      "#93dcff",
      46,
    );
  const margin =
    d.rows[h.player].v -
    Math.max(...d.rows.filter((x) => x.idx !== h.player).map((x) => x.v));
  const lead = margin > 0 && margin <= h.lastPoints,
    level = margin === 0 && h.lastPoints > 0;
  const written = z.filter((item) => item.z2),
    last = written.at(-1);
  const cue = last
    ? [last.z2, !last.z1 ? last.z3 : null].filter(Boolean).join(" ")
    : "";
  const combo = !!(last && !last.z1);
  const eyes = z.some((x) => x.type === "anticipationEyes");
  const sea = z.some((x) => x.type === "dolphinSwim");
  const bull = h.token === "B50";
  const miss = !h.lastPoints;
  const simple = miss
    ? "Miss"
    : {
        D: "Double",
        S: "Single",
        T: "Treble",
        B: bull ? "Bullseye" : "Outer bull",
      }[h.token[0]];
  const name =
    f.dart?.headline === cue
      ? hand && h.points === 0
        ? "SCRATCH"
        : simple
      : !banter && cue === "BASIC BITCH"
        ? "Three singles"
        : cue || simple;
  const big =
    h.special || combo || eyes || /AWKWARD|SCRATCH|TWO DOUBLES/.test(name);
  const tag =
    h.token === "BO"
      ? "Bounce-out"
      : miss
        ? f.count > 1
          ? "Miss ×" + f.count
          : "Miss"
        : h.token;
  const bouncing = h.token === "BO";
  const title = bouncing
    ? "Bounce-out"
    : h.special ||
      (big && name) ||
      (hand && String(h.points)) ||
      (miss && "Miss") ||
      "+" + h.lastPoints;
  const type = h.special
    ? "major"
    : eyes
      ? "eyes"
      : sea
        ? "sea"
        : bull
          ? "bull"
          : miss
            ? "miss"
            : big
              ? "combo"
              : hand
                ? "visit"
                : "hit";
  const hue = h.special
    ? "#ffad40"
    : miss
      ? "#ff829b"
      : sea
        ? "#65e3ff"
        : { D: "#6ddcff", S: "#ffb34c", T: "#62ffd2", B: "#ffc04c" }[
            h.token[0]
          ] || "#ffd473";
  // A scored throw gets a single credit below the result. The visit strip,
  // score table and permanent round strap already cover all running totals.
  const heading = !miss ? "" : hand ? h.who : "Dart " + d.i;
  const caption = !miss
    ? hand
      ? h.who + "  ·  " + (big ? h.points + " pts" : "Visit")
      : (bull ? "+50" : tag) +
        "  ·  " +
        (eyes
          ? "Two in a row"
          : level
            ? "Level at the top"
            : lead
              ? "Takes the lead"
              : bull
                ? "Inner bull"
                : simple)
    : bouncing
      ? hand
        ? "Visit " + h.points
        : "No score"
      : hand
        ? big
          ? f.count > 1
            ? "Miss ×" + f.count
            : h.visit.join("   ")
          : "Visit total"
        : h.points + " this visit";
  const stories = [
    ...(d.broadcastEvents || []).map(makeMessage),
    f.returned,
    round &&
      d.r >= 11 &&
      makeMessage({
        kind: ["ROUND_DOUBLES", "ROUND_TREBLES", "ROUND_BULL"][d.r - 11],
      }),
    h.special === "180" && {
      headline: name,
      subline: h.who + "   /   3 × T20",
    },
    written[0]?.type === "snap" &&
      written.length > 1 && {
        headline: written[0].z2,
        subline: h.who + "   /   Visit " + h.points,
      },
    banter && f.dart,
    banter && f.round,
    banter && f.duel,
    banter && f.visit,
    round &&
      d.r < 11 && {
        headline: "Round " + (h.round + 1) + " complete",
        subline: "Next target   /   " + d.target,
      },
  ].filter(Boolean);
  if (d.finished) {
    const winners = d.rows.filter((x) => x.active);
    stories.splice(
      0,
      stories.length,
      winners.length === 1
        ? makeMessage({
            kind: "GAME_WON",
            player: winners[0].name,
            gameScore: d.top,
          })
        : makeMessage({ kind: "LEVEL", scoreLine: "Tied on " + d.top }),
    );
  } else if (lead && hand)
    stories.unshift(makeMessage({ kind: "NEW_LEADER", player: h.who, margin }));
  if (!d.finished && level && hand)
    stories.unshift(
      makeMessage({ kind: "LEVEL", scoreLine: "Tied on " + d.top }),
    );
  return wrap(
    type,
    heading,
    title,
    caption,
    hue,
    h.special ? 62 : big ? 54 : hand ? 42 : 32,
    {
      stories,
      lead,
      tag,
      scored: !miss,
      champion: d.finished && d.rows.filter((x) => x.active).length === 1,
    },
  );
}
