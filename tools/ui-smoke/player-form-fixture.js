// Existing form and avatar suites exercise the editor after verification.
// Real SDK, ownership and denial paths have separate account suites.
module.exports = async function verifiedForm(page) {
  await page.evaluate(() => {
    const player = window.SQ_PLAYER;
    window.SQ_PLAYER = {...player,
      token:async ()=>'offline-verified-player', canCreate:()=>true,
      refresh:async ()=>{}, currentProfile:async ()=>null
    };
  });
};
