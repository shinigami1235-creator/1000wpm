# Rewarded ads

The World Boss battery (js/app/battery.js) offers "Watch an ad: +40%" on the repair screen, three times a day per player, resetting at local midnight. No ad network is set up yet, so the button is marked as a placeholder and the charge is added at once.

Every rewarded ad goes through one function:

```js
window.adPlayRewarded()   // -> Promise<{ ok: true } | { ok: false }>
```

`ok: true` means the player watched to the end and earns the reward. Anything else (skipped, no fill, blocked, an error) means no reward and the daily count isn't used. battery.js defines the placeholder only when `window.adPlayRewarded` doesn't exist yet, so a real one loaded earlier replaces it with no change to battery.js.

## Plugging in Google's H5 Games Ads (Ad Placement API)

1. Apply for H5 Games Ads in AdSense and get the publisher id (`ca-pub-...`).
2. Load the Ad Placement API in `index.html`, before the app scripts. The CSP needs `https://pagead2.googlesyndication.com` and `https://*.doubleclick.net` (script, frame and connect), then run `node .github/csp-tag.mjs index.html --check`:

   ```html
   <script async data-ad-client="ca-pub-XXXXXXXX" data-adbreak-test="on"
     src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>
   ```

   `data-adbreak-test="on"` shows test ads; remove it for launch.
3. Add a small file (for example `js/app/ads.js`, loaded before battery.js) that sets up the API and defines the function:

   ```js
   window.adsbygoogle = window.adsbygoogle || [];
   const adBreak = o => adsbygoogle.push(o), adConfig = adBreak;   // Google's two entry points push to the same queue
   adConfig({ preloadAdBreaks: 'on', sound: 'on' });
   window.adPlayRewarded = () => new Promise(done => {
     let earned = false;
     adBreak({
       type: 'reward', name: 'battery-charge',
       beforeReward: show => show(),                 // the player pressed our button, so show it right away
       adViewed: () => { earned = true; },
       adDismissed: () => {},
       afterAd: () => {},                            // unmute the game's audio here if it was muted in beforeAd
       beforeAd: () => {},                           // mute the game's audio (TT.setSound or BossAudio.setOn)
       adBreakDone: info => done({ ok: earned, status: info && info.breakStatus }),
     });
   });
   ```

   `adBreakDone` always runs, also when no ad was available (`breakStatus` is then `notReady`, `frequencyCapped` and so on), so the promise always settles.
4. Remove "placeholder" from the button and the line about it in `Battery.panel` (js/app/battery.js), and the `title` on the button.

## Rules to keep

- The cap (`Battery.TUNE.adsPerDay`, 3) and the amount (`TUNE.ad`, 40%) live in battery.js. With a server, the server counts ads per account and day and grants the charge; the client's count is only for the button.
- An ad is only ever played after the player presses the button. Nothing plays an ad on its own.
- Ads never pay for anything that can't be earned by playing: a rush repair costs coins earned in any mode, and the battery recharges by itself.
