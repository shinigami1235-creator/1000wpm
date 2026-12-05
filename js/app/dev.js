// Owner access (Gid, 4 Dec 2026: "give me and art the full access all unlock account"). Since 5 Dec 2026 it comes
// from the account: Gid's and Art's rows in the profiles table have owner = true (set by hand in Supabase), and
// js/net/account.js keeps that in 'wpm-account' for this browser. The test switches went before launch (5 Dec 2026);
// an owner account now simply has everything:
//   - every item (WPM.owns, js/state.js), every room (js/room/tier-page.js) and all six bots (Ops.ownsBot)
//   - no World Boss battery (js/app/battery.js)
// Test coins, RoomTiers.TEST, the battery test switch, ?battery=, ?streamer= and Skip to phase are gone.
// This file loads before state.js and account.js, so it reads the stored flag directly. Anyone can still set that
// flag by hand in their own browser, which only changes their own copy; anything the server trusts must check the
// owner column itself.
//
//   Dev.on()     true in a browser signed in to an owner account
//   Dev.who()    the owner account's player name
window.Dev = (() => {
  const meta = () => { try { return JSON.parse(localStorage.getItem('wpm-account') || 'null') || {}; } catch (e) { return {}; } };
  const on = () => !!meta().owner;
  const who = () => (on() ? meta().name || 'Owner' : null);
  try { localStorage.removeItem('wpm-dev'); } catch (e) {}   // the old owner code
  if (on()) document.documentElement.classList.add('dev');
  return { on, who };
})();
