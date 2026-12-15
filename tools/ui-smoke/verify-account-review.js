// The friends PIN belongs only to profile linking. Admin still needs its own login.
const H = require('./harness');
const {enterAdmin} = require('./admin-ui-fixture');
const assert = require('node:assert/strict');
(async () => {
  const {browser,page} = await H.launch({width:320,height:700},{emptyCloudReads:true});
  try {
    await H.boot(page);
    const button = name => page.locator('#sqAccount').getByRole('button',{name,exact:true});
    await page.evaluate(()=>window.openPlayerHubGate());
    assert.equal(await page.locator('#sqAccount').getByText(/Admin|Player PINs|Edit profiles/).count(),0);
    await button('Close').click();
    await page.click('#adminCodeBtn');
    await page.locator('#sqAdminSignInOverlay').waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(),/@example.test/);
    await page.locator('#sqAdminSignInOverlay').getByText('Cancel',{exact:true}).click();
    await enterAdmin(page);
    assert.equal(await page.locator('#sqPlayerPins').count(),0);
    assert.equal(await page.locator('#openSavedPlayersAdminBtn:visible').count(),1);
    assert.doesNotMatch(await page.locator('#adminHubModal').innerText(),/player pins|generate pin/i);
    console.log('PASS separate admin sign-in, profile editing retained and no PIN generator');
  } finally { await browser.close(); }
})();
