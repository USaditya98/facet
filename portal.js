'use strict';
/* Game portals. On the normal site this does nothing. The CrazyGames build (tools/build-crazygames.js) sets
   window.PORTAL = 'crazygames' and loads their SDK, and then this file:
   - starts the SDK, saves through its Data module, follows its mute setting, and reports gameplay start and stop
   - locks the game to CrazyGames domains (and localhost, for testing). */
const Portal = (() => {
  const cg = window.PORTAL === 'crazygames';
  const sdk = () => cg && window.CrazyGames && window.CrazyGames.SDK;
  let live = false, playing = false, muted = false;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  const onCG = location.hostname === 'crazygames.com' || location.hostname.endsWith('.crazygames.com');
  // Resolves once the SDK is usable, or after 8 seconds without it, so the game always starts.
  const ready = !cg ? Promise.resolve(false) : Promise.race([
    (async () => {
      const S = sdk(); if (!S) return false;
      await S.init();
      if (S.environment === 'disabled') return false;
      live = true;
      try { muted = !!S.game.settings.muteAudio; S.game.addSettingsChangeListener(q => { muted = !!q.muteAudio; }); } catch { /* older SDK */ }
      return true;
    })().catch(() => false),
    new Promise(r => setTimeout(r, 8000, false)),
  ]);
  return {
    cg, ready,
    locked: () => cg && !onCG && !local, // the CrazyGames build only runs on CrazyGames (or your own computer)
    get muted() { return muted; },
    // Saves: the Data module keeps them with the player's CrazyGames account (and in the browser for guests).
    load(key) { if (!live) return undefined; try { return sdk().data.getItem(key); } catch { return undefined; } },
    save(key, text) { if (!live) return false; try { sdk().data.setItem(key, text); return true; } catch { return false; } },
    // Gameplay start and stop: told once per change, never twice in a row.
    play() { if (live && !playing) { playing = true; try { sdk().game.gameplayStart(); } catch { /* ignore */ } } },
    pause() { if (live && playing) { playing = false; try { sdk().game.gameplayStop(); } catch { /* ignore */ } } },
  };
})();
