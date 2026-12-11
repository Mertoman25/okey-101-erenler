(function (global) {
  'use strict';

  var Okey101 = (global.Okey101 = global.Okey101 || {});

  var PLAYER_COLORS = ['#0f766e', '#b45309', '#be123c', '#1d4ed8'];
  var TEAM_COLORS = ['#0f766e', '#b45309'];

  var RULE_PRESETS = {
    classic: {
      id: 'classic',
      name: 'Klasik Aile 101',
      description: 'Açmayana +202, işlek/hata +101, bitene -101, özel bitişte x2',
      rules: {
        presetId: 'classic',
        totalRounds: 7,
        penaltyAmount: 101,
        okeyDiscardPenalty: 101,
        unopenedPenalty: 202,
        finishBonus: -101,
        specialFinishBonus: -202,
        okeyMultiplier: 2,
        eldenMultiplier: 2,
        ciftMultiplier: 2,
        doubleUnopenedToo: true,
        partnerExemptOnWin: true,
        trackDealer: true
      }
    },
    plus: {
      id: 'plus',
      name: '101 Okey Plus Tarzı',
      description: '5 el, açmayana +202 (+404 katlamalı), hızlı ceza +101',
      rules: {
        presetId: 'plus',
        totalRounds: 5,
        penaltyAmount: 101,
        okeyDiscardPenalty: 101,
        unopenedPenalty: 202,
        finishBonus: -101,
        specialFinishBonus: -202,
        okeyMultiplier: 2,
        eldenMultiplier: 2,
        ciftMultiplier: 2,
        doubleUnopenedToo: true,
        partnerExemptOnWin: true,
        trackDealer: true
      }
    },
    simple: {
      id: 'simple',
      name: 'Sade / Katlamasız',
      description: 'Katlama yok (x1), açmayana +101, her ceza +101, bitene -101',
      rules: {
        presetId: 'simple',
        totalRounds: 7,
        penaltyAmount: 101,
        okeyDiscardPenalty: 101,
        unopenedPenalty: 101,
        finishBonus: -101,
        specialFinishBonus: -101,
        okeyMultiplier: 1,
        eldenMultiplier: 1,
        ciftMultiplier: 1,
        doubleUnopenedToo: false,
        partnerExemptOnWin: true,
        trackDealer: true
      }
    }
  };

  var PENALTY_DEFINITIONS = [
    {
      id: 'islek',
      label: 'İşlek Taş Attı',
      shortLabel: 'İşlek',
      icon: '⚡',
      ruleKey: 'penaltyAmount'
    },
    {
      id: 'okey_at',
      label: 'Okey Attı',
      shortLabel: 'Okey Atma',
      icon: '🃏',
      ruleKey: 'okeyDiscardPenalty'
    },
    {
      id: 'yanlis_ac',
      label: 'Yanlış / Eksik Açtı',
      shortLabel: 'Yanlış Açma',
      icon: '🚫',
      ruleKey: 'penaltyAmount'
    },
    {
      id: 'ihlal',
      label: 'Kural / Sıra İhlali',
      shortLabel: 'Kural İhlali',
      icon: '⚠️',
      ruleKey: 'penaltyAmount'
    }
  ];

  function describeRules(rules) {
    if (!rules) return '';
    var roundsLabel = Number(rules.totalRounds) > 0 ? rules.totalRounds + ' El' : 'Sınırsız';
    var multOn = Number(rules.okeyMultiplier) > 1 || Number(rules.eldenMultiplier) > 1 || Number(rules.ciftMultiplier) > 1;
    return roundsLabel + ' • Ceza +' + Number(rules.penaltyAmount) + ' • Açmama +' + Number(rules.unopenedPenalty) + ' • Bitiş ' + Number(rules.finishBonus) + (multOn ? ' • 2×' : ' • 1×');
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function makeId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getPenaltyButtons(rules) {
    return PENALTY_DEFINITIONS.map(function (def) {
      var pts = Number(rules[def.ruleKey]);
      if (!Number.isFinite(pts)) pts = 101;
      return {
        id: def.id,
        label: def.label,
        shortLabel: def.shortLabel,
        icon: def.icon,
        points: pts
      };
    });
  }

  function createDefaultParticipants(mode, playerCount) {
    if (mode === 'esli') {
      return [
        {
          id: 'team_1',
          name: 'Bizim Takım',
          color: TEAM_COLORS[0],
          members: [
            { id: 't1_m1', name: '1. Oyuncu' },
            { id: 't1_m2', name: '2. Oyuncu' }
          ]
        },
        {
          id: 'team_2',
          name: 'Karşı Takım',
          color: TEAM_COLORS[1],
          members: [
            { id: 't2_m1', name: '3. Oyuncu' },
            { id: 't2_m2', name: '4. Oyuncu' }
          ]
        }
      ];
    }

    var count = Math.max(2, Math.min(4, Number(playerCount) || 4));
    var defaultNames = ['Anne', 'Baba', 'Oyuncu 3', 'Oyuncu 4'];
    var list = [];
    for (var i = 0; i < count; i++) {
      list.push({
        id: 'p_' + (i + 1),
        name: defaultNames[i],
        color: PLAYER_COLORS[i % PLAYER_COLORS.length]
      });
    }
    return list;
  }

  function createNewGame(options) {
    var opts = options || {};
    var mode = opts.mode === 'esli' ? 'esli' : 'tekli';
    var preset = RULE_PRESETS[opts.presetId] || RULE_PRESETS.classic;
    var rules = clone(opts.rules || preset.rules);

    var participants;
    if (Array.isArray(opts.participants) && opts.participants.length >= 2) {
      participants = clone(opts.participants);
    } else {
      participants = createDefaultParticipants(mode, opts.playerCount || 4);
    }

    return {
      id: makeId('game'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      mode: mode,
      rules: rules,
      participants: participants,
      currentRound: 1,
      dealerIndex: Number(opts.dealerIndex) || 0,
      currentPenalties: [],
      currentOpened: {},
      rounds: [],
      status: 'active',
      historyStack: []
    };
  }

  function isSeatOpened(game, seatKey) {
    return Boolean(game && game.currentOpened && game.currentOpened[seatKey]);
  }

  function toggleSeatOpened(game, seatKey) {
    if (!game || !seatKey) return false;
    if (!game.currentOpened) game.currentOpened = {};
    game.currentOpened[seatKey] = !game.currentOpened[seatKey];
    if (!game.currentOpened[seatKey]) {
      delete game.currentOpened[seatKey];
    }
    game.updatedAt = new Date().toISOString();
    return Boolean(game.currentOpened[seatKey]);
  }

  function hasAnyOpenedInRound(game) {
    if (!game || !game.currentOpened) return false;
    return Object.keys(game.currentOpened).some(function (k) {
      return Boolean(game.currentOpened[k]);
    });
  }

  function getSeatCount(game) {
    if (!game) return 4;
    if (game.mode === 'esli') {
      return 4;
    }
    return game.participants.length;
  }

  function getDealerLabel(game) {
    if (!game || !game.participants || !game.participants.length) return '';
    if (game.mode === 'esli') {
      // Alternating clockwise seating: Team1-M1 -> Team2-M1 -> Team1-M2 -> Team2-M2
      var seats = [
        game.participants[0] && game.participants[0].members[0],
        game.participants[1] && game.participants[1].members[0],
        game.participants[0] && game.participants[0].members[1],
        game.participants[1] && game.participants[1].members[1]
      ].filter(Boolean);
      if (!seats.length) return '';
      var seat = seats[game.dealerIndex % seats.length];
      return seat ? seat.name : '';
    }
    var idx = game.dealerIndex % game.participants.length;
    return game.participants[idx] ? game.participants[idx].name : '';
  }

  function getTotals(game) {
    var totals = {};
    var currentPenaltiesByTarget = {};
    var roundTotalsByTarget = {};
    var penaltyCountByTarget = {};

    (game.participants || []).forEach(function (p) {
      totals[p.id] = 0;
      currentPenaltiesByTarget[p.id] = 0;
      roundTotalsByTarget[p.id] = 0;
      penaltyCountByTarget[p.id] = 0;
    });

    (game.rounds || []).forEach(function (round) {
      (game.participants || []).forEach(function (p) {
        var entry = round.entries && round.entries[p.id];
        if (entry) {
          var pts = Number(entry.totalRoundPoints) || 0;
          totals[p.id] += pts;
          roundTotalsByTarget[p.id] += pts;
        }
      });
      (round.penalties || []).forEach(function (pen) {
        if (penaltyCountByTarget[pen.targetId] !== undefined && pen.points > 0) {
          penaltyCountByTarget[pen.targetId] += 1;
        }
      });
    });

    (game.currentPenalties || []).forEach(function (pen) {
      if (totals[pen.targetId] !== undefined) {
        var pts = Number(pen.points) || 0;
        totals[pen.targetId] += pts;
        currentPenaltiesByTarget[pen.targetId] += pts;
        if (pts > 0) {
          penaltyCountByTarget[pen.targetId] += 1;
        }
      }
    });

    return {
      totals: totals,
      currentPenaltiesByTarget: currentPenaltiesByTarget,
      roundTotalsByTarget: roundTotalsByTarget,
      penaltyCountByTarget: penaltyCountByTarget
    };
  }

  function getLeaderAndTrailer(game) {
    var stats = getTotals(game);
    var list = (game.participants || []).map(function (p) {
      return { id: p.id, name: p.name, total: stats.totals[p.id] || 0 };
    });
    if (!list.length) return { minScore: 0, maxScore: 0, leaders: [], trailers: [] };

    var minScore = Math.min.apply(null, list.map(function (x) { return x.total; }));
    var maxScore = Math.max.apply(null, list.map(function (x) { return x.total; }));

    // Only highlight leader & trailer when scores actually diverge
    var hasActivity = (game.rounds && game.rounds.length > 0) || (game.currentPenalties && game.currentPenalties.length > 0);
    var diverged = hasActivity && maxScore > minScore;
    return {
      minScore: minScore,
      maxScore: maxScore,
      leaders: diverged ? list.filter(function (x) { return x.total === minScore; }).map(function (x) { return x.id; }) : [],
      trailers: diverged ? list.filter(function (x) { return x.total === maxScore; }).map(function (x) { return x.id; }) : []
    };
  }

  function computeMultiplier(rules, finishFlags, overrideMultiplier) {
    if (overrideMultiplier && Number(overrideMultiplier) >= 1) {
      return Number(overrideMultiplier);
    }
    var flags = finishFlags || {};
    var mult = 1;
    if (flags.okey) mult *= Math.max(1, Number(rules.okeyMultiplier) || 1);
    if (flags.elden) mult *= Math.max(1, Number(rules.eldenMultiplier) || 1);
    if (flags.cift) mult *= Math.max(1, Number(rules.ciftMultiplier) || 1);
    return mult;
  }

  function computeRoundOutcome(game, params) {
    var rules = game.rules;
    var winnerTargetId = params.winnerTargetId || null;
    var winnerMemberId = params.winnerMemberId || null;
    var finishFlags = params.finishFlags || { okey: false, elden: false, cift: false };
    var multiplier = winnerTargetId ? computeMultiplier(rules, finishFlags, params.overrideMultiplier) : 1;
    var isMultipliedFinish = Boolean(winnerTargetId && multiplier > 1);
    var baseFinish = Number.isFinite(Number(rules.finishBonus)) ? Number(rules.finishBonus) : -101;
    var specialBase = Number.isFinite(Number(rules.specialFinishBonus)) ? Number(rules.specialFinishBonus) : -202;
    var winnerPoints = baseFinish;
    if (isMultipliedFinish) {
      winnerPoints = multiplier > 2 ? Math.round(specialBase * (multiplier / 2)) : specialBase;
    }
    var unopenedBase = Number.isFinite(Number(rules.unopenedPenalty)) ? Math.max(0, Number(rules.unopenedPenalty)) : 202;
    var memberInputs = params.memberInputs || {};

    var finishType = 'no_winner';
    if (winnerTargetId) {
      var parts = [];
      if (finishFlags.elden) parts.push('elden');
      if (finishFlags.okey) parts.push('okey');
      if (finishFlags.cift) parts.push('cift');
      finishType = parts.length ? parts.join('+') : 'normal';
    }

    var currentPenMap = {};
    (game.participants || []).forEach(function (p) {
      currentPenMap[p.id] = 0;
    });
    (game.currentPenalties || []).forEach(function (pen) {
      if (currentPenMap[pen.targetId] !== undefined) {
        currentPenMap[pen.targetId] += Number(pen.points) || 0;
      }
    });

    var entries = {};

    if (game.mode === 'esli') {
      (game.participants || []).forEach(function (team) {
        var teamBase = 0;
        var memberBreakdown = [];

        (team.members || []).forEach(function (member) {
          var isWinnerMember = winnerTargetId === team.id && winnerMemberId === member.id;
          var isWinningPartner = winnerTargetId === team.id && winnerMemberId && winnerMemberId !== member.id;
          var input = memberInputs[member.id] || { opened: true, remainingTiles: 0, exemptPartner: rules.partnerExemptOnWin };
          var pts = 0;
          var statusText = '';

          if (isWinnerMember) {
            pts = winnerPoints;
            statusText = 'Eli Bitirdi';
          } else if (isWinningPartner && input.exemptPartner !== false) {
            pts = 0;
            statusText = 'Ortağı Bitirdi';
          } else if (!input.opened) {
            pts = multiplier > 1 && rules.doubleUnopenedToo ? unopenedBase * multiplier : unopenedBase;
            statusText = multiplier > 1 && rules.doubleUnopenedToo
              ? 'Açmadı (' + unopenedBase + '×' + multiplier + ')'
              : 'Açmadı';
          } else {
            var tiles = Math.max(0, Math.round(Number(input.remainingTiles) || 0));
            pts = tiles * multiplier;
            statusText = multiplier > 1 ? tiles + '×' + multiplier : tiles + ' taş';
          }

          teamBase += pts;
          memberBreakdown.push({
            memberId: member.id,
            name: member.name,
            points: pts,
            statusText: statusText
          });
        });

        var penPts = currentPenMap[team.id] || 0;
        entries[team.id] = {
          basePoints: teamBase,
          penaltyPoints: penPts,
          totalRoundPoints: teamBase + penPts,
          detailText: memberBreakdown.map(function (m) { return m.name + ': ' + m.statusText; }).join(' • '),
          memberBreakdown: memberBreakdown
        };
      });
    } else {
      (game.participants || []).forEach(function (player) {
        var isWinner = winnerTargetId === player.id;
        var input = memberInputs[player.id] || { opened: true, remainingTiles: 0 };
        var basePts = 0;
        var detailText = '';

        if (isWinner) {
          basePts = winnerPoints;
          detailText = 'Eli Bitirdi';
        } else if (!input.opened) {
          basePts = multiplier > 1 && rules.doubleUnopenedToo ? unopenedBase * multiplier : unopenedBase;
          detailText = multiplier > 1 && rules.doubleUnopenedToo
            ? 'Açmadı (' + unopenedBase + '×' + multiplier + ')'
            : 'Açmadı';
        } else {
          var tiles = Math.max(0, Math.round(Number(input.remainingTiles) || 0));
          basePts = tiles * multiplier;
          detailText = multiplier > 1 ? tiles + '×' + multiplier : tiles + ' taş';
        }

        var penPts = currentPenMap[player.id] || 0;
        entries[player.id] = {
          basePoints: basePts,
          penaltyPoints: penPts,
          totalRoundPoints: basePts + penPts,
          detailText: detailText
        };
      });
    }

    return {
      roundNumber: game.currentRound,
      winnerTargetId: winnerTargetId,
      winnerMemberId: winnerMemberId,
      finishType: finishType,
      finishFlags: clone(finishFlags),
      multiplier: multiplier,
      entries: entries,
      penalties: clone(game.currentPenalties || []),
      dealerIndex: game.dealerIndex
    };
  }

  function pushUndoSnapshot(game) {
    var copy = clone(game);
    delete copy.historyStack;
    var stack = Array.isArray(game.historyStack) ? game.historyStack.slice(-29) : [];
    stack.push(copy);
    game.historyStack = stack;
  }

  function addPenaltyToGame(game, payload) {
    pushUndoSnapshot(game);
    var pen = {
      id: makeId('pen'),
      round: game.currentRound,
      targetId: payload.targetId,
      memberId: payload.memberId || null,
      penaltyType: payload.penaltyType || 'custom',
      label: payload.label || 'Ceza',
      points: Math.round(Number(payload.points) || 0),
      createdAt: new Date().toISOString()
    };
    game.currentPenalties.push(pen);
    game.updatedAt = new Date().toISOString();
    return pen;
  }

  function removeCurrentPenaltyFromGame(game, penaltyId) {
    if (!game || !Array.isArray(game.currentPenalties)) return false;
    var idx = game.currentPenalties.findIndex(function (p) { return p.id === penaltyId; });
    if (idx === -1) return false;
    pushUndoSnapshot(game);
    game.currentPenalties.splice(idx, 1);
    game.updatedAt = new Date().toISOString();
    return true;
  }

  function commitRoundToGame(game, params) {
    pushUndoSnapshot(game);
    var roundObj = computeRoundOutcome(game, params);
    game.rounds.push(roundObj);
    game.currentPenalties = [];
    game.currentOpened = {};
    game.currentRound += 1;
    game.dealerIndex = (game.dealerIndex + 1) % getSeatCount(game);

    var totalRounds = Number(game.rules.totalRounds) || 0;
    if (totalRounds > 0 && game.rounds.length >= totalRounds) {
      game.status = 'finished';
    }
    game.updatedAt = new Date().toISOString();
    return roundObj;
  }

  function undoLastAction(game) {
    if (!game.historyStack || !game.historyStack.length) {
      return null;
    }
    var remainingStack = game.historyStack.slice(0, -1);
    var prev = clone(game.historyStack[game.historyStack.length - 1]);
    prev.historyStack = remainingStack;
    return prev;
  }

  function updatePastRound(game, roundIndex, params) {
    if (roundIndex < 0 || roundIndex >= game.rounds.length) return false;
    pushUndoSnapshot(game);
    var existing = game.rounds[roundIndex];
    var tempGame = clone(game);
    tempGame.currentRound = existing.roundNumber;
    tempGame.currentPenalties = clone(existing.penalties || []);
    tempGame.dealerIndex = Number(existing.dealerIndex) || 0;
    var updated = computeRoundOutcome(tempGame, params);
    game.rounds[roundIndex] = updated;
    game.updatedAt = new Date().toISOString();
    return true;
  }

  function deletePastRound(game, roundIndex) {
    if (roundIndex < 0 || roundIndex >= game.rounds.length) return false;
    pushUndoSnapshot(game);
    var wasLast = roundIndex === game.rounds.length - 1;
    var removed = game.rounds.splice(roundIndex, 1)[0];
    var seatCount = getSeatCount(game);
    if (wasLast && removed && Number.isFinite(Number(removed.dealerIndex))) {
      game.dealerIndex = Number(removed.dealerIndex) % seatCount;
    } else {
      game.dealerIndex = (game.dealerIndex - 1 + seatCount) % seatCount;
    }
    game.rounds.forEach(function (r, idx) {
      r.roundNumber = idx + 1;
      if (Array.isArray(r.penalties)) {
        r.penalties.forEach(function (pen) {
          pen.round = r.roundNumber;
        });
      }
    });
    game.currentRound = game.rounds.length + 1;
    if (Array.isArray(game.currentPenalties)) {
      game.currentPenalties.forEach(function (pen) {
        pen.round = game.currentRound;
      });
    }
    if (game.status === 'finished') {
      var totalRounds = Number(game.rules.totalRounds) || 0;
      if (totalRounds === 0 || game.rounds.length < totalRounds) {
        game.status = 'active';
      }
    }
    game.updatedAt = new Date().toISOString();
    return true;
  }

  function formatFinishLabel(finishType) {
    if (!finishType || finishType === 'no_winner') return 'Taş Bitti';
    if (finishType === 'normal') return 'Düz Bitiş';
    var map = { elden: 'Elden', okey: 'Okeyle', cift: 'Çiftle' };
    return finishType.split('+').map(function (k) { return map[k] || k; }).join(' + ');
  }

  function getPenaltySummaryByTarget(game) {
    var summary = {};
    (game.participants || []).forEach(function (p) {
      summary[p.id] = { totalPenaltyPoints: 0, count: 0, byType: {} };
    });

    function record(pen) {
      var bucket = summary[pen.targetId];
      if (!bucket) return;
      bucket.totalPenaltyPoints += Number(pen.points) || 0;
      if (pen.points > 0) bucket.count += 1;
      var key = pen.label || 'Diğer';
      bucket.byType[key] = (bucket.byType[key] || 0) + 1;
    }

    (game.rounds || []).forEach(function (r) {
      (r.penalties || []).forEach(record);
    });
    (game.currentPenalties || []).forEach(record);
    return summary;
  }

  Okey101.Rules = {
    PLAYER_COLORS: PLAYER_COLORS,
    TEAM_COLORS: TEAM_COLORS,
    RULE_PRESETS: RULE_PRESETS,
    PENALTY_DEFINITIONS: PENALTY_DEFINITIONS,
    describeRules: describeRules,
    clone: clone,
    makeId: makeId,
    getPenaltyButtons: getPenaltyButtons,
    createDefaultParticipants: createDefaultParticipants,
    createNewGame: createNewGame,
    getSeatCount: getSeatCount,
    getDealerLabel: getDealerLabel,
    isSeatOpened: isSeatOpened,
    toggleSeatOpened: toggleSeatOpened,
    hasAnyOpenedInRound: hasAnyOpenedInRound,
    getTotals: getTotals,
    getLeaderAndTrailer: getLeaderAndTrailer,
    computeMultiplier: computeMultiplier,
    computeRoundOutcome: computeRoundOutcome,
    addPenaltyToGame: addPenaltyToGame,
    removeCurrentPenaltyFromGame: removeCurrentPenaltyFromGame,
    commitRoundToGame: commitRoundToGame,
    undoLastAction: undoLastAction,
    updatePastRound: updatePastRound,
    deletePastRound: deletePastRound,
    formatFinishLabel: formatFinishLabel,
    getPenaltySummaryByTarget: getPenaltySummaryByTarget
  };
})(window);
