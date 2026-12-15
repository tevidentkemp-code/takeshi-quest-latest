# Player accounts · release candidate

Started from GitHub main 6a248d2d35f19b3c59175450e771c7fa6356d2a8 and integrated with v0.25.0 Game Select and animated VIDE at 9325424c6effa53f8c7e24cf204b5d0fb967aca4 on the local account branch. This is a T3 authentication change. The protected SC-060 environment is separate from this web release.

## Entry and approvals · 3.08.00

Starting point b61374d4, sq-match-control v4. Deploy entry_approval and the matching Edge handler, then the web client and finally entry_reads. Refresh older clients and sign in again. Check approved roster reads, anonymous denials, QR reservations and paired scoring. The shared PIN is suitable only for the trusted group. It proves knowledge of a group secret, not ownership of a specific name.

Review the queue in Admin. No alert email is sent. Hosting uses a linked, active player and a live authenticated session. Register on a separate phone using the host’s QR to associate the request with the inviting account. A pending place confirmed before the roster is committed holds the game and its events privately until every decision is in. Decline converts that place to a guest. An applicant may apply again. Two distinct saved players are still required for official Classic results. Joining after play begins only changes the display.

Recovery under a write hold requires the compatible client and Edge function. Use supabase/rollbacks/entry_reads.sql and entry_approval.sql only after checking guards and preserving access restrictions. Reverting the read hook changes who can see scores. Prefer a forward repair once requests or games exist. Keep the original migration and restricted restore definitions available.

## How to use

1. After the film or Skip, choose **Log in** with Google. Choose **Guest** for isolated play with no saved roster, history or online scores. Exit Game returns to the three choices. Use a verified Gmail or Google Workspace account. The friends build sends no email codes. Sign out on shared devices.
2. Choose **Log in** to link a player or **Register** to apply. For an existing player, select your name from unlinked profiles and enter the shared four-digit friends PIN. New player requests go to **Admin → Registrations**. Only an approved host may save games. Your sign-in works across devices. **Sign out** keeps the link. **Unlink player** requires confirmation, preserves the player and scores, and makes the profile available to link again with the same PIN. Linking a player never grants admin rights.
3. The Hub shows up to five recent official scores. An asterisk marks an older score matched by name only. **My stats** opens the full stats and achievements. Classic, Turbo and Practice preselect you. Remove yourself to score for others.
4. In Match Play tap an empty slot for **Saved Player** or **Guest Player** to enter a name. Alternatively tap **Join by QR** on Player Select. Keep the QR open while people scan. Everyone can scan the same code on separate phones. Each scan reserves a numbered guest place immediately. Closing the QR stops new entries. The host can remove any unwanted place.
5. Five places include everyone already on the card. A full or closed match still allows Hub registration. A repeat scan from the same browser can resume a reservation. A linked player can confirm their character. New players connect with Google and create their character.
6. If registered before the line-up is committed, the saved profile replaces its placeholder. Under the owner amendment of 14 December 2026, Classic Match Play is official with two or more distinct saved player IDs. A named guest or a pending QR place does not count towards two. Guests can win, and their scores stay on the board. Personal records belong to saved players. Fewer than two saved players count as Practice. Explicit Practice, Vs Shadow and Turbo keep their own modes. Finishing registration during play updates the host's label only. Historical games are unchanged.

The QR contains a random temporary invitation ID in a URL fragment. Each browser keeps its own random proof. Private tables retain hashes. A row lock serialises admission and closing. The QR accepts scans while the host screen stays open with a 15-second connectivity grace period. The host polls for names for up to 30 minutes from opening. Records expire after 30 minutes and are pruned in batches when another invite opens. This flow requires network access. Closing or reloading the host tab ends live name updates. Check the line-up before starting if connectivity drops.

**Admin → Sign in with Google** uses a separate admin session and checks active enrolment by user ID. Google must confirm the address for this sign-in. Keep **Use admin password** available for recovery. An email code does not grant admin access. Do not enrol someone based on a matching email.

For the private group, configure **SQ_FRIENDS_PLAYER_PIN** as a four-digit server secret on sq-match-control. Keep the value out of Git, browser assets and logs. Locally the ignored supabase/functions/.env supplies it. A missing or invalid setting disables existing-profile linking. A player gets five attempts per 15-minute window, shared across their profile selections. The friends PIN is only used to link an existing player.

