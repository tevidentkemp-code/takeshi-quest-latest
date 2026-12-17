// One frame function drives real-time input and scrubbable Remotion frames.
// Only the banner and the touched score elements write styles during a cue.
const span = (f, a, b) => Math.max(0, Math.min(1, (f - a) / (b - a)));
const out = (f, a, b) => 1 - (1 - span(f, a, b)) ** 3;
const bell = (f, a, b) => Math.sin(Math.PI * span(f, a, b));
const set = (el, key, value) => {
  if (el && el.style[key] !== value) el.style[key] = value;
};
const tr = (el, s) => set(el, "transform", s);
const xy = (x, y = 0) =>
  "translate3d(" + x.toFixed(2) + "%," + y.toFixed(2) + "%,0)";
const fade = (el, n) => set(el, "opacity", n.toFixed(3));
const smooth = (t, a, b) => {
  const x = span(t, a, b);
  return x * x * (3 - 2 * x);
};
const skew = (x, y = 0) => xy(x, y) + " skewX(-11deg)";
const storyTime = 100;
// Reserve only the first eight frames of the graphic for the physical bed.
// Neither the scorer nor the next input depends on this clock.
const delayFor = (cue, reduced, led) =>
  cue.scored && !reduced && !led ? 8 : 0;
const durationFor = (c) => c.life + (c.type === "hit" ? 3 : 1);

