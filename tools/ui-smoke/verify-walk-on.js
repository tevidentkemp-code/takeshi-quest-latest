// Exercise Walk-On through the native Match Play, scoring and utility controls.
// The shared harness supplies offline players and blocks live game writes.
const H = require("./harness");
const assert = require("node:assert/strict");
(async () => {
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
    await H.boot(page, { settle: 500 });
    await H.toMatchCard(page);
    await H.addGuests(page, ["ALPHA", "BETA"]);
    await H.startMatch(page);
    await panel.waitFor({ state: "visible" });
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
        if (bounds(root.querySelector(".onDeck")).bottom > bounds(pad).top + 1)
          issues.push("pad collision");
        if (
          bounds(root.querySelector(".meta span")).right >
          bounds(root.querySelector(".ledSwitch")).left
        )
          issues.push("LED collision");
        if (
          root.querySelector(".table").scrollWidth >
          root.querySelector(".table").clientWidth + 1
        )
          issues.push("scores overflow");
        return issues;
      });
      assert.deepEqual(problems, [], "fit at " + width);
    }
    assert.equal(await panel.locator(".waiting").first().innerText(), "•••");
    for (const [label, code] of [
      ["Single", "S"],
      ["Double", "D"],
      ["Treble", "T"],
    ]) {
      await score(label);
      assert.equal(
        await panel.locator(".bedHit").first().getAttribute("data-hit"),
        code,
      );
      assert.equal(await panel.locator(".present .signal small").count(), 0);
    }
    assert.deepEqual(await game(), [3, 0, 1, 0]);
    assert.equal(
      await panel.locator(".points strong").first().innerText(),
      "60",
    );
    await tap("#pad .undo");
    assert.deepEqual(await game(), [2, 0, 0, 2]);
    assert.match(
      await panel.locator(".broadcastNote").first().innerText(),
      /SHANGHAI/i,
    );
    await panel.locator(".changeBoard").focus();
    await page.keyboard.press("Enter");
    await panel.locator(".statistics").waitFor();
    await panel.locator(".changeBoard").tap();
    await panel.locator(".onDeck button").tap();
    await tap("#sqReturnToLive");
    assert.deepEqual(await game(), [2, 0, 0, 2]);
    await tap("#pad .miss");
    await tap("#pad .skip");
    assert.deepEqual(await game(), [4, 1, 0, 0]);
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
    const banner = await panel.locator(".flightStage").boundingBox();
    const modal = await page.locator(".modal-gamecomplete").boundingBox();
    assert(
      banner.y + banner.height <= modal.y + 1,
      "winner camera visible above results",
    );
    await tap("[data-action=gcClose]");
    await page.getByText("Undo final dart", { exact: true }).click();
    assert.equal(await panel.locator(".winnerPortrait").count(), 0);
    assert.deepEqual(await game(), [83, 13, 1, 2]);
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
