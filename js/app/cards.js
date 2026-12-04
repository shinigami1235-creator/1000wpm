// The card set and what you own (js/app/collection.js draws it, js/app/card3d.js renders a card).
// Saved in WPM.modeData('cards'): { got: { '001': { first: 'YYYY-MM-DD', n, top } } }.
// Card 001 is earned by being in the raid when Syntax Error goes down (js/app/boss.js calls Cards.earn).
// The back names the operator who did the most damage in the kill that earned it, and keeps the first one.
window.Cards = (() => {
  const SET = [
    {
      no: '001', id: 'syntax-error', kind: 'BOSS', name: 'SYNTAX ERROR', sub: 'SYSTEM ENFORCER',
      text: ['The first corruption in Keyspace, and the biggest.', 'It learns from every raid that fights it.'],
      stats: [['PHASES', '8', 'shield'], ['TYPE', 'RAID BOSS', 'gauge'], ['AI LEVEL', 'S++', 'chip'], ['THREAT', '', 'threat']],
      where: 'IN THE WORLD BOSS',
      art: { bg: 'assets/cards/syntax-error-bg.webp', boss: 'assets/cards/syntax-error-boss.webp' },
      earn: 'Be in the raid when Syntax Error goes down.',
    },
    { no: '002', id: 'kernel-hydra', name: 'Kernel Hydra', soon: true },
    { no: '003', id: 'compiler', name: 'The Compiler', soon: true },
    { no: '004', id: 'leviathan', name: 'Packet Leviathan', soon: true },
    { no: '005', id: 'sovereign', name: 'Sovereign Protocol', soon: true },
  ];
  const data = () => (window.WPM && WPM.modeData && WPM.modeData('cards')) || { got: {} };
  const owned = no => (data().got || {})[no] || null;
  const today = () => new Date().toISOString().slice(0, 10);

  // returns true the first time you get a card
  function earn(no, top) {
    if (!window.WPM || !WPM.setModeData) return false;
    const d = data(); d.got = d.got || {};
    const had = d.got[no];
    d.got[no] = had ? { ...had, n: (had.n || 1) + 1 } : { first: today(), n: 1, top: top || '' };
    WPM.setModeData('cards', d);
    if (!had && window.Toast) {
      const c = SET.find(x => x.no === no);
      Toast('t-ach', `<span>New card: <b>${UI.esc(c ? c.name : no)}</b>. <a class="green" href="#/collection">See it in your Collection</a></span>`, 6000);
    }
    return !had;
  }

  return { SET, owned, earn, count: () => SET.filter(c => owned(c.no)).length };
})();
