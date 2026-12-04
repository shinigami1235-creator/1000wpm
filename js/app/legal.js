// #/privacy and #/terms (Gid, 5 Dec 2026). Plain pages linked from the footer. Change the date in EFFECTIVE when
// either text changes. Run by Art (10000wpm) in Thailand, so the privacy policy follows Thailand's PDPA. Contact is support@stormtyper.com, which Forward Email sends to the Stormtyper Gmail.
(() => {
  const EFFECTIVE = '5 December 2026';
  const MAIL = '<a href="mailto:support@stormtyper.com">support@stormtyper.com</a>';

  const PRIVACY = `
    <h1>Privacy policy</h1>
    <p class="lg-date">Effective ${EFFECTIVE}</p>
    <p>This page covers what Stormtyper keeps about you, where it's stored and how to delete it. Stormtyper is the typing game at stormtyper.com, run by Art (10000wpm) in Thailand. Art is the data controller under Thailand's Personal Data Protection Act B.E. 2562 (2019), and questions go to ${MAIL}.</p>

    <h2>Playing as a guest</h2>
    <p>Guests send us nothing. Your name, coins, items, runs and settings stay in your browser's storage on that device and clearing the site's data in your browser deletes them.</p>

    <h2>What an account keeps</h2>
    <ul>
      <li>Your email address, to send your sign-in code.</li>
      <li>Your date of birth, since accounts are for players 13 and over.</li>
      <li>Your player name and Operator number, shown on your Operator ID.</li>
      <li>Your game progress, so it loads on every device you sign in on: coins, items, bots, runs, scores and settings.</li>
    </ul>

    <h2>Why we use it</h2>
    <p>To run the account you asked for: signing you in, saving your progress and showing your Operator ID. We don't use it for anything else.</p>

    <h2>Who stores it</h2>
    <p>Three companies run parts of the game for us:</p>
    <ul>
      <li><b>Supabase</b> runs sign-in and holds accounts and saves on servers in Singapore.</li>
      <li><b>Resend</b> sends the sign-in code emails from servers in Tokyo so it sees your email address.</li>
      <li><b>GitHub Pages</b> serves the site's files and sees what any website host sees, like your IP address.</li>
    </ul>
    <p>Supabase and Resend keep your data outside Thailand, in Singapore and Japan.</p>

    <h2>What we don't do</h2>
    <p>There are no ads, no ad tracking and no analytics. We don't sell your data or share it for marketing.</p>

    <h2>Browser storage</h2>
    <p>The game keeps your progress, your settings and your sign-in in your browser's local storage. It sets no cookies.</p>

    <h2>Players under 13</h2>
    <p>Accounts are for players 13 and over. Sign-up asks for your date of birth before your email. Anyone younger keeps playing as a guest so nothing about them reaches us. If you think a child under 13 has an account, email ${MAIL} and we'll delete it.</p>

    <h2>How long we keep it</h2>
    <p>Your account and its save stay until you delete them.</p>

    <h2>Your rights</h2>
    <p>Under the PDPA you can:</p>
    <ul>
      <li>get a copy of your data, including in a form you can move to another service</li>
      <li>have wrong data corrected, and change your player name yourself on your Profile</li>
      <li>have your data deleted with Delete account under Profile &gt; Account, which deletes your email, date of birth, name and save</li>
      <li>object to how we use your data, ask us to pause using it, or withdraw consent you gave</li>
      <li>complain to Thailand's Personal Data Protection Committee</li>
    </ul>
    <p>For anything you can't do in the game, email ${MAIL}.</p>

    <h2>Changes</h2>
    <p>When this policy changes, the new version goes on this page with a new date.</p>

    <h2>Law</h2>
    <p>This policy is governed by the laws of Thailand.</p>

    <p class="lg-see">The rules for playing are in the <a href="#/terms">Terms of play</a>.</p>`;

  const TERMS = `
    <h1>Terms of play</h1>
    <p class="lg-date">Effective ${EFFECTIVE}</p>
    <p>These are the rules for playing Stormtyper at stormtyper.com, run by Art (10000wpm) in Thailand. Playing the game or making an account means you accept them. Questions go to ${MAIL}.</p>

    <h2>Accounts</h2>
    <p>Accounts are for players 13 and over. Keep your email account secure since anyone who can read it can sign in as you.</p>

    <h2>Play fair</h2>
    <p>Don't cheat. That covers:</p>
    <ul>
      <li>editing your save, coins or items, by hand or with a tool</li>
      <li>using bots, macros or scripts to type for you in duels, party runs, the World Boss or any mode other players share or rank</li>
      <li>using a bug to get coins, items or scores instead of reporting it to ${MAIL}</li>
    </ul>

    <h2>Names and chat</h2>
    <p>Names and chat messages can't contain slurs, harassment, threats or anyone's personal details like phone numbers or addresses. The game filters some words and a word getting past the filter doesn't make it allowed.</p>

    <h2>What we can do</h2>
    <p>We can reset the progress of, rename, suspend or delete an account that breaks these rules.</p>

    <h2>The game is still being built</h2>
    <p>Stormtyper is provided as it is while we build it. Features change and things break so we may reset everyone's progress when we need to.</p>

    <h2>Purchases and loot boxes</h2>
    <p>Nothing in the game costs real money yet. Paid items will come with their own terms before they go on sale. Loot boxes are opened with in-game coins and hold only in-game items and the shop shows the odds for every rarity.</p>

    <h2>Changes</h2>
    <p>When these terms change, the new version goes on this page with a new date and playing after that means you accept it.</p>

    <h2>Law</h2>
    <p>These terms are governed by the laws of Thailand.</p>

    <p class="lg-see">What we keep about you is in the <a href="#/privacy">Privacy policy</a>.</p>`;

  const page = (title, html) => ({
    title,
    mount(el) { el.innerHTML = `<article class="panel legal">${html}</article>`; },
    unmount() {},
  });
  Router.register('privacy', page('Privacy policy', PRIVACY));
  Router.register('terms', page('Terms of play', TERMS));
})();