// A single shared leading edge crosses the result area and then passes
// behind the incoming name. It doubles as the clipping edge for the call.
const blade = (t) => 108 - 128 * smooth(t, 0, 17);
// A single layer can carry either the old or the incoming call. A score
// interrupt samples the old timeline rather than flashing the idle stage.
function resultLayer(root, c, reduced, matrix) {
  if (!c?.life || !root) return { draw: () => 0, length: 0 };
  const get = (s) => root.querySelector(s);
  const impact = get(".impact"),
    signal = get(".signal"),
    word = get(".impactWord"),
    deco = get(".impactDecor"),
    reflex = get(".reflex"),
    stories = [...root.querySelectorAll(".analysisLine")];
  const life = durationFor(c),
    delay = delayFor(c, reduced, matrix),
    length = delay + life + storyTime * stories.length;
  function draw(age, edge) {
    const t = age - delay;
    const intro = reduced
        ? 1
        : c.changed
          ? span(-blade(t), -103.42, -37.3)
          : smooth(t, 0, 9),
      release = reduced ? +(t >= life) : smooth(t, life - 10, life);
    const entering = 1 - intro;
    const open = intro * (1 - release);
    const x = 106 - 116 * open;
    const mask =
      "polygon(" + (x + 8) + "% 0,100% 0,100% 100%," + (x - 8) + "% 100%)";
    fade(impact, open > 0 ? 1 : 0);
    if (open > 0) {
      set(impact, "clipPath", mask);
      tr(signal, xy(17 * entering + release * 11, 0));
      fade(signal, smooth(open, 0.23, 0.91));
      tr(word, "scale(" + (1 + (reduced ? 0 : bell(t, 0, 13) * 0.045)) + ")");
      tr(reflex, xy(reduced ? -110 : -116 + 233 * span(t, 0, life)));
      if (!reduced) {
        tr(
          deco,
          c.type === "eyes"
            ? xy(Math.sin(t * 0.18) * 1.2) +
                " scaleY(" +
                (1 - 0.92 * bell(t, 14, 20)) +
                ")"
            : c.type === "bull"
              ? "scale(" + (0.6 + out(t, 0, 24) * 0.7) + ")"
              : xy(
                  -24 * span(t, 0, life),
                  c.type === "sea" ? Math.sin(t * 0.2) * 6 : 0,
                ),
        );
      }
    }
    if (edge) {
      const xpos = 43 + 0.57 * x;
      fade(
        edge,
        !reduced && (!c.changed || release > 0) && open > 0.03 && open < 0.96
          ? Math.sin(Math.PI * open)
          : 0,
      );
      tr(edge, "translateX(" + xpos + "cqw) skewX(-15deg)");
    }
    let active = false;
    stories.forEach((el, i) => {
      const a = t - life - i * storyTime;
      const inside = a >= 0 && a < storyTime;
      active ||= inside;
      const reveal = reduced ? 1 : out(a, 0, 10),
        away = reduced ? 0 : smooth(a, storyTime - 11, storyTime);
      fade(el, inside ? reveal * (1 - away) : 0);
      if (inside)
        tr(
          el,
          xy(
            0,
            (1 - reveal + away) *
              (matrix ? 12 : root.closest(".keepBed") ? -55 : 55),
          ),
        );
    });
    fade(root, t >= 0 && age < length ? 1 : 0);
    return matrix && active ? 1 : open;
  }
  return { draw, length };
}
export function direct(root, d, c, op, matrix, manual, reduced, past) {
  const game = root.closest(".game");
  const get = (q) => game.querySelector(q),
    all = (q) => [...game.querySelectorAll(q)];
  const arena = get(".flightStage .atmo"),
    lines = get(".streaks"),
    beam = get(".beam"),
    lens = get(".lensLight"),
    priorBoard = get(".outgoingBoard"),
    win = get(".celebration"),
    portrait = get(".winnerPortrait"),
    glint = get(".goldSweep"),
    confetti = all(".streamers i"),
    cameras = all(".boardCamera"),
    lamps = all(".locator"),
    hits = all(".bedHit"),
    edge = get(".scoreEdge"),
    blaze = get(".flare"),
    wipe = get(".wipe"),
    speed = get(".speed"),
    hold = get(".handHold"),
    head = get(".lead"),
    caption = get(".broadcastNote"),
    stats = all(".statLine"),
    spark = get(".electric"),
    number = get(".numberTrack strong"),
    oldNumber = get(".oldTarget"),
    silk = get(".ribbon"),
    wash = get(".colourHit"),
    rule = get(".targetRule"),
    sheen = get(".target i"),
    shots = all(".ticket .shots span"),
    visit = get(".visit strong"),
    round = get(".roundLabel"),
    live = get(".top b i"),
    who = op === "Undo" ? d.p : d.prev?.player,
    row = all(".table > div:not(.tableHead)")[who],
    total = row?.querySelector(".points strong"),
    cell = row?.querySelector(".now"),
    runner = get('[data-runner="' + who + '"] ellipse:last-child'),
    key = get('[data-key="' + (op === "BounceOut" ? "Miss" : op) + '"]'),
    next = get(".table > .hot"),
    deck = get(".onDeck b");
  const departed = get(".departed"),
    oldInk = departed?.querySelector(".signal"),
    oldSwing = departed?.querySelector(".impact");
  const current = resultLayer(get(".present"), c, reduced, matrix);
  const before = resultLayer(get(".departed"), past, reduced, matrix);
  const statBox = get(".statistics"),
    active = !!op,
    hand = c.changed,
    impact = c.life > 0;
  const delay = delayFor(c, reduced, matrix);
  const winAt = delay + durationFor(c) - 11;
  const length =
    win && !reduced ? Math.max(current.length, winAt + 158) : current.length;
  const newlyFilled = op === "Undo" ? d.i : c.hand ? 0 : d.i - 1;
  const affected = [total, runner, cell, key, deck, next, live].filter(Boolean);
  const priorAge = d.from?.age || 0;
  const rolling = !!oldNumber;
  const reverse = op === "Undo" ? -1 : 1;
  const reset = () => {
    for (const el of affected) {
      for (const prop of [
        "transform",
        "filter",
        "box-shadow",
        "opacity",
        "transform-origin",
        "transform-box",
      ])
        el.style.removeProperty(prop);
    }
  };
  let ended = false;
  const draw = (frame, time) => {
    const f = reduced ? 0 : frame,
      t = active ? time : 5000;
    const phase = (f * Math.PI) / 251;
    const p = 1 - out(t, 0, hand ? 16 : 10);
    const slide =
      hand && !reduced ? 1 - out(t, hold ? 11 : 0, hold ? 25 : 16) : 0;
    const exchange = hold ? smooth(t, 11, 18) : 1;
    if (hold && !ended) {
      fade(hold, 1 - smooth(t, 8, 13));
      tr(hold, xy(-4 * smooth(t, 8, 14)));
    }
    const hit = impact && !reduced ? 1 - out(t, 0, 15) : 0;
    const pulse = reduced ? 0 : bell(t, 0, 13);
    const sweepTime = t - delay;
    const reveal = !reduced && t < (delay ? 3 : 11);
    const light = 0.5 + 0.5 * Math.cos(phase * 1.5);
    if (!matrix) {
      tr(
        arena,
        xy(Math.cos(phase) * 2, Math.sin(phase) * 1.3) +
          " scale(" +
          (1 + 0.035 * p * (reduced ? 0 : 1)) +
          ")",
      );
      tr(lines, xy(Math.sin(phase) * 2 + slide * 6));
      tr(beam, xy(((f % 326) / 326) * 157 - 76));
      tr(lens, xy(55 * Math.sin(phase * 0.85)));
      lamps.forEach((el) =>
        fade(el, (0.66 + 0.34 * light) * (delay ? smooth(t, 7, 20) : 1)),
      );
      for (const cam of cameras) {
        if (ended && cam !== cameras[0]) continue;
        const close = cam.parentElement.classList.contains("bullCamera");
        const pan = close ? 0 : Math.sin(phase) * 0.5;
        const zoom = 1 + (reduced ? 0 : 0.012 * light + 0.026 * pulse);
        // Ease the bull up into the remaining view only while the bottom
        // commentary is on air. The camera is 9.55 times the window height.
        const a = sweepTime - durationFor(c);
        const lower =
          close && !win && c.stories.length && !reduced && cam === cameras[0]
            ? smooth(a, -10, 8) *
              (1 -
                smooth(
                  a,
                  c.stories.length * storyTime - 12,
                  c.stories.length * storyTime + 4,
                ))
            : 0;
        const lift = close && reduced ? 1 : lower;
        tr(
          cam,
          xy(-50 + pan, -1.87 * lift) +
            " rotate(" +
            (close ? 0 : 5.4 + pan) +
            "deg) scale(" +
            (zoom - 0.15 * lift) +
            ")",
        );
      }
    }
    tr(
      silk,
      xy(7 * Math.sin(phase * 0.9), 5 * Math.cos(phase * 0.9)) +
        " rotate(" +
        (Math.sin(phase) * 4 + 14 * pulse) +
        "deg)",
    );
    if (ended && !matrix) return;
    const coverage = current.draw(t, edge);
    const prevCover = before.draw(reveal ? priorAge : 9999);
    const priorExposure = 1 - smooth(t, 0, delay ? 3 : hand ? 9 : 7);
    if (reveal && departed) {
      // Keep the old matte opaque underneath the blade. Only the outgoing
      // type leaves so a fast second press never flashes a bare board.
      if (
        !delay &&
        prevCover > 0.985 &&
        Number(oldSwing?.style.opacity) === 1
      ) {
        fade(oldInk, priorExposure);
        tr(oldInk, xy(-8 * (1 - priorExposure)));
      } else fade(departed, priorExposure);
    }
    if (matrix) {
      fade(statBox, 1 - Math.max(coverage, prevCover * priorExposure));
      const k = reduced || stats.length === 1 ? 0 : (active ? t : f) % 522;
      stats.forEach((el, i) => {
        const a = (k + 522 - i * 174) % 522,
          on = a < 174;
        const pull = reduced ? 0 : 1 - out(a, 0, 15);
        const leave = reduced ? 0 : smooth(a, 163, 174);
        fade(el, on ? 1 - leave : 0);
        if (on) tr(el, xy(0, pull * 13 - leave * 13));
      });
    }
    if (priorBoard)
      fade(priorBoard, reduced ? 0 : 1 - smooth(sweepTime, 10, 14));
    // A local white core, held for a beat, then back to the true bed colour.
    const strike = delay
      ? (0.42 + 0.58 * out(t, 0, 2.5)) * (1 - smooth(t, 5, 9))
      : 0;
    hits.forEach((el) => fade(el, strike));
    if (win && !ended) {
      // The last result peels away to reveal the winning player's artwork.
      // Ties have no portrait and are left to the normal countback path.
      const age = reduced ? (t >= current.length ? 200 : -1) : t - winAt;
      fade(win, age < 0 ? 0 : 1);
      if (age >= 0) {
        const arrive = out(age, 0, 27),
          settle = out(age, 0, 146);
        tr(
          portrait,
          xy(-50 + 8 * (1 - arrive), 3 * (1 - arrive)) +
            " scale(" +
            (1 + 0.09 * (1 - arrive) + 0.042 * settle) +
            ")",
        );
        tr(glint, xy(-115 + 230 * span(age, 1, 34)));
        confetti.forEach((bit, i) => {
          const drop = span(age, 3 + (i % 5) * 3, 77 + ((i * 13) % 76));
          const drift = Math.sin(i * 8 + drop * 6.28) * 2.7;
          fade(
            bit,
            0.94 * smooth(drop, 0, 0.13) * (1 - smooth(drop, 0.75, 0.99)),
          );
          tr(
            bit,
            "translate3d(" +
              drift +
              "cqw," +
              drop * 27 +
              "cqh,0) rotate(" +
              (i * 58 + drop * 386) +
              "deg) scaleX(" +
              Math.cos(i + drop * 13) +
              ")",
          );
        });
      }
    }
    if (ended) return;
    if (!reduced) {
      fade(blaze, (impact ? hit : slide) * 0.41);
      tr(blaze, xy((1 - p) * -18));
      tr(wipe, "translateX(" + blade(sweepTime) + "cqw) skewX(-15deg)");
      fade(wipe, hand && sweepTime >= 0 && sweepTime < 17 ? 1 : 0);
      tr(speed, xy(105 - 224 * span(sweepTime, 0, 19)));
      fade(speed, bell(sweepTime, 0, 18) * (hand ? 0.65 : 0.18));
      tr(
        head,
        xy(9 * slide, 15 * slide) + " scale(" + (1 - 0.12 * slide) + ")",
      );
      fade(head, exchange * (1 - 0.58 * slide));
      tr(caption, skew(-5 * p));
      fade(caption, exchange * (1 - (hand ? 0.62 : 0.28) * p));
      tr(spark, xy(-105 + 210 * span(t, 0, 20)));
      // The panel never lifts away from the edge. Only its ink, reflection
      // and internal number roll. Undo reverses the same motion.
      tr(sheen, xy(reverse * (-110 + 226 * smooth(t, 0, 22))));
      fade(wash, (rolling ? 0.63 : 0.42) * bell(t, 0, 21));
      tr(wash, xy(reverse * (-78 + 156 * smooth(t, 0, 21))));
      tr(rule, xy(1.7 * pulse));
      const rollAt = t + (d.roll?.age || 0),
        direction = d.roll?.direction ?? reverse;
      const roll = rolling ? smooth(rollAt, 0, 15) : 1;
      tr(oldNumber, skew(0, -direction * 104 * roll));
      fade(oldNumber, 1 - smooth(rollAt, 9, 15));
      tr(
        number,
        skew(0, direction * 104 * (1 - roll)) +
          " scale(" +
          (1 +
            (rolling ? 0.045 : 0.085) *
              bell(rollAt, rolling ? 8 : 0, rolling ? 24 : 16)) +
          ")",
      );
      tr(round, xy(0, rolling ? 38 * (1 - out(rollAt, 0, 16)) : 0));
      tr(visit, "skewX(-10deg) scale(" + (1 + bell(t, 0, 14) * 0.11) + ")");
      shots.forEach((el, i) => {
        const shift = hand ? 1 - out(t, 0, 9 + i * 3) : 0;
        tr(
          el,
          xy(shift * 24) +
            " scale(" +
            (1 + (newlyFilled === i ? 0.09 * bell(t, 0, 13) : 0)) +
            ")",
        );
        fade(el, 1 - shift * 0.45);
      });
      if (active) {
        const bump = bell(t, 0, 15);
        if (manual) {
          tr(total, "scale(" + (1 + 0.12 * bump) + ")");
          tr(key, "scale(" + (1 - 0.05 * bell(t, 0, 9)) + ")");
          set(
            key,
            "filter",
            t < 10 ? "brightness(" + (1 + 0.38 * p) + ")" : "",
          );
        }
        if (t < 21) {
          set(runner, "transformBox", "fill-box");
          set(runner, "transformOrigin", "center");
          tr(runner, "scale(" + (1 + 0.64 * bump) + ")");
          set(
            cell,
            "boxShadow",
            "inset 0 -3px 0 rgba(255,208,112," + bump + ")",
          );
          set(live, "transform", "scale(" + (1 + 0.45 * bump) + ")");
          if (hand) {
            set(next, "boxShadow", "inset " + (3 + 5 * p) + "px 0 #87eeff");
            tr(deck, xy(8 * p));
          }
        } else reset();
      }
    }
    if (manual && t > Math.max(length + 4, 26)) ended = true;
  };
  return { draw, reset, length };
}