Anyone signed in with the shared PIN can claim any unlinked profile. Verify names before linking. The PIN grants no Admin privileges. There is no PIN generator. Admin retains **Edit profiles**. Disable shared claims before public distribution. A public release needs a separate decision about ownership verification for legacy profiles.

An account owns one character and a character belongs to one account. No ownership is inferred from email, nickname, browser state or score history. Approved hosts can still select saved players and view results. Linked players may edit their own profile.

## Release gates

- Reconfirm the intended GitHub base and reconcile parallel staging work before a merge. Use a protected staging build with the correct staging Supabase URL, public key and Edge endpoint. Check the compiled app for production references and prevent production traffic. Never use the unmodified local dist as a staging deployment.
- Obtain independent authentication and database review before release. Check the service-only command grants, private RLS tables, live Auth session and email controls, Google and password method checks on admin calls, shared commentary handler, email privacy, enrolment and loss-of-access recovery. Do not delete a linked player or Auth user without a reviewed recovery procedure. The foreign keys intentionally prevent orphaned links.
- In the [Google provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) use the callback URL displayed by the correct project. Configure the exact HTTPS app return URL ending in ?sqLogin=1 and the separate admin return URL ending in ?sqAdminLogin=1 including the correct base path in the [redirect allow list](https://supabase.com/docs/guides/auth/redirect-urls). Check cancellation, denied scopes, reload and expired sessions. Confirm the [verified session methods](https://supabase.com/docs/guides/auth/jwt-fields) for both signup and returning codes on staging. Check the verified Auth identity for the matching Google email, provider, user ID, verified flag and [Google email authority](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). If Google cannot confirm the email authority, switch to an eligible Google account. Check the actual provider payload on staging. Keep OAuth secrets in the provider settings.
- Use only Google for player sessions. Keep email confirmation enabled in Supabase and preserve administrator password recovery. Do not send email codes. Ask the host for the shared player PIN only when linking an existing player.
- With explicit staging authority, capture the exact dispatcher definition and grants, Edge versions, Auth settings and web build. Keep write holds enforced for the change. Confirm no older candidate version of the private player tables exists and configure the friends secret only for private testing. The first two migrations were revised before deployment. Apply migrations 20261214201435, 20261214201928, 20261214205700 and 20261214211900 in order. Check all four affected view definitions, grants and security settings against their captured preimages. Verify two confirmed players plus three guests from creation through completion, roster changes, rankings and history. Ensure guest records do not match legacy names. Verify the public Edge rate limits for invitation creation and anonymous scans. Race distinct phones for the last slot and check polling load, disconnects, closure and expiry. Deploy sq-match-control and the shared verifier used by commentary_generate. Verify anonymous registration fails, the public read client stays isolated, and the write hold remains effective. Deploy the matching web build before opening a bounded test window. An older client must no longer be able to register without a verified session.
- Use dedicated staging identities, a synthetic legacy profile and a separately enrolled reviewer. Test real Google sign-in without an email code, competing claims in parallel sessions, shared PIN reuse, cross-account separation and retry limits, unlink, denial, logout, QR on two phones, repeat submissions, history, refresh, administrator access, and real iPhone Safari, VoiceOver and interruption recovery. Restore staging protections and read them back. No live cutover until review, CI, staging evidence and owner release approval are recorded.

## Verification and recovery

Run npm ci in the root, scripts and tools/ui-smoke with the pinned Node version. Run npm run build and npm run verify:dist. Run node --test tools/ui-smoke/player-ownership.test.mjs tools/ui-smoke/official-pairs.test.mjs. Serve dist as static files on loopback and set SQ_APP_URL to the index.html address for node tools/ui-smoke/verify-player-account.js. Also run node tools/ui-smoke/verify-account-review.js, node tools/ui-smoke/verify-hub-login.js, node tools/ui-smoke/verify-studio-accounts.js and node tools/ui-smoke/verify-studio-setup.js on the default route. Repeat the account tests with SQ_BROWSER=webkit. The tests use an intercepted provider and local PostgreSQL. They do not prove email delivery, provider settings or independent concurrent transactions.

The registration path requires a verified player bearer token, checks the current session, serialises by account, validates the existing profile fields and creates a private request. Approval creates the player and ownership link in one transaction. The service requires an admin password session or a verified Google session as well as active database enrolment. Check the following after each authorised migration. Both browser roles must be denied execution and all four private tables must have RLS enabled.

```sql
select r, has_function_privilege(r,'public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)','execute')
from unnest(array['anon','authenticated','service_role']) r;
select relname,relrowsecurity from pg_class where relnamespace='private'::regnamespace
and relname in ('sq_player_links','sq_link_attempts','sq_match_invites','sq_match_places');
select count(*) as links, count(distinct player_id) as players, count(distinct user_id) as accounts
from private.sq_player_links;
select held from private.sc004_write_control where singleton;
```

If a check fails, hold writes and registration. Restore the reviewed preimage of the dispatcher if only the first migration ran. If the fourth migration ran, first finish mixed matches under the reviewed build and apply supabase/rollbacks/official_pairs.sql under the write hold. Keep the four guest filters for accepted mixed games. Before reapplying, review the retained filters against the captured preimages. For the account migrations, review and run supabase/rollbacks/player_accounts.sql against the matching dispatcher. The script removes the feature hooks and retains private records. Restore the previous Edge, provider settings and web build. Verify grants, existing admin login, gameplay and profile counts. Reopening old anonymous registration requires a separate explicit decision. Reapplying requires review of retained private data.

## v3.07.00 · Personal Hub and player statistics

On a portrait phone, check the three Home buttons in order. Hub opens Google sign-in or the linked profile. Check Edit profile, both pages of Shateki avatars, Cancel, My stats and Back. Recent official scores are in Account settings. Pause keeps the link reserved and removes automatic selection and QR entry until resumed. The saved player and past scores remain public.

Stats opens directly. Wait for the last five scores, change player, open XP and Awards, then use Reports to reach all eight existing reports. The overview and report grid should fit at 320 × 568 and 390 × 844. Full history and expanded lists can scroll. League opens Power Rankings. Tap a ranked player and use Back to restore the board.

Only exercise deletion with disposable fixtures. Keep my name leaves a linkable saved player. Hide my name retires the player with a unique Former player label. Shared score slots and totals remain. Enrolled administrators retain their independent login. Other logins are removed by the authorised server after the profile transaction. If Auth fails, the Hub offers a retry and blocks new links until the login has been removed.

### Release checks and recovery

Use the ownership fixture and the Studio standings check. Inspect the following aggregate checks before and after deployment where applicable. Only the service role should have dispatcher access. The pending table requires row security.

```sql
select
  has_function_privilege('service_role','public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)','execute') as service_access,
  has_function_privilege('anon','public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)','execute') as anon_access,
  has_function_privilege('authenticated','public.sq_sc004_command(text,text,jsonb,text,uuid,uuid)','execute') as browser_access,
  (select relrowsecurity from pg_class where oid='private.sq_hub_deletions'::regclass) as queue_rls,
  (select count(*) from private.sq_hub_deletions) as pending,
  (select count(*) from private.sq_player_links) as linked,
  (select count(*) from public.games) as games,
  (select count(*) from public.matches) as matches,
  (select held from private.sc004_write_control where singleton) as held;
```

To disable the feature, restore web assets and the match handler from 610e8620. Keep the additive migration in place to preserve paused links and pending requests. Check for pending deletions before withdrawing the retry flow. A rollback cannot undo a completed deletion or restore a removed identity. Do not apply the earlier full account rollback for this UI release.

### Creative references

The approved 3.0 walk-on uses Blender and Remotion. PixelLab Arcade Art is also recorded in the creative workflow. This release reuses the existing arena, player portraits and Home icons. No new video render is required.

## Admin and portraits · 3.09.00

Open Admin with an enrolled account. Registrations is grey when empty. A count in VIDE opens the same queue. Review the applicant, switch VVIP on if appropriate and use Amend avatar before confirming approval. A failed request check leaves a manual retry.

Use Saved Player Admin to find a player, change first name, nickname, surname or initials, and save. VVIP grants access to the whole private set. Switching off replaces a private selection with a public portrait. Choose another public image before saving if preferred. Existing selections are preserved on unrelated edits.

Use Add Avatar to select a JPG, PNG or WebP up to 10 MB. Check the square crop. The default is VVIP. Select Normal and confirm to make a public upload. Approved players can pick uploaded images in Hub after refreshing. Chosen pictures are visible to other players in games. Canva edits do not automatically publish.

The two Canva designs share 20 pages, mapped to sprite IDs 10–29. IDs 1–9 are private, 30–32 retain legacy display only. Uploaded artwork has a separate server mapping with ID 10 for compatibility. Restore prior functions with supabase/rollbacks/admin_portraits.sql only after reverting the web client. Retain all private data and review any subsequent migration before restoring.
