// Exercise Walk-On through the native Match Play, scoring and utility controls.
// The shared harness supplies offline players and blocks live game writes.
const H = require("./harness");
const assert = require("node:assert/strict");

// An interrupted dart can already round to the last step just before the
// easing clock finishes. Never interpolate beyond the last recorded dart.
async function verifyRaceLanding() {
  const { prepareRace } = await import("../../src/live-game/walk-on/race.mjs");
  const row = { totals: [0, 10, 30, 60], v: 60, active: true };
  const previous = {
    axes: { end: 7, scale: 100 },
    heads: [{ step: 3 - 1e-8, score: 60 - 3e-7 }],
  };
  const orb = new Map();
  const plot = {
    querySelector: () => ({
      querySelector: () => ({ setAttribute: (k, v) => orb.set(k, v) }),
      querySelectorAll: () => [],
    }),
  };
  const race = prepareRace(plot, { r: 0, top: 60, rows: [row] }, previous, 0);
  race.draw(319.5);
  assert.equal(race.heads[0].step, 3);
  assert.equal(orb.get("cy"), "40%");
  race.draw(320);
  assert.equal(race.heads[0].score, 60);
}

(async () => {
  await verifyRaceLanding();
  const { browser, page } = await H.launch(
    { width: 390, height: 844 },
    { emptyCloudReads: true },
  );
  const panel = page.locator("#sqWalkOn");
  const tap = (selector) => page.locator(selector).first().tap();
  const score = (label) => tap('#pad [data-score-label="' + label + '"]');
  const game = () =>
    page.evaluate(() => [
      state.history.length,
      state.currentRound,
      state.currentPlayer,
      state.currentDart,
    ]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    // A cold handover must be playable even if neither HD photo arrives.
    // Drop the first stylesheet response too, to exercise recovery.
    await page.route("**/walk-on/*.webp", route => route.abort());
    await page.route("**/walk-on/screen.css*", route => route.abort(), {times: 1});
    await H.boot(page, { settle: 500 });
    await H.toMatchCard(page);
    await H.addGuests(page, ["ALPHA", "BETA"]);
    await page.evaluate(() => {
      window.firstGameFrame = new Promise(resolve => {
        const frame = () => {
          if (document.body.dataset.page !== "game" ||
              document.querySelector(".sq-throw-order-reveal, #gameLoadOverlay.isOn")) {
            requestAnimationFrame(frame);
            return;
          }
          resolve(document.body.classList.contains("sq-walk-on"));
        };
        requestAnimationFrame(frame);
      });
    });
    await H.startMatch(page);
    await panel.waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => window.firstGameFrame), true, "first frame is live");
    const plateReady = async (selector, photo) => {
      const visible = await panel.locator(selector).first().evaluate(async (plate, file) => {
        const layers = getComputedStyle(plate).backgroundImage;
        const source = layers.match(/url\(["']?(data:image\/svg\+xml,[^"']+)["']?\)/);
        if (!layers.includes(file) || !source) return false;
        const image = new Image();
        image.src = source[1];
        await image.decode();
        return image.naturalWidth > 0;
      }, photo);
      assert(visible, photo + " has a complete local board underneath");
    };
    await plateReady('.focusPlate', 'focus.webp');
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
      );
      const problems = await panel.evaluate((host) => {
        const root = host.shadowRoot,
          pad = document.getElementById("padBar");
        const bounds = (element) => element.getBoundingClientRect();
        const issues = [];
        for (const b of [
          ...root.querySelectorAll("button"),
          ...host.querySelectorAll("button"),
          ...pad.querySelectorAll("button"),
        ]) {
          const r = bounds(b);
          if (
            r.width < 43.9 ||
            r.height < 43.9 ||
            r.x < -0.5 ||
            r.right > innerWidth + 0.5 ||
            r.bottom > innerHeight + 0.5
          )
            issues.push(b.className);
        }
        if (root.querySelector(".meta, .onDeck, .roundLabel"))
          issues.push("retired game rows");
        if (bounds(root.querySelector(".race")).bottom > bounds(pad).top)
          issues.push("pad collision");
        if (
          bounds(root.querySelector(".chart")).height <
          (innerHeight < 600 ? 40 : 80)
        )
          issues.push("race too shallow");
        const board = bounds(root.querySelector(".flightStage"));
        const led = bounds(root.querySelector(".ledSwitch"));
        if (
          led.top < board.top ||
          led.top > board.top + 12 ||
          led.right > board.right ||
          led.right < board.right - 12
        )
          issues.push("LED outside board corner");
        if (
          root.querySelector(".table").scrollWidth >
          root.querySelector(".table").clientWidth + 1
        )
          issues.push("scores overflow");
        return issues;
      });
      assert.deepEqual(problems, [], "fit at " + width);
    }
    const ticks = () => panel.locator(".axis span").allTextContents();
    const current = () => panel.locator(".axis [aria-current]").textContent();
    assert.deepEqual(await ticks(), [
      "0",
      "10",
      "11",
      "12",
      "13",
      "14",
      "15",
      "16",
    ]);
    assert.equal(await current(), "10");
    const labels = panel.locator(".scaleLabels span");
    assert.deepEqual(await labels.allTextContents(), ["0", "50", "100"]);
    assert.equal(await panel.locator(".majorGuide").count(), 3);
    assert.equal(await panel.locator(".minorGuide").count(), 2);
    assert.equal(await panel.locator(".visitGuide,.liveGuide").count(), 8);
    assert.equal(await panel.locator(".dartGuide").count(), 14);
    // Wait for the real motion clock to land on the corresponding third
    // of the visit. A miss moves right without changing the score.
    const landed = (step, points) =>
      page.waitForFunction(
        ({ step, points }) => {
          const root = document.getElementById("sqWalkOn").shadowRoot;
          const orb = root.querySelector('[data-runner="0"] .orb');
          const visits = root.querySelectorAll(".axis span").length - 1;
          const max = Number(
            root.querySelector(".scaleLabels span:last-child").textContent,
          );
          return (
            Math.abs(
              parseFloat(orb.getAttribute("cx")) - (step * 100) / (3 * visits),
            ) < 0.001 &&
            Math.abs(
              parseFloat(orb.getAttribute("cy")) - (100 - (points * 100) / max),
            ) < 0.001
          );
        },
        { step, points },
      );
    await landed(0, 0);
    assert.equal(await panel.locator(".waiting").first().innerText(), "•••");
    for (const [label, code, step, points] of [
      ["Single", "S", 1, 10],
      ["Double", "D", 2, 30],
      ["Treble", "T", 3, 60],
    ]) {
      await score(label);
      assert.equal(
        await panel.locator(".bedHit").first().getAttribute("data-hit"),
        code,
      );
      assert.equal(await panel.locator(".present .signal small").count(), 0);
      await landed(step, points);
    }
    assert.deepEqual(await game(), [3, 0, 1, 0]);
    assert.equal(
      await panel.locator(".points strong").first().innerText(),
      "60",
    );
    await tap("#pad .undo");
    assert.deepEqual(await game(), [2, 0, 0, 2]);
    await landed(2, 30);
    assert.match(
      await panel.locator(".broadcastNote").first().innerText(),
      /SHANGHAI/i,
    );
    await panel.locator(".changeBoard").focus();
    await page.keyboard.press("Enter");
    await panel.locator(".statistics").waitFor();
    const dots = await panel.locator(".ledSwitch").boundingBox();
    await page.touchscreen.tap(
      dots.x + dots.width / 2,
      dots.y + dots.height / 2,
    );
    await panel.locator(".statistics").waitFor({ state: "detached" });
    await tap("#v2QuickMenu");
    const camera = panel.locator(".boardCamera").first();
    const frozen = await camera.evaluate((node) => node.style.transform);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(await camera.evaluate((node) => node.style.transform), frozen);
    await tap(".sq-menu106-close");
    await page.waitForFunction(
      (pose) =>
        document
          .querySelector("#sqWalkOn")
          .shadowRoot.querySelector(".boardCamera").style.transform !== pose,
      frozen,
    );
    await tap("#v2QuickMenu");
    await page
      .locator(".sq-menu106-row")
      .filter({ hasText: "Scorecard" })
      .tap();
    await tap("#sqReturnToLive");
    assert.deepEqual(await game(), [2, 0, 0, 2]);
    await panel.locator(".race").tap();
    await tap("#sqReturnToLive");
    assert.deepEqual(await game(), [2, 0, 0, 2]);
    await tap("#pad .miss");
    await landed(3, 30);
    await tap("#pad .skip");
    assert.deepEqual(await game(), [4, 1, 0, 0]);
    assert.equal(await current(), "11");
    assert.equal((await ticks()).at(-1), "17");
    assert.equal(await panel.locator("[data-runner='0'] circle").count(), 2);
    await tap("#pad .undo");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await score("Treble");
    await panel.locator(".still").waitFor();
    assert.equal(
      await panel
        .locator(".bedHit")
        .evaluate((e) => Number(getComputedStyle(e).opacity)),
      0,
    );
    await page.evaluate(() => {
      for (let i = 0; i < 90 && !state.finished; i++) {
        const r = state.currentRound;
        recordThrow(
          state.currentPlayer
            ? { kind: "Miss" }
            : r === 13
              ? { kind: "B", bull: "Inner" }
              : r === 12
                ? { kind: "T", sector: 20 }
                : r === 11
                  ? { kind: "D", sector: 20 }
                  : { kind: "T" },
        );
      }
    });
    await panel.locator(".winnerPortrait").waitFor();
    const actual = await panel
      .locator(".winnerPortrait")
      .getAttribute("data-avatar-id");
    const expected = await page.evaluate(() =>
      String(window.__sqAvatarIdForPlayer(state.players[0])),
    );
    assert.equal(actual, expected);
    const mini=page.locator('#sqMiniWin');
    await mini.locator('.impact').waitFor();
    assert.equal(await mini.locator('video').count(),0,'reduced motion keeps the controls and skips the film');
    assert.equal(await mini.locator('button').count(),3);
    await tap('#sqMiniWin [data-do=scorecard]');
    await page.locator('#sqPostGame table').waitFor();
    await page.keyboard.press('Escape');
    await tap('#sqMiniWin [data-do=complete]');
    await tap('#sqConfirm [data-do=cancel]');
    assert(await panel.locator('.flightStage').isVisible(), 'winner camera remains behind the decision');
    assert.equal(await page.evaluate(()=>state.gameAwarded),false,'review and cancellation cannot save');
    await tap('#sqMiniWin [data-do=undo]');
    assert.equal(await panel.locator(".winnerPortrait").count(), 0);
    assert.deepEqual(await game(), [83, 13, 1, 2]);
    assert.equal(await current(), "B");
    await plateReady('.bullCamera .focusPlate', 'bull.webp');
    assert.equal(await panel.locator(".dartGuide").count(), 28);
    const values = (await labels.allTextContents()).map(Number);
    assert(values.every((value, i) => value === 50 * i));
    assert.equal(await panel.locator(".minorGuide").count(), values.length - 1);
    assert.deepEqual((await ticks()).slice(-4), ["20", "D", "T", "B"]);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Walk-On Classic Match Play • layout, scoring, flash, Undo, LED, card, Skip, reduced motion, winner and correction",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
