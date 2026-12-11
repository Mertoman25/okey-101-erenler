(function (global) {
  'use strict';

  var Okey101 = (global.Okey101 = global.Okey101 || {});

  var KEYS = {
    ACTIVE_GAME: 'okey101_active_game_v1',
    MATCH_HISTORY: 'okey101_match_history_v1',
    PREFS: 'okey101_prefs_v1'
  };

  var DEFAULT_PREFS = {
    theme: 'light',
    soundEnabled: true,
    wakeLockEnabled: false,
    lastMode: 'tekli',
    lastPresetId: 'classic',
    lastRules: null,
    customRules: null,
    savedPlayers: null,
    savedTeams: null,
    familyRoster: ['Anne', 'Baba']
  };

  var GENERIC_NAMES = {
    'oyuncu 1': true,
    'oyuncu 2': true,
    'oyuncu 3': true,
    'oyuncu 4': true,
    '1. oyuncu': true,
    '2. oyuncu': true,
    '3. oyuncu': true,
    '4. oyuncu': true,
    'oyuncu': true,
    'bizim takım': true,
    'karşı takım': true
  };

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function loadPrefs() {
    var stored = safeParse(localStorage.getItem(KEYS.PREFS), {});
    var merged = {};
    Object.keys(DEFAULT_PREFS).forEach(function (k) {
      merged[k] = stored && stored[k] !== undefined ? stored[k] : DEFAULT_PREFS[k];
    });
    return merged;
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(KEYS.PREFS, JSON.stringify(prefs));
    } catch (e) {
      // Ignore storage quota errors cleanly
    }
  }

  function loadActiveGame() {
    return safeParse(localStorage.getItem(KEYS.ACTIVE_GAME), null);
  }

  function saveActiveGame(game) {
    try {
      if (!game) {
        localStorage.removeItem(KEYS.ACTIVE_GAME);
      } else {
        localStorage.setItem(KEYS.ACTIVE_GAME, JSON.stringify(game));
      }
    } catch (e) {
      // Ignore storage quota errors cleanly
    }
  }

  function loadMatchHistory() {
    var list = safeParse(localStorage.getItem(KEYS.MATCH_HISTORY), []);
    return Array.isArray(list) ? list : [];
  }

  function saveMatchToHistory(game) {
    if (!game) return;
    var history = loadMatchHistory().filter(function (item) { return item.id !== game.id; });
    var stats = Okey101.Rules.getTotals(game);
    var standings = (game.participants || []).map(function (p) {
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        total: stats.totals[p.id] || 0,
        penaltyCount: stats.penaltyCountByTarget[p.id] || 0
      };
    }).sort(function (a, b) { return a.total - b.total; });

    var snapshot = {
      id: game.id,
      finishedAt: new Date().toISOString(),
      mode: game.mode,
      totalRoundsPlayed: (game.rounds || []).length,
      presetName: (Okey101.Rules.RULE_PRESETS[game.rules.presetId] && Okey101.Rules.RULE_PRESETS[game.rules.presetId].name) || 'Özel Kurallar',
      standings: standings,
      gameSnapshot: Okey101.Rules.clone(game)
    };
    delete snapshot.gameSnapshot.historyStack;

    history.unshift(snapshot);
    if (history.length > 30) history = history.slice(0, 30);

    try {
      localStorage.setItem(KEYS.MATCH_HISTORY, JSON.stringify(history));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function deleteMatchFromHistory(matchId) {
    var history = loadMatchHistory().filter(function (item) { return item.id !== matchId; });
    try {
      localStorage.setItem(KEYS.MATCH_HISTORY, JSON.stringify(history));
    } catch (e) {
      // Ignore
    }
    return history;
  }

  function clearMatchHistory() {
    try {
      localStorage.removeItem(KEYS.MATCH_HISTORY);
    } catch (e) {
      // Ignore
    }
  }

  function addNamesToRoster(prefs, names) {
    if (!prefs) return false;
    if (!Array.isArray(prefs.familyRoster)) prefs.familyRoster = ['Anne', 'Baba'];
    var changed = false;
    (names || []).forEach(function (raw) {
      var name = String(raw || '').trim();
      if (!name) return;
      if (GENERIC_NAMES[name.toLowerCase()]) return;
      var exists = prefs.familyRoster.some(function (existing) {
        return existing.toLowerCase() === name.toLowerCase();
      });
      if (!exists) {
        prefs.familyRoster.push(name);
        changed = true;
      }
    });
    if (changed) savePrefs(prefs);
    return changed;
  }

  function removeNameFromRoster(prefs, name) {
    if (!prefs || !Array.isArray(prefs.familyRoster)) return false;
    var target = String(name || '').toLowerCase();
    var next = prefs.familyRoster.filter(function (n) {
      return n.toLowerCase() !== target;
    });
    if (next.length !== prefs.familyRoster.length) {
      prefs.familyRoster = next;
      savePrefs(prefs);
      return true;
    }
    return false;
  }

  Okey101.Storage = {
    loadPrefs: loadPrefs,
    savePrefs: savePrefs,
    addNamesToRoster: addNamesToRoster,
    removeNameFromRoster: removeNameFromRoster,
    loadActiveGame: loadActiveGame,
    saveActiveGame: saveActiveGame,
    loadMatchHistory: loadMatchHistory,
    saveMatchToHistory: saveMatchToHistory,
    deleteMatchFromHistory: deleteMatchFromHistory,
    clearMatchHistory: clearMatchHistory
  };
})(window);
