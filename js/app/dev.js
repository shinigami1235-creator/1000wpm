// Owner access (Gid, 4 Dec 2026: "give me and art the full access all unlock account"). The game has no server
// yet, so there are no real accounts: this is a code typed once in Settings, kept in this browser as 'wpm-dev'.
// It opens every test switch for that browser and hides them from everyone else:
//   - unlimited coins (the shop's Test coins, js/state.js)
//   - every room, tab and item in My Room (RoomTiers.TEST, js/room/tier-items.js)
//   - all six bots (Ops.ownsBot, js/app/ops.js) and no World Boss battery (js/app/battery.js)
//   - the Hangar's battery test buttons and the World Boss's Skip to phase buttons
// Only the codes' SHA-256 hashes are here. Anyone who reads the page's code can still switch it on by hand, so
// once the server and real sign-in exist this becomes an owner role on the account instead.
//
//   Dev.on()              true in a browser with owner access
//   Dev.who()             'gid' or 'art'
//   Dev.unlock(code)      Promise<boolean>; the page reloads on success
//   Dev.off()             turns it off in this browser and reloads
window.Dev = (() => {
  const KEY = 'wpm-dev';
  const CODES = {
    c469fc05345418285e7745af348e8bf8d3805c3ab0b251ef0f6fc26d623cf027: 'gid',
    '415eaae5b85de62dba9c46342e0237bbb4c216e8e7946c11b03c5f51617153e9': 'art',
  };
  const saved = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  const who = () => CODES[saved()] || null;
  const on = () => !!who();
  async function hash(s) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s).trim().toLowerCase()));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  async function unlock(code) {
    const h = await hash(code);
    if (!CODES[h]) return false;
    try { localStorage.setItem(KEY, h); } catch (e) { return false; }
    if (window.WPM && WPM.testCoins && !WPM.testing()) WPM.testCoins(true);
    setTimeout(() => location.reload(), 300);
    return true;
  }
  function off() {
    try { localStorage.removeItem(KEY); localStorage.removeItem('wpm-roomtest'); localStorage.removeItem('wpm-battery-off'); } catch (e) {}
    if (window.WPM && WPM.testCoins && WPM.testing()) WPM.testCoins(false);
    location.reload();
  }
  if (on()) document.documentElement.classList.add('dev');
  return { on, who, unlock, off };
})();
