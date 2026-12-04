// Test page for the collectible card (js/app/card3d.js draws it, js/app/cards.js lists the set).
// Review flags: ?no=001 picks the card, ?op=NAME the name on the back, ?ry=deg&rx=deg freeze the pose,
// ?side=back shows the back, ?shot hides the UI. window.__pose = [ryDeg, rxDeg] poses it from a script.
const Q = new URLSearchParams(location.search);
if (Q.has('shot')) document.body.classList.add('shot');
const card = { ...(Cards.SET.find(c => c.no === (Q.get('no') || '001')) || Cards.SET[0]), top: Q.get('op') || 'GID' };
const frozen = Q.has('ry') || Q.has('rx');
const fixed = [Number(Q.get('ry') || 0) + (Q.get('side') === 'back' ? 180 : 0), Number(Q.get('rx') || 0)];
window.__rendered = 0;
const view = await Card3D.mount(document.getElementById('stage'), card, {
  base: '../../', keep: Q.has('shot'),
  pose: () => window.__pose || (frozen ? fixed : null),
  onFrame: () => { window.__rendered++; },
});
document.getElementById('flip').addEventListener('click', view.flip);
addEventListener('keydown', e => { if (e.target.tagName !== 'INPUT' && (e.key === 'f' || e.key === ' ')) { e.preventDefault(); view.flip(); } });
const op = document.getElementById('op'); op.value = card.top;
op.addEventListener('input', () => { view.setTop(op.value.trim() || 'GID'); view.showBack(); });
