// Read-only projection of the scorer. The live clock drives this alongside
// the board so a throw never waits for a previous movement to finish.
import { targets } from "./snapshot.mjs";

export function raceAxes(d) {
  const latest = Math.max(
    d.r + 1,
    ...d.rows.map((row) => Math.ceil((row.totals.length - 1) / 3)),
  );
  return {
    end: Math.min(targets.length, latest + 6),
    scale: Math.max(100, Math.ceil(d.top / 50) * 50),
  };
}
export const raceX = (step, end) => (100 * step) / (3 * end) + "%";
export const raceY = (value, scale) => 100 - (100 * value) / scale + "%";

// Stagger the labels into narrow columns on high-scoring or short screens.
// The horizontal lines remain at their true values throughout.
export function fitRaceLabels(plot, height) {
  const labels = plot.querySelector(".scaleLabels").children;
  if (!height || labels.length < 2) return;
  const gap = height / (labels.length - 1);
  const lanes = Math.max(1, Math.ceil(8.2 / gap));
  const font = Math.min(lanes > 2 ? 8 : 10, Math.max(8, gap * lanes - 0.6));
  const width = Math.ceil(
    font * labels[labels.length - 1].textContent.length * 0.56 + 3,
  );
  plot.parentElement.style.setProperty("--gutter", width * lanes + 4 + "px");
  plot.style.setProperty("--scaleSize", font + "px");
  for (let i = 0; i < labels.length; i++) {
    labels[i].style.right = 5 + (i % lanes) * width + "px";
  }
}

export function prepareRace(plot, d, previous, start) {
  const { end, scale } = raceAxes(d);
  const heads = d.rows.map((row) => ({
    step: row.totals.length - 1,
    score: row.v,
  }));
  // Rescale all trails, guides and labels together. A changed ceiling or
  // lookahead must not snap the orbs away from their previous positions.
  const axes = { end, scale };
  const before = previous?.heads;
  const moves = [];
  if (before?.length === heads.length) {
    const old = previous.axes;
    if (old.end !== end || old.scale !== scale) {
      const style = plot.parentElement.style;
      moves.push((ease) => {
        axes.end = old.end + (end - old.end) * ease;
        axes.scale = old.scale + (scale - old.scale) * ease;
        style.setProperty("--plotWidth", String(end / axes.end));
        style.setProperty("--plotHeight", (100 * scale) / axes.scale + "%");
      });
    }
    for (const [i, head] of heads.entries()) {
      const from = before[i];
      if (head.step === from.step && head.score === from.score) continue;
      const group = plot.querySelector('[data-runner="' + i + '"]');
      const orb = group.querySelector(".orb");
      const segments = [...group.querySelectorAll(".trail")];
      const totals = d.rows[i].totals;
      const to = { ...head };
      const forward = from.step < to.step;
      // Undo draws the removed segment backwards to the preceding dart.
      let retreat;
      if (!forward) {
        retreat = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "line",
        );
        retreat.setAttribute("class", "trail");
        retreat.setAttribute("x1", raceX(to.step, end));
        retreat.setAttribute("y1", raceY(to.score, scale));
        group.insertBefore(retreat, orb);
      }
      const dots = [...group.querySelectorAll(".waypoint")];
      const first = Math.floor(from.step);
      moves.push((ease, pulse) => {
        const step =
          ease === 1 ? to.step : from.step + (to.step - from.step) * ease;
        const x = raceX(step, end);
        // Trace every intervening bed on batched input, and continue from
        // the last painted position when another dart interrupts a glide.
        // A nearly finished glide can round to the last dart early. Only
        // interpolate while the next recorded point is still ahead.
        let score = to.score;
        if (forward && step < to.step) {
          const k = Math.floor(step);
          const a = k === first ? from.step : k;
          const b = k === first ? from.score : totals[k];
          score = b + (totals[k + 1] - b) * ((step - a) / (k + 1 - a));
        } else if (!forward && ease < 1) {
          score = from.score + (to.score - from.score) * ease;
        }
        const y = raceY(score, scale);
        head.step = step;
        head.score = score;
        orb.setAttribute("cx", x);
        orb.setAttribute("cy", y);
        orb.setAttribute("r", (d.rows[i].active ? 4.4 : 3.65) + pulse * 1.6);
        if (retreat) {
          retreat.setAttribute("x2", x);
          retreat.setAttribute("y2", y);
          if (ease === 1) retreat.remove();
        } else {
          for (let j = first; j < segments.length; j++) {
            const line = segments[j];
            line.style.opacity = j < step ? "1" : "0";
            line.setAttribute("x2", step < j + 1 ? x : raceX(j + 1, end));
            line.setAttribute(
              "y2",
              step < j + 1 ? y : raceY(totals[j + 1], scale),
            );
          }
          if (segments.length - first > 1)
            dots.forEach((dot, j) => {
              dot.style.opacity = j * 3 <= step ? "1" : "0";
            });
        }
      });
    }
  }
  return {
    heads,
    axes,
    moving: moves.length > 0,
    draw(now) {
      if (!this.moving) return;
      const t = Math.min(1, Math.max(0, (now - start) / 320));
      const ease = 1 - (1 - t) ** 3;
      for (const move of moves) move(ease, Math.sin(t * Math.PI));
      this.moving = t < 1;
    },
  };
}
