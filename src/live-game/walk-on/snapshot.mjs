// Read-only view of the accepted board. No timestamps or display values are
// written back to the scorer, the recovery cache or the controller.
export const targets = [
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "D",
  "T",
  "B",
];
export const full = [...targets.slice(0, 11), "Doubles", "Trebles", "Bull"];
const ink = ["#ff9c41", "#52d9ff", "#f784ce", "#79e6b4", "#b3a3ff", "#ffe08a"];

export function eligible(s) {
  return (
    document.body.dataset.page === "game" &&
    document.body.classList.contains("livev2-on") &&
    !document.body.classList.contains("livev3-on") &&
    isWalkOnMatch(s)
  );
}
export function isWalkOnMatch(s) {
  const m = s?.match;
  return (
    s?.players?.length >= 2 &&
    s.players.length <= 6 &&
    (m?.mode === "match" || m?.gameFormat === "match_play") &&
    !m.tournament &&
    !m.forcePractice &&
    !m.practiceType &&
    !m.isPractice &&
    !s.isPractice &&
    (!m.gameVariant || m.gameVariant === "classic") &&
    ![m.mode, m.gameMode, s.mode, s.gameMode, s.gameVariant].some((x) =>
      /turbo|practice|training|shadow|tournament/i.test(x || ""),
    ) &&
    !window.__sqIsTurboRuntimeState?.(s) &&
    !window.__sqIsVsShadowRuntime?.()
  );
}
function mark(dart, round) {
  if (!dart || dart.kind === "Scratch") return "";
  if (dart.bull) return dart.points === 50 ? "B50" : "B25";
  if (!dart.points) return dart.bounceOut ? "BO" : "X";
  return dart.kind[0] + String(dart.sector || round + 10);
}
function names(players) {
  const first = players.map((x) =>
    String(x.first_name || __sqNameParts(x.name).first || x.name || "").trim(),
  );
  return players.map((x, idx) => {
    const n = first[idx];
    if (window.__sqHalloweenActive?.() && window.__sqHalloweenNickname?.(x))
      return String(window.__sqHalloweenNickname(x));
    if (
      n &&
      first.filter((y) => y.toUpperCase() === n.toUpperCase()).length === 1
    )
      return n;
    const last = String(x.last_name || __sqNameParts(x.name).last || "");
    const shared = players.filter(
      (y, j) => first[j].toUpperCase() === n.toUpperCase(),
    );
    if (
      last &&
      shared.filter((y) =>
        String(y.last_name || __sqNameParts(y.name).last || "")
          .toUpperCase()
          .startsWith(last[0].toUpperCase()),
      ).length === 1
    )
      return n + " " + last[0];
    return String(x.name || n || "Player " + (idx + 1));
  });
}
export function snapshot(s, feed) {
  const p = s.currentPlayer,
    i = s.currentDart;
  const view = __sqLiveRoundView(s.currentRound, p);
  const r = view.scoringRound;
  const display = names(s.players);
  const rows = s.players.map((player, idx) => {
    let sum = 0,
      totals = [0];
    const scores = s.score[idx].map((entry, j) => {
      const played = entry?.darts?.some(Boolean);
      const pending = s.__sqCatchUp?.jobs?.some(
        (q) => q.playerIndex === idx && q.pendingRounds?.includes(j),
      );
      // Each visit occupies three dart positions, even on a miss. Keep
      // catch-up gaps in their original rounds and use the scorer's totals.
      if (played || pending) {
        const darts = entry?.darts || [];
        const count = pending ? 3 : darts.findLastIndex(Boolean) + 1;
        while (totals.length <= 3 * j) totals.push(sum);
        const points = __sqV2RoundDartCumulativeFromEntry(entry);
        const visit = Number(entry?.roundTotal) || 0;
        for (let k = 0; k < count; k++)
          totals.push(sum + (k === count - 1 ? visit : points[k]));
        sum += visit;
      }
      return played ? entry.roundTotal || "–" : pending ? "SK" : null;
    });
    const averages = __sqV2LiveAveragePair(idx, s.currentRound);
    return {
      idx,
      name: display[idx],
      avatar: window.__sqAvatarIdForPlayer(player),
      colour: ink[idx],
      v: totalScoreForPlayer(idx),
      scores,
      totals,
      avg: __sqFmtAvg(averages.game),
      wins: s.match.wins?.[idx] || 0,
      active: idx === p,
    };
  });
  const top = Math.max(...rows.map((x) => x.v));
  const decided =
    s.finished &&
    s._decider?.resolved &&
    s._decider.gameToken === (s.__gameToken || 0) &&
    !!rows[s._decider.winner];
  if (s.finished)
    for (const x of rows)
      x.active = decided ? x.idx === s._decider.winner : x.v === top;
  const current = s.score[p][r],
    last = s.history.at(-1);
  const was = last && s.score[last.player]?.[last.round];
  const special =
    was && ["S", "D", "T"].every((k) => was.darts.some((d) => d?.kind === k))
      ? "Shanghai"
      : was?.roundTotal === 180
        ? "180"
        : null;
  return {
    p,
    i,
    r,
    top,
    feed,
    rows,
    active: rows[p],
    next: rows[(p + 1) % rows.length],
    game: s.match.gameNumber || 1,
    finished: s.finished,
    decided,
    countback: decided && !!s._decider.criterion,
    target: full[r],
    total: current.roundTotal,
    shots: current.darts.map((d) => mark(d, r)),
    catchUp: view.active,
    pending: view.preview ? full[r] : null,
    deadline: __sqFinalBullReturnTimerActive(p)
      ? __sqFinalBullReturnTimerJob(p)?.bullReturnDeadlineAt
      : null,
    prev: was
      ? {
          player: last.player,
          round: last.round,
          lastPoints: last.throw?.points || 0,
          who: rows[last.player].name,
          points: was.roundTotal,
          token: mark(last.throw, last.round),
          visit: was.darts.map((x) => mark(x, last.round)).filter(Boolean),
          special,
          missing: !!last.type,
          end: last.dartIndex === 2 || !!last.type,
        }
      : null,
  };
}
