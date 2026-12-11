(function (global) {
  'use strict';

  var Okey101 = global.Okey101;
  var Rules = Okey101.Rules;
  var Storage = Okey101.Storage;
  var Calculator = Okey101.Calculator;
  var Share = Okey101.Share;

  var state = {
    prefs: null,
    game: null,
    activeTab: 'masa',
    deferredPrompt: null,
    audioCtx: null,
    wakeLockSentinel: null
  };

  // ---------- Helpers ----------
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSigned(num) {
    var n = Number(num) || 0;
    return n > 0 ? '+' + n : String(n);
  }

  function formatDateTR(iso) {
    try {
      return new Date(iso).toLocaleString('tr-TR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return '';
    }
  }

  function playTone(kind) {
    if (!state.prefs || !state.prefs.soundEnabled) return;
    try {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      if (state.audioCtx.state === 'suspended') {
        state.audioCtx.resume();
      }
      var ctx = state.audioCtx;
      var now = ctx.currentTime;

      function beep(freq, start, duration, type, vol) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(vol || 0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration);
      }

      if (kind === 'penalty') {
        beep(320, now, 0.09, 'triangle', 0.1);
        beep(240, now + 0.07, 0.12, 'triangle', 0.08);
      } else if (kind === 'round') {
        beep(523.25, now, 0.1, 'sine', 0.08);
        beep(659.25, now + 0.08, 0.14, 'sine', 0.09);
      } else if (kind === 'win') {
        beep(523.25, now, 0.12, 'sine', 0.09);
        beep(659.25, now + 0.1, 0.12, 'sine', 0.09);
        beep(783.99, now + 0.2, 0.24, 'sine', 0.1);
      } else {
        beep(440, now, 0.06, 'sine', 0.05);
      }
    } catch (e) {
      // Audio unavailable
    }
  }

  function showToast(message, showUndo) {
    var container = document.getElementById('toastContainer');
    if (!container) return;

    var toast = document.createElement('div');
    toast.className = 'toast';

    var textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (showUndo) {
      var undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'toast-undo-btn';
      undoBtn.textContent = 'Geri Al';
      undoBtn.addEventListener('click', function () {
        handleUndo();
        toast.remove();
      });
      toast.appendChild(undoBtn);
    }

    container.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.remove();
    }, 3600);
  }

  function persistGame() {
    Storage.saveActiveGame(state.game);
  }

  // ---------- Theme & Header ----------
  function applyTheme() {
    var theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
      themeBtn.title = theme === 'dark' ? 'Açık Masa Teması' : 'Gece Masası Teması';
    }
    var soundBtn = document.getElementById('soundToggleBtn');
    if (soundBtn) {
      soundBtn.textContent = state.prefs.soundEnabled ? '🔊' : '🔇';
    }
    var wakeBtn = document.getElementById('wakeLockBtn');
    if (wakeBtn) {
      wakeBtn.classList.toggle('is-active', Boolean(state.prefs.wakeLockEnabled));
      wakeBtn.title = state.prefs.wakeLockEnabled ? 'Ekran Açık Tutuluyor (Kapat)' : 'Ekranı Açık Tut';
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0a1b13' : '#0f5132');
    }
  }

  function acquireWakeLock(silent) {
    if (!('wakeLock' in navigator)) {
      state.prefs.wakeLockEnabled = false;
      Storage.savePrefs(state.prefs);
      applyTheme();
      if (!silent) showToast('Tarayıcınız "Ekranı Açık Tut" özelliğini desteklemiyor', false);
      return Promise.resolve(false);
    }
    return navigator.wakeLock.request('screen').then(function (sentinel) {
      state.wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', function () {
        if (state.wakeLockSentinel === sentinel) {
          state.wakeLockSentinel = null;
        }
      });
      return true;
    }).catch(function () {
      state.prefs.wakeLockEnabled = false;
      Storage.savePrefs(state.prefs);
      applyTheme();
      if (!silent) showToast('Ekran açık tutma izni alınamadı', false);
      return false;
    });
  }

  function releaseWakeLock() {
    if (state.wakeLockSentinel) {
      try {
        state.wakeLockSentinel.release();
      } catch (e) {}
      state.wakeLockSentinel = null;
    }
  }

  function toggleWakeLock(desired) {
    var next = desired !== undefined ? Boolean(desired) : !state.prefs.wakeLockEnabled;
    state.prefs.wakeLockEnabled = next;
    Storage.savePrefs(state.prefs);
    applyTheme();
    if (next) {
      acquireWakeLock(false).then(function (ok) {
        if (ok) showToast('Ekran oyun boyunca açık kalacak', false);
        if (state.activeTab === 'kurallar') renderKurallarTab();
      });
    } else {
      releaseWakeLock();
      showToast('Ekran açık tutma kapatıldı', false);
      if (state.activeTab === 'kurallar') renderKurallarTab();
    }
  }

  function updateHeaderSubtitle() {
    var el = document.getElementById('headerSubtitle');
    if (!el || !state.game) return;
    var presetName = (Rules.RULE_PRESETS[state.game.rules.presetId] && Rules.RULE_PRESETS[state.game.rules.presetId].name) || 'Özel Kurallar';
    var modeLabel = state.game.mode === 'esli' ? 'Eşli' : 'Tekli';
    var roundsLabel = state.game.rules.totalRounds > 0 ? state.game.rules.totalRounds + ' El' : 'Serbest';
    el.textContent = modeLabel + ' • ' + presetName + ' • ' + roundsLabel;
  }

  // ---------- Modal Manager ----------
  var modalBackdrop = null;
  var modalTitleEl = null;
  var modalBodyEl = null;
  var modalFooterEl = null;

  function openModal(title, bodyHtml, footerHtml) {
    modalTitleEl.textContent = title;
    modalBodyEl.innerHTML = bodyHtml || '';
    modalFooterEl.innerHTML = footerHtml || '';
    modalBackdrop.classList.remove('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    modalBodyEl.innerHTML = '';
    modalFooterEl.innerHTML = '';
    document.body.style.overflow = '';
  }

  // ---------- Actions ----------
  function handleUndo() {
    if (!state.game) return;
    var wasFinished = state.game.status === 'finished';
    var prev = Rules.undoLastAction(state.game);
    if (!prev) return;
    state.game = prev;
    if (wasFinished && state.game.status !== 'finished') {
      Storage.deleteMatchFromHistory(state.game.id);
    } else if (state.game.status === 'finished') {
      Storage.saveMatchToHistory(state.game);
    }
    persistGame();
    playTone('click');
    renderAll();
    showToast('Son işlem geri alındı', false);
  }

  function applyQuickPenalty(targetId, memberId, penaltyType, label, points) {
    if (!state.game) return;
    var target = state.game.participants.find(function (p) { return p.id === targetId; });
    if (!target) return;

    var displayName = target.name;
    if (memberId && target.members) {
      var m = target.members.find(function (x) { return x.id === memberId; });
      if (m) displayName = m.name + ' (' + target.name + ')';
    }

    Rules.addPenaltyToGame(state.game, {
      targetId: targetId,
      memberId: memberId || null,
      penaltyType: penaltyType,
      label: label,
      points: points
    });

    persistGame();
    playTone('penalty');
    renderAll();
    showToast(displayName + ': ' + formatSigned(points) + ' ' + label, true);
  }

  function removeCurrentPenalty(penaltyId) {
    if (!state.game) return;
    if (!Rules.removeCurrentPenaltyFromGame(state.game, penaltyId)) return;
    persistGame();
    renderAll();
    showToast('Ceza kaldırıldı', true);
  }

  function rotateDealer() {
    if (!state.game) return;
    state.game.dealerIndex = (state.game.dealerIndex + 1) % Rules.getSeatCount(state.game);
    persistGame();
    renderMasaTab();
  }

  // ---------- Penalty Sheet Modal ----------
  function openPenaltyModal(targetId) {
    var game = state.game;
    var target = game.participants.find(function (p) { return p.id === targetId; });
    if (!target) return;

    var selectedMemberId = game.mode === 'esli' && target.members && target.members[0] ? target.members[0].id : null;
    var buttons = Rules.getPenaltyButtons(game.rules);

    var html = '';
    if (game.mode === 'esli' && target.members && target.members.length) {
      html += '<div class="field-group">';
      html += '  <span class="field-label">Cezayı Kim Yedi? (İsteğe bağlı)</span>';
      html += '  <div class="choice-grid" id="penMemberChoices">';
      target.members.forEach(function (m, idx) {
        html += '<button type="button" class="choice-pill' + (idx === 0 ? ' selected' : '') + '" data-member-id="' + escapeHtml(m.id) + '">' + escapeHtml(m.name) + '</button>';
      });
      html += '    <button type="button" class="choice-pill" data-member-id="">Genel Takım</button>';
      html += '  </div>';
      html += '</div>';
    }

    html += '<div class="field-group">';
    html += '  <span class="field-label">Tek Dokunuşlu Cezalar</span>';
    html += '  <div class="penalty-grid">';
    buttons.forEach(function (b) {
      html += '<button type="button" class="penalty-option-btn" data-pen-id="' + escapeHtml(b.id) + '" data-pen-label="' + escapeHtml(b.shortLabel) + '" data-pen-pts="' + b.points + '">';
      html += '  <span class="penalty-option-title"><span>' + b.icon + '</span><span>' + escapeHtml(b.label) + '</span></span>';
      html += '  <span class="penalty-option-pts">+' + b.points + ' puan</span>';
      html += '</button>';
    });
    html += '  </div>';
    html += '</div>';

    html += '<div class="field-group">';
    html += '  <span class="field-label">Özel Puan Ekle / Düş</span>';
    html += '  <div class="choice-grid" style="margin-bottom:8px;">';
    [-101, -50, 50, 202].forEach(function (val) {
      html += '<button type="button" class="choice-pill" data-quick-custom="' + val + '">' + formatSigned(val) + '</button>';
    });
    html += '  </div>';
    html += '  <div class="custom-pts-row">';
    html += '    <input type="number" id="customPenaltyInput" class="input" placeholder="Puan (ör. 101)" inputmode="numeric" min="1">';
    html += '    <button type="button" id="subtractCustomPenaltyBtn" class="btn btn-secondary">− Düş</button>';
    html += '    <button type="button" id="applyCustomPenaltyBtn" class="btn btn-primary">+ Ekle</button>';
    html += '  </div>';
    html += '</div>';

    openModal(
      target.name + ' — Ceza / Puan',
      html,
      '<button type="button" class="btn btn-ghost" id="closePenModalBtn">Kapat</button>'
    );

    var memberGroup = document.getElementById('penMemberChoices');
    if (memberGroup) {
      memberGroup.querySelectorAll('[data-member-id]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          memberGroup.querySelectorAll('[data-member-id]').forEach(function (b) { b.classList.remove('selected'); });
          btn.classList.add('selected');
          selectedMemberId = btn.getAttribute('data-member-id') || null;
        });
      });
    }

    modalBodyEl.querySelectorAll('[data-pen-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rawPts = Number(btn.getAttribute('data-pen-pts'));
        var pts = Number.isFinite(rawPts) ? rawPts : 101;
        var label = btn.getAttribute('data-pen-label') || 'Ceza';
        var penType = btn.getAttribute('data-pen-id') || 'custom';
        closeModal();
        applyQuickPenalty(targetId, selectedMemberId, penType, label, pts);
      });
    });

    modalBodyEl.querySelectorAll('[data-quick-custom]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pts = Number(btn.getAttribute('data-quick-custom'));
        closeModal();
        applyQuickPenalty(targetId, selectedMemberId, 'custom', pts < 0 ? 'Puan Düşümü' : 'Özel Puan', pts);
      });
    });

    var customInput = document.getElementById('customPenaltyInput');
    var customAddBtn = document.getElementById('applyCustomPenaltyBtn');
    var customSubBtn = document.getElementById('subtractCustomPenaltyBtn');
    function submitCustomPenalty(sign) {
      if (!customInput) return;
      var val = parseInt(customInput.value, 10);
      if (!Number.isFinite(val) || val === 0) {
        customInput.focus();
        return;
      }
      var finalPts = sign < 0 ? -Math.abs(val) : val;
      closeModal();
      applyQuickPenalty(targetId, selectedMemberId, 'custom', finalPts < 0 ? 'Puan Düşümü' : 'Özel Puan', finalPts);
    }
    if (customAddBtn) customAddBtn.addEventListener('click', function () { submitCustomPenalty(1); });
    if (customSubBtn) customSubBtn.addEventListener('click', function () { submitCustomPenalty(-1); });

    var closeBtn = document.getElementById('closePenModalBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
  }

  // ---------- Quick Rename Player Modal ----------
  function openRenameModal(targetId) {
    var game = state.game;
    var target = game.participants.find(function (p) { return p.id === targetId; });
    if (!target) return;

    var html = '<div class="field-group">';
    html += '  <label class="field-label" for="renameMainInput">' + (game.mode === 'esli' ? 'Takım Adı' : 'Oyuncu Adı') + '</label>';
    html += '  <input type="text" id="renameMainInput" class="input" maxlength="24" value="' + escapeHtml(target.name) + '">';
    html += '</div>';

    if (game.mode === 'esli' && target.members) {
      target.members.forEach(function (m, idx) {
        html += '<div class="field-group">';
        html += '  <label class="field-label" for="renameMember_' + idx + '">' + (idx + 1) + '. Ortak Adı</label>';
        html += '  <input type="text" id="renameMember_' + idx + '" class="input" maxlength="20" value="' + escapeHtml(m.name) + '">';
        html += '</div>';
      });
    }

    openModal(
      'İsim Düzenle',
      html,
      '<button type="button" class="btn btn-ghost" id="renameCancelBtn">İptal</button>' +
      '<button type="button" class="btn btn-primary" id="renameSaveBtn">Kaydet</button>'
    );

    document.getElementById('renameCancelBtn').addEventListener('click', closeModal);
    document.getElementById('renameSaveBtn').addEventListener('click', function () {
      var collected = [];
      var mainVal = (document.getElementById('renameMainInput').value || '').trim();
      if (mainVal) {
        target.name = mainVal;
        if (game.mode !== 'esli') collected.push(mainVal);
      }
      if (game.mode === 'esli' && target.members) {
        target.members.forEach(function (m, idx) {
          var v = (document.getElementById('renameMember_' + idx).value || '').trim();
          if (v) {
            m.name = v;
            collected.push(v);
          }
        });
      }
      Storage.addNamesToRoster(state.prefs, collected);
      persistGame();
      closeModal();
      renderAll();
    });
  }

  // ---------- Round End / Edit Wizard Modal ----------
  function openRoundModal(editRoundIndex) {
    var game = state.game;
    var isEditing = Number.isInteger(editRoundIndex) && editRoundIndex >= 0 && editRoundIndex < game.rounds.length;
    var editingRound = isEditing ? game.rounds[editRoundIndex] : null;

    var draft = {
      winnerTargetId: undefined,
      winnerMemberId: null,
      finishFlags: { okey: false, elden: false, cift: false },
      overrideMultiplier: null,
      memberInputs: {},
      activeCalcKey: null
    };

    // Build flat list of seats for input rows
    function getSeatItems() {
      var list = [];
      if (game.mode === 'esli') {
        game.participants.forEach(function (team) {
          (team.members || []).forEach(function (member) {
            list.push({
              key: member.id,
              targetId: team.id,
              targetName: team.name,
              color: team.color,
              memberId: member.id,
              name: member.name
            });
          });
        });
      } else {
        game.participants.forEach(function (p) {
          list.push({
            key: p.id,
            targetId: p.id,
            targetName: p.name,
            color: p.color,
            memberId: null,
            name: p.name
          });
        });
      }
      return list;
    }

    var seats = getSeatItems();
    var anyOpenedMarked = !isEditing && Rules.hasAnyOpenedInRound(game);
    seats.forEach(function (s) {
      draft.memberInputs[s.key] = {
        opened: anyOpenedMarked ? Rules.isSeatOpened(game, s.key) : true,
        remainingTiles: '',
        exemptPartner: game.rules.partnerExemptOnWin !== false
      };
    });

    if (isEditing && editingRound) {
      draft.winnerTargetId = editingRound.winnerTargetId || null;
      draft.winnerMemberId = editingRound.winnerMemberId || null;
      draft.finishFlags = editingRound.finishFlags
        ? Rules.clone(editingRound.finishFlags)
        : { okey: false, elden: false, cift: false };
      var computed = Rules.computeMultiplier(game.rules, draft.finishFlags, null);
      if (editingRound.multiplier && editingRound.multiplier !== computed) {
        draft.overrideMultiplier = editingRound.multiplier;
      }

      if (game.mode === 'esli') {
        game.participants.forEach(function (team) {
          var entry = editingRound.entries && editingRound.entries[team.id];
          if (!entry || !entry.memberBreakdown) return;
          entry.memberBreakdown.forEach(function (mb) {
            var opened = mb.statusText.indexOf('Açmadı') === -1;
            var rawTiles = 0;
            if (opened && mb.statusText !== 'Eli Bitirdi' && mb.statusText !== 'Ortağı Bitirdi') {
              rawTiles = Math.round((Number(mb.points) || 0) / (editingRound.multiplier || 1));
            }
            draft.memberInputs[mb.memberId] = {
              opened: opened,
              remainingTiles: rawTiles > 0 ? String(rawTiles) : '',
              exemptPartner: mb.statusText === 'Ortağı Bitirdi'
            };
          });
        });
      } else {
        game.participants.forEach(function (p) {
          var entry = editingRound.entries && editingRound.entries[p.id];
          if (!entry) return;
          var opened = entry.detailText.indexOf('Açmadı') === -1;
          var rawTiles = 0;
          if (opened && entry.detailText !== 'Eli Bitirdi') {
            rawTiles = Math.round((Number(entry.basePoints) || 0) / (editingRound.multiplier || 1));
          }
          draft.memberInputs[p.id] = {
            opened: opened,
            remainingTiles: rawTiles > 0 ? String(rawTiles) : ''
          };
        });
      }
    } else if (seats.length) {
      // Default to no winner pre-selected? Pre-selecting first player or requiring quick tap?
      // Pre-selecting seat 0 makes 1-hand confirmation super fast, or keep null so user explicitly taps winner!
      // Actually leaving winner null initially OR letting user tap any winner/Taş Bitti is super clear. Let's default to seats[0] only? No, null highlights clearly "Eli kim bitirdi?" so no accidental wrong winner!
    }

    function getPreviewOutcome() {
      var tempGame = Rules.clone(game);
      if (isEditing) {
        tempGame.currentRound = editingRound.roundNumber;
        tempGame.currentPenalties = Rules.clone(editingRound.penalties || []);
      }
      var cleanInputs = {};
      Object.keys(draft.memberInputs).forEach(function (k) {
        var item = draft.memberInputs[k];
        cleanInputs[k] = {
          opened: item.opened,
          remainingTiles: parseInt(item.remainingTiles, 10) || 0,
          exemptPartner: item.exemptPartner
        };
      });
      return Rules.computeRoundOutcome(tempGame, {
        winnerTargetId: draft.winnerTargetId,
        winnerMemberId: draft.winnerMemberId,
        finishFlags: draft.finishFlags,
        overrideMultiplier: draft.overrideMultiplier,
        memberInputs: cleanInputs
      });
    }

    function renderRoundModalContent() {
      var mult = draft.winnerTargetId
        ? Rules.computeMultiplier(game.rules, draft.finishFlags, draft.overrideMultiplier)
        : 1;
      var autoMult = draft.winnerTargetId
        ? Rules.computeMultiplier(game.rules, draft.finishFlags, null)
        : 1;

      var html = '';
      // Step 1: Winner
      html += '<div class="field-group">';
      html += '  <span class="field-label">1. Eli Kim Bitirdi?</span>';
      html += '  <div class="choice-grid" id="rwWinnerGrid">';
      seats.forEach(function (s) {
        var isSelected = game.mode === 'esli'
          ? (draft.winnerTargetId === s.targetId && draft.winnerMemberId === s.memberId)
          : (draft.winnerTargetId === s.targetId);
        html += '<button type="button" class="choice-pill' + (isSelected ? ' selected' : '') + '" data-win-target="' + escapeHtml(s.targetId) + '" data-win-member="' + escapeHtml(s.memberId || '') + '">';
        html += '  <span class="color-dot" style="background:' + s.color + '"></span>';
        html += '  <span>' + escapeHtml(s.name) + '</span>';
        html += '</button>';
      });
      var isNoWinner = draft.winnerTargetId === null;
      html += '    <button type="button" class="choice-pill' + (isNoWinner ? ' selected-gold' : '') + '" data-win-none="1">⏳ Taş Bitti (Biten Yok)</button>';
      html += '  </div>';
      html += '</div>';

      // Step 2: Finish style
      if (draft.winnerTargetId) {
        var isNormal = !draft.finishFlags.okey && !draft.finishFlags.elden && !draft.finishFlags.cift;
        html += '<div class="field-group">';
        html += '  <span class="field-label">2. Bitiş Şekli ' + (mult > 1 ? '— <strong>Çarpan: ' + mult + '×</strong>' : '') + '</span>';
        html += '  <div class="choice-grid" id="rwFinishFlags">';
        html += '    <button type="button" class="choice-pill' + (isNormal ? ' selected' : '') + '" data-flag="normal">Düz Bitiş</button>';
        html += '    <button type="button" class="choice-pill' + (draft.finishFlags.okey ? ' selected-gold' : '') + '" data-flag="okey">🃏 Okeyle</button>';
        html += '    <button type="button" class="choice-pill' + (draft.finishFlags.elden ? ' selected-gold' : '') + '" data-flag="elden">✋ Elden</button>';
        html += '    <button type="button" class="choice-pill' + (draft.finishFlags.cift ? ' selected-gold' : '') + '" data-flag="cift">👯 Çiftle</button>';
        if (autoMult > 2) {
          var isCapped = draft.overrideMultiplier === 2;
          html += '<button type="button" class="choice-pill' + (isCapped ? ' selected' : '') + '" id="capMultiplierBtn">' + (isCapped ? '2× Sınırlı (' + autoMult + '× yap)' : '2× olarak sınırla') + '</button>';
        }
        html += '  </div>';
        html += '</div>';
      }

      // Step 3: Player Inputs
      html += '<div class="field-group">';
      html += '  <span class="field-label">' + (draft.winnerTargetId ? '3. Diğer Oyuncuların Eldeki Durumu' : '2. Tüm Oyuncuların Eldeki Durumu') + (anyOpenedMarked ? ' <small style="color:var(--accent-text);font-weight:700;">• ✓ Açanlar işaretlendi</small>' : '') + '</span>';

      seats.forEach(function (s) {
        var isWinner = game.mode === 'esli'
          ? (draft.winnerTargetId === s.targetId && draft.winnerMemberId === s.memberId)
          : (draft.winnerTargetId === s.targetId);
        var isPartnerOfWinner = game.mode === 'esli' && draft.winnerTargetId === s.targetId && draft.winnerMemberId && draft.winnerMemberId !== s.memberId;
        var inp = draft.memberInputs[s.key];

        html += '<div class="round-player-row" data-seat-row="' + escapeHtml(s.key) + '">';
        html += '  <div class="round-player-top">';
        html += '    <span class="round-player-name"><span class="color-dot" style="display:inline-block;margin-right:6px;background:' + s.color + '"></span>' + escapeHtml(s.name) + (game.mode === 'esli' ? ' <small style="color:var(--text-muted);font-weight:600;">(' + escapeHtml(s.targetName) + ')</small>' : '') + '</span>';
        html += '    <span class="round-net-preview tabular" id="preview_seat_' + escapeHtml(s.key) + '"></span>';
        html += '  </div>';

        if (isWinner) {
          html += '<div style="font-size:13px;font-weight:700;color:var(--accent-text);">🏆 Bu eli bitirdi</div>';
        } else if (isPartnerOfWinner && inp.exemptPartner) {
          html += '<div class="round-controls">';
          html += '  <span style="font-size:13px;font-weight:700;color:var(--accent-text);">🤝 Ortağı bitirdiği için 0 puan</span>';
          html += '  <button type="button" class="btn btn-ghost btn-sm" data-toggle-exempt="' + escapeHtml(s.key) + '">Taş Say</button>';
          html += '</div>';
        } else {
          var unopenedBaseVal = Number.isFinite(Number(game.rules.unopenedPenalty)) ? Math.max(0, Number(game.rules.unopenedPenalty)) : 202;
          var unopenedPts = mult > 1 && game.rules.doubleUnopenedToo
            ? unopenedBaseVal * mult
            : unopenedBaseVal;

          html += '<div class="round-controls">';
          html += '  <div class="segmented">';
          html += '    <button type="button" class="seg-btn' + (inp.opened ? ' active' : '') + '" data-set-opened="' + escapeHtml(s.key) + '" data-val="1">Açtı</button>';
          html += '    <button type="button" class="seg-btn' + (!inp.opened ? ' active-danger' : '') + '" data-set-opened="' + escapeHtml(s.key) + '" data-val="0">Açmadı (+' + unopenedPts + ')</button>';
          html += '  </div>';

          if (inp.opened) {
            html += '  <div class="tile-input-wrap">';
            html += '    <input type="number" min="0" max="999" inputmode="numeric" class="input tabular" data-tile-input="' + escapeHtml(s.key) + '" placeholder="Kalan taş" value="' + escapeHtml(inp.remainingTiles) + '">';
            html += '    <button type="button" class="btn btn-secondary btn-sm" data-open-calc="' + escapeHtml(s.key) + '" title="Taşları tek tek topla">🧮 Topla</button>';
            html += '  </div>';
          }
          if (isPartnerOfWinner) {
            html += '  <button type="button" class="btn btn-ghost btn-sm" data-toggle-exempt="' + escapeHtml(s.key) + '">Ortağa 0</button>';
          }
          html += '</div>';

          if (draft.activeCalcKey === s.key && inp.opened) {
            html += '<div id="calcSlot_' + escapeHtml(s.key) + '"></div>';
          }
        }

        html += '</div>';
      });
      html += '</div>';

      // Summary bar
      html += '<div class="card-panel" style="margin-bottom:0;padding:11px 13px;" id="roundSummaryBox"></div>';

      var footer = '';
      if (isEditing) {
        footer += '<button type="button" class="btn btn-danger-soft" id="deleteRoundBtn" style="margin-right:auto;">🗑 Eli Sil</button>';
      }
      footer += '<button type="button" class="btn btn-ghost" id="rwCancelBtn">İptal</button>';
      footer += '<button type="button" class="btn btn-primary" id="rwSaveBtn">✅ ' + (isEditing ? 'Değişikliği Kaydet' : 'Eli Kaydet') + '</button>';

      var title = isEditing
        ? editingRound.roundNumber + '. Eli Düzenle'
        : game.currentRound + '. Eli Bitir';

      openModal(title, html, footer);
      bindRoundModalEvents();
      refreshRoundPreviews();

      if (draft.activeCalcKey) {
        var slot = document.getElementById('calcSlot_' + draft.activeCalcKey);
        var activeSeat = seats.find(function (x) { return x.key === draft.activeCalcKey; });
        if (slot) {
          Calculator.createTileCalculator({
            container: slot,
            playerName: activeSeat ? activeSeat.name : '',
            onApply: function (sum) {
              draft.memberInputs[draft.activeCalcKey].remainingTiles = String(sum);
              draft.activeCalcKey = null;
              renderRoundModalContent();
            },
            onCancel: function () {
              draft.activeCalcKey = null;
              renderRoundModalContent();
            }
          });
        }
      }
    }

    function refreshRoundPreviews() {
      var outcome = getPreviewOutcome();

      seats.forEach(function (s) {
        var el = document.getElementById('preview_seat_' + s.key);
        if (!el) return;
        var entry = outcome.entries[s.targetId];
        if (!entry) return;

        var ptsText = '';
        var isWin = false;
        if (game.mode === 'esli' && entry.memberBreakdown) {
          var mb = entry.memberBreakdown.find(function (m) { return m.memberId === s.memberId; });
          if (mb) {
            ptsText = formatSigned(mb.points) + ' puan';
            isWin = mb.points < 0;
          }
        } else {
          ptsText = formatSigned(entry.basePoints) + ' el';
          if (entry.penaltyPoints !== 0) {
            ptsText += ' ' + formatSigned(entry.penaltyPoints) + ' ceza = ' + formatSigned(entry.totalRoundPoints);
          }
          isWin = entry.basePoints < 0;
        }
        el.textContent = ptsText;
        el.className = 'round-net-preview tabular' + (isWin ? ' win' : '');
      });

      var summaryBox = document.getElementById('roundSummaryBox');
      if (summaryBox) {
        var rowsHtml = '<div class="section-label" style="margin-bottom:6px;"><span>El Sonu Özeti (Cezalar Dahil)</span><span>' + Rules.formatFinishLabel(outcome.finishType) + '</span></div>';
        rowsHtml += '<div class="history-standings">';
        game.participants.forEach(function (p) {
          var e = outcome.entries[p.id];
          var total = e ? e.totalRoundPoints : 0;
          rowsHtml += '<span class="standing-tag"><span class="color-dot" style="display:inline-block;margin-right:5px;background:' + p.color + '"></span>' + escapeHtml(p.name) + ': <strong>' + formatSigned(total) + '</strong></span>';
        });
        rowsHtml += '</div>';
        summaryBox.innerHTML = rowsHtml;
      }
    }

    function bindRoundModalEvents() {
      modalBodyEl.querySelectorAll('[data-win-target]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          draft.winnerTargetId = btn.getAttribute('data-win-target');
          draft.winnerMemberId = btn.getAttribute('data-win-member') || null;
          draft.activeCalcKey = null;
          if (game.mode === 'esli' && draft.winnerTargetId && draft.winnerMemberId) {
            seats.forEach(function (s) {
              if (s.targetId === draft.winnerTargetId && s.memberId !== draft.winnerMemberId && draft.memberInputs[s.key]) {
                draft.memberInputs[s.key].exemptPartner = game.rules.partnerExemptOnWin !== false;
              }
            });
          }
          renderRoundModalContent();
        });
      });

      var noWinBtn = modalBodyEl.querySelector('[data-win-none]');
      if (noWinBtn) {
        noWinBtn.addEventListener('click', function () {
          draft.winnerTargetId = null;
          draft.winnerMemberId = null;
          draft.finishFlags = { okey: false, elden: false, cift: false };
          draft.overrideMultiplier = null;
          draft.activeCalcKey = null;
          renderRoundModalContent();
        });
      }

      modalBodyEl.querySelectorAll('[data-flag]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var flag = btn.getAttribute('data-flag');
          if (flag === 'normal') {
            draft.finishFlags = { okey: false, elden: false, cift: false };
            draft.overrideMultiplier = null;
          } else {
            draft.finishFlags[flag] = !draft.finishFlags[flag];
            draft.overrideMultiplier = null;
          }
          renderRoundModalContent();
        });
      });

      var capBtn = document.getElementById('capMultiplierBtn');
      if (capBtn) {
        capBtn.addEventListener('click', function () {
          draft.overrideMultiplier = draft.overrideMultiplier === 2 ? null : 2;
          renderRoundModalContent();
        });
      }

      modalBodyEl.querySelectorAll('[data-set-opened]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = btn.getAttribute('data-set-opened');
          var opened = btn.getAttribute('data-val') === '1';
          draft.memberInputs[key].opened = opened;
          if (!opened && draft.activeCalcKey === key) draft.activeCalcKey = null;
          renderRoundModalContent();
        });
      });

      modalBodyEl.querySelectorAll('[data-toggle-exempt]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = btn.getAttribute('data-toggle-exempt');
          draft.memberInputs[key].exemptPartner = !draft.memberInputs[key].exemptPartner;
          renderRoundModalContent();
        });
      });

      modalBodyEl.querySelectorAll('[data-tile-input]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var key = inp.getAttribute('data-tile-input');
          draft.memberInputs[key].remainingTiles = inp.value;
          refreshRoundPreviews();
        });
      });

      modalBodyEl.querySelectorAll('[data-open-calc]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = btn.getAttribute('data-open-calc');
          draft.activeCalcKey = draft.activeCalcKey === key ? null : key;
          renderRoundModalContent();
        });
      });

      var cancelBtn = document.getElementById('rwCancelBtn');
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

      var saveBtn = document.getElementById('rwSaveBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          if (draft.winnerTargetId === undefined) {
            showToast('Lütfen eli bitiren oyuncuyu veya "Taş Bitti"yi seçin', false);
            var winGrid = document.getElementById('rwWinnerGrid');
            if (winGrid) winGrid.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
          var cleanInputs = {};
          Object.keys(draft.memberInputs).forEach(function (k) {
            var item = draft.memberInputs[k];
            cleanInputs[k] = {
              opened: item.opened,
              remainingTiles: parseInt(item.remainingTiles, 10) || 0,
              exemptPartner: item.exemptPartner
            };
          });

          var payload = {
            winnerTargetId: draft.winnerTargetId,
            winnerMemberId: draft.winnerMemberId,
            finishFlags: draft.finishFlags,
            overrideMultiplier: draft.overrideMultiplier,
            memberInputs: cleanInputs
          };

          if (isEditing) {
            Rules.updatePastRound(state.game, editRoundIndex, payload);
            if (state.game.status === 'finished') {
              Storage.saveMatchToHistory(state.game);
            }
            persistGame();
            closeModal();
            playTone('round');
            renderAll();
            showToast(editingRound.roundNumber + '. el güncellendi', true);
          } else {
            var wasActive = state.game.status === 'active';
            Rules.commitRoundToGame(state.game, payload);
            persistGame();
            closeModal();
            if (wasActive && state.game.status === 'finished') {
              Storage.saveMatchToHistory(state.game);
              playTone('win');
              renderAll();
              openMatchFinishedModal();
            } else {
              playTone('round');
              renderAll();
              showToast((state.game.currentRound - 1) + '. el kaydedildi', true);
            }
          }
        });
      }

      var deleteBtn = document.getElementById('deleteRoundBtn');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', function () {
          var wasFinished = state.game.status === 'finished';
          Rules.deletePastRound(state.game, editRoundIndex);
          if (wasFinished && state.game.status !== 'finished') {
            Storage.deleteMatchFromHistory(state.game.id);
          } else if (state.game.status === 'finished') {
            Storage.saveMatchToHistory(state.game);
          }
          persistGame();
          closeModal();
          renderAll();
          showToast('El silindi', true);
        });
      }
    }

    renderRoundModalContent();
  }

  // ---------- Match Finished Podium Modal ----------
  function openMatchFinishedModal() {
    var game = state.game;
    if (!game) return;
    var report = Share.extractMatchReport(game);
    var standings = report.standings;
    var medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    var winnersHeading = report.winners.length > 1
      ? 'Ortak Şampiyonlar: ' + report.winners.map(function (w) { return w.name; }).join(' & ') + '!'
      : 'Tebrikler ' + (report.winners[0] ? report.winners[0].name : '') + '!';

    var html = '<div style="text-align:center;margin-bottom:10px;">';
    html += '  <div style="font-size:36px;">🏆</div>';
    html += '  <h3 style="margin:4px 0;">' + escapeHtml(winnersHeading) + '</h3>';
    html += '  <p style="margin:0;color:var(--text-muted);font-size:13px;">' + game.rounds.length + ' el sonunda en düşük puanla şampiyon!</p>';
    html += '</div>';

    html += '<div class="podium-list">';
    standings.forEach(function (item) {
      html += '<div class="podium-item' + (item.rank === 1 ? ' first' : '') + '">';
      html += '  <span style="font-weight:800;">' + (medals[item.rank] || item.rank + '.') + ' ' + escapeHtml(item.name) + '</span>';
      html += '  <span class="tabular" style="font-weight:900;font-size:17px;">' + item.total + ' puan</span>';
      html += '</div>';
    });
    html += '</div>';

    html += '<div class="awards-grid">';
    if (report.cleanest) {
      html += '<div class="award-box"><strong>✨ En Temiz El</strong><br>' + escapeHtml(report.cleanest.name) + ' (' + report.cleanest.penaltyCount + ' ceza)</div>';
    }
    if (report.mostPenalties) {
      html += '<div class="award-box"><strong>⚡ Ceza Kralı</strong><br>' + escapeHtml(report.mostPenalties.name) + ' (' + report.mostPenalties.penaltyCount + ' ceza)</div>';
    }
    html += '</div>';

    html += '<div style="margin-top:12px;">';
    html += '  <button type="button" class="btn btn-secondary" id="podiumShareBtn" style="width:100%;">💬 WhatsApp / Sonuç Kartı Paylaş</button>';
    html += '</div>';

    var footer = '';
    footer += '<button type="button" class="btn btn-ghost" id="podiumCloseBtn">Yazboza Bak</button>';
    footer += '<button type="button" class="btn btn-secondary" id="podiumExtendBtn">➕ 1 El Uzat</button>';
    footer += '<button type="button" class="btn btn-primary" id="podiumRematchBtn">🔁 Aynı Kadroyla Yeni</button>';

    openModal('Oyun Bitti!', html, footer);

    document.getElementById('podiumShareBtn').addEventListener('click', function () {
      openShareModal(state.game);
    });
    document.getElementById('podiumCloseBtn').addEventListener('click', closeModal);
    document.getElementById('podiumExtendBtn').addEventListener('click', function () {
      state.game.rules.totalRounds = state.game.rounds.length + 1;
      state.game.status = 'active';
      Storage.deleteMatchFromHistory(state.game.id);
      persistGame();
      closeModal();
      renderAll();
      showToast('Oyun 1 el uzatıldı', false);
    });
    document.getElementById('podiumRematchBtn').addEventListener('click', function () {
      var rematch = Rules.createNewGame({
        mode: state.game.mode,
        presetId: state.game.rules.presetId,
        rules: Rules.clone(state.game.rules),
        participants: Rules.clone(state.game.participants)
      });
      state.game = rematch;
      persistGame();
      closeModal();
      renderAll();
      showToast('Aynı kadroyla yeni oyun başladı!', false);
    });
  }

  // ---------- WhatsApp / PNG Share Modal ----------
  function openShareModal(gameOrSnapshot) {
    if (!gameOrSnapshot || !Share) return;
    var summaryText = Share.buildMatchSummaryText(gameOrSnapshot);
    var card = Share.renderResultCardDataUrl(gameOrSnapshot);

    var html = '';
    html += '<div class="share-preview-wrap">';
    html += '  <img src="' + card.dataUrl + '" alt="Okey 101 Erenler Sonuç Kartı" class="share-preview-img">';
    html += '</div>';
    html += '<div class="share-actions-grid">';
    html += '  <button type="button" class="btn btn-primary btn-full" id="shareNativeBtn">📤 WhatsApp / Uygulamada Paylaş</button>';
    html += '  <button type="button" class="btn btn-secondary" id="shareDownloadBtn">⬇️ Kartı İndir (PNG)</button>';
    html += '  <button type="button" class="btn btn-secondary" id="shareCopyBtn">📋 Metni Kopyala</button>';
    html += '</div>';

    openModal(
      'Sonuç Kartını Paylaş',
      html,
      '<button type="button" class="btn btn-ghost" id="shareCloseBtn">Kapat</button>'
    );

    document.getElementById('shareNativeBtn').addEventListener('click', function () {
      Share.shareImageNative(card.dataUrl, summaryText).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        Share.downloadDataUrl(card.dataUrl, 'okey-101-erenler-sonuc.png');
        Share.copyText(summaryText).then(function () {
          showToast('Kart indirildi ve özet metin panoya kopyalandı!', false);
        }).catch(function () {
          showToast('Sonuç kartı PNG olarak indirildi', false);
        });
      });
    });

    document.getElementById('shareDownloadBtn').addEventListener('click', function () {
      Share.downloadDataUrl(card.dataUrl, 'okey-101-erenler-sonuc.png');
      showToast('Sonuç kartı PNG olarak indirildi', false);
    });

    document.getElementById('shareCopyBtn').addEventListener('click', function () {
      Share.copyText(summaryText).then(function () {
        showToast('WhatsApp metni panoya kopyalandı!', false);
      }).catch(function () {
        showToast('Kopyalama yapılamadı', false);
      });
    });

    document.getElementById('shareCloseBtn').addEventListener('click', closeModal);
  }

  // ---------- New Game Setup Modal ----------
  function openNewGameModal() {
    var current = state.game;
    var initialCustomRules = state.prefs.customRules
      ? Rules.clone(state.prefs.customRules)
      : (current && current.rules ? Rules.clone(current.rules) : Rules.clone(Rules.RULE_PRESETS.classic.rules));
    initialCustomRules.presetId = 'custom';

    var setup = {
      mode: current ? current.mode : (state.prefs.lastMode || 'tekli'),
      presetId: current ? current.rules.presetId : (state.prefs.lastPresetId || 'classic'),
      totalRounds: current ? current.rules.totalRounds : 7,
      customRules: initialCustomRules,
      playerCount: current && current.mode === 'tekli' ? current.participants.length : 4,
      tekliNames: ['Anne', 'Baba', 'Oyuncu 3', 'Oyuncu 4'],
      esliTeams: Rules.createDefaultParticipants('esli'),
      focusTekliIdx: 0,
      focusEsliIdx: 0
    };

    if (current && current.mode === 'tekli') {
      current.participants.forEach(function (p, i) { setup.tekliNames[i] = p.name; });
    } else if (state.prefs.savedPlayers) {
      state.prefs.savedPlayers.forEach(function (name, i) { setup.tekliNames[i] = name; });
    }

    if (current && current.mode === 'esli') {
      setup.esliTeams = Rules.clone(current.participants);
    } else if (state.prefs.savedTeams) {
      setup.esliTeams = Rules.clone(state.prefs.savedTeams);
    }

    function renderSetupBody() {
      var html = '';

      // Mode
      html += '<div class="field-group">';
      html += '  <span class="field-label">Oyun Modu</span>';
      html += '  <div class="choice-grid">';
      html += '    <button type="button" class="choice-pill' + (setup.mode === 'tekli' ? ' selected' : '') + '" data-setup-mode="tekli">👤 Tekli (Bireysel)</button>';
      html += '    <button type="button" class="choice-pill' + (setup.mode === 'esli' ? ' selected' : '') + '" data-setup-mode="esli">👥 Eşli (2v2 Takım)</button>';
      html += '  </div>';
      html += '</div>';

      if (setup.mode === 'tekli') {
        html += '<div class="field-group">';
        html += '  <span class="field-label">Oyuncu Sayısı</span>';
        html += '  <div class="choice-grid">';
        [2, 3, 4].forEach(function (cnt) {
          html += '<button type="button" class="choice-pill' + (setup.playerCount === cnt ? ' selected' : '') + '" data-setup-count="' + cnt + '">' + cnt + ' Kişi</button>';
        });
        html += '  </div>';
        html += '</div>';

        html += '<div class="field-group">';
        html += '  <span class="field-label">Oyuncu İsimleri</span>';
        html += '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">';
        var activeTekliTarget = setup.focusTekliIdx % setup.playerCount;
        for (var i = 0; i < setup.playerCount; i++) {
          var tVal = setup.tekliNames[i] !== undefined ? setup.tekliNames[i] : ('Oyuncu ' + (i + 1));
          html += '<input type="text" class="input' + (i === activeTekliTarget ? ' is-target-slot' : '') + '" maxlength="20" data-tekli-name="' + i + '" value="' + escapeHtml(tVal) + '" placeholder="Oyuncu ' + (i + 1) + '">';
        }
        html += '  </div>';
        html += '</div>';
      } else {
        html += '<div class="field-group">';
        html += '  <span class="field-label">Takımlar ve Eşler</span>';
        var activeEsliTarget = setup.focusEsliIdx % 4;
        setup.esliTeams.forEach(function (team, ti) {
          html += '<div class="round-player-row" style="margin-bottom:8px;">';
          html += '  <input type="text" class="input" maxlength="22" data-team-name="' + ti + '" value="' + escapeHtml(team.name) + '" placeholder="Takım Adı" style="margin-bottom:8px;">';
          html += '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">';
          team.members.forEach(function (m, mi) {
            var slotNum = (ti * 2) + mi;
            html += '<input type="text" class="input' + (slotNum === activeEsliTarget ? ' is-target-slot' : '') + '" maxlength="18" data-member-name="' + ti + '_' + mi + '" value="' + escapeHtml(m.name) + '" placeholder="Oyuncu">';
          });
          html += '  </div>';
          html += '</div>';
        });
        html += '</div>';
      }

      // Saved Family Roster Quick Picker
      var roster = Array.isArray(state.prefs.familyRoster) ? state.prefs.familyRoster : [];
      var activeNamesMap = {};
      if (setup.mode === 'tekli') {
        for (var k = 0; k < setup.playerCount; k++) {
          if (setup.tekliNames[k]) activeNamesMap[setup.tekliNames[k].trim().toLowerCase()] = true;
        }
      } else {
        setup.esliTeams.forEach(function (t) {
          t.members.forEach(function (m) {
            if (m.name) activeNamesMap[m.name.trim().toLowerCase()] = true;
          });
        });
      }

      html += '<div class="field-group">';
      html += '  <span class="field-label">👨‍👩‍👧‍👦 Kayıtlı Aile Kadrosu (Dokunarak Sırayla Doldur)</span>';
      html += '  <div class="roster-box">';
      if (roster.length) {
        html += '    <div class="roster-chips">';
        roster.forEach(function (rName) {
          var used = Boolean(activeNamesMap[rName.toLowerCase()]);
          html += '<span class="roster-chip' + (used ? ' is-used' : '') + '">';
          html += '  <button type="button" class="roster-pick-btn" data-roster-pick="' + escapeHtml(rName) + '">' + escapeHtml(rName) + '</button>';
          html += '  <button type="button" class="roster-del-btn" data-roster-del="' + escapeHtml(rName) + '" aria-label="Sil">×</button>';
          html += '</span>';
        });
        html += '    </div>';
      }
      html += '    <div class="custom-pts-row">';
      html += '      <input type="text" id="setupRosterAddInput" class="input" maxlength="20" placeholder="Kadroya yeni isim ekle...">';
      html += '      <button type="button" id="setupRosterAddBtn" class="btn btn-secondary btn-sm">Ekle</button>';
      html += '    </div>';
      html += '  </div>';
      html += '</div>';

      // Preset
      html += '<div class="field-group">';
      html += '  <span class="field-label">Kural Şablonu</span>';
      html += '  <div class="choice-grid">';
      Object.keys(Rules.RULE_PRESETS).forEach(function (key) {
        var preset = Rules.RULE_PRESETS[key];
        html += '<button type="button" class="choice-pill' + (setup.presetId === key ? ' selected' : '') + '" data-setup-preset="' + key + '">' + escapeHtml(preset.name) + '</button>';
      });
      html += '    <button type="button" class="choice-pill' + (setup.presetId === 'custom' ? ' selected' : '') + '" data-setup-preset="custom">⚙️ Özel Kurallar</button>';
      html += '  </div>';
      if (setup.presetId === 'custom') {
        var cr = setup.customRules;
        var multChecked = Number(cr.okeyMultiplier) > 1 || Number(cr.eldenMultiplier) > 1 || Number(cr.ciftMultiplier) > 1;
        html += '  <div class="roster-box" style="margin-top:8px;">';
        html += '    <div class="custom-mini-grid">';
        html += '      <div class="custom-mini-item"><label for="setupCrPenalty">Ceza (+)</label><input type="number" id="setupCrPenalty" class="input tabular" min="0" value="' + Number(cr.penaltyAmount) + '"></div>';
        html += '      <div class="custom-mini-item"><label for="setupCrUnopened">Açmama (+)</label><input type="number" id="setupCrUnopened" class="input tabular" min="0" value="' + Number(cr.unopenedPenalty) + '"></div>';
        html += '      <div class="custom-mini-item"><label for="setupCrFinish">Düz Bitme</label><input type="number" id="setupCrFinish" class="input tabular" value="' + Number(cr.finishBonus) + '"></div>';
        html += '      <div class="custom-mini-item"><label for="setupCrSpecial">2× Bitme</label><input type="number" id="setupCrSpecial" class="input tabular" value="' + Number(cr.specialFinishBonus) + '"></div>';
        html += '    </div>';
        html += '    <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;cursor:pointer;">';
        html += '      <input type="checkbox" id="setupCrMult"' + (multChecked ? ' checked' : '') + '> Özel bitişlerde (Okey/Elden/Çift) 2× çarpan uygula';
        html += '    </label>';
        html += '  </div>';
      }
      html += '</div>';

      // Rounds
      html += '<div class="field-group" style="margin-bottom:0;">';
      html += '  <span class="field-label">El Sayısı</span>';
      html += '  <div class="choice-grid">';
      [
        { val: 5, label: '5 El' },
        { val: 7, label: '7 El' },
        { val: 9, label: '9 El' },
        { val: 11, label: '11 El' },
        { val: 0, label: 'Sınırsız' }
      ].forEach(function (opt) {
        html += '<button type="button" class="choice-pill' + (setup.totalRounds === opt.val ? ' selected' : '') + '" data-setup-rounds="' + opt.val + '">' + opt.label + '</button>';
      });
      html += '  </div>';
      html += '</div>';

      openModal(
        'Yeni Oyun Başlat',
        html,
        '<button type="button" class="btn btn-ghost" id="setupCancelBtn">İptal</button>' +
        '<button type="button" class="btn btn-primary" id="setupStartBtn">🎲 Oyunu Başlat</button>'
      );

      modalBodyEl.querySelectorAll('[data-tekli-name]').forEach(function (inp) {
        inp.addEventListener('focus', function () {
          setup.focusTekliIdx = Number(inp.getAttribute('data-tekli-name')) || 0;
          modalBodyEl.querySelectorAll('[data-tekli-name]').forEach(function (el) { el.classList.remove('is-target-slot'); });
          inp.classList.add('is-target-slot');
        });
      });

      modalBodyEl.querySelectorAll('[data-member-name]').forEach(function (inp) {
        inp.addEventListener('focus', function () {
          var parts = inp.getAttribute('data-member-name').split('_');
          setup.focusEsliIdx = (Number(parts[0]) * 2) + Number(parts[1]);
          modalBodyEl.querySelectorAll('[data-member-name]').forEach(function (el) { el.classList.remove('is-target-slot'); });
          inp.classList.add('is-target-slot');
        });
      });

      modalBodyEl.querySelectorAll('[data-roster-pick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          var chosen = btn.getAttribute('data-roster-pick');
          if (setup.mode === 'tekli') {
            var idx = setup.focusTekliIdx % setup.playerCount;
            setup.tekliNames[idx] = chosen;
            setup.focusTekliIdx = (idx + 1) % setup.playerCount;
          } else {
            var slot = setup.focusEsliIdx % 4;
            var ti = Math.floor(slot / 2);
            var mi = slot % 2;
            if (setup.esliTeams[ti] && setup.esliTeams[ti].members[mi]) {
              setup.esliTeams[ti].members[mi].name = chosen;
            }
            setup.focusEsliIdx = (slot + 1) % 4;
          }
          renderSetupBody();
        });
      });

      modalBodyEl.querySelectorAll('[data-roster-del]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          Storage.removeNameFromRoster(state.prefs, btn.getAttribute('data-roster-del'));
          renderSetupBody();
        });
      });

      var rosterAddBtn = document.getElementById('setupRosterAddBtn');
      var rosterAddInp = document.getElementById('setupRosterAddInput');
      if (rosterAddBtn && rosterAddInp) {
        var addSetupRosterName = function () {
          saveCurrentInputs();
          var nm = (rosterAddInp.value || '').trim();
          if (!nm) return;
          Storage.addNamesToRoster(state.prefs, [nm]);
          renderSetupBody();
        };
        rosterAddBtn.addEventListener('click', addSetupRosterName);
        rosterAddInp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            addSetupRosterName();
          }
        });
      }

      modalBodyEl.querySelectorAll('[data-setup-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          setup.mode = btn.getAttribute('data-setup-mode');
          renderSetupBody();
        });
      });

      modalBodyEl.querySelectorAll('[data-setup-count]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          setup.playerCount = Number(btn.getAttribute('data-setup-count'));
          renderSetupBody();
        });
      });

      modalBodyEl.querySelectorAll('[data-setup-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          setup.presetId = btn.getAttribute('data-setup-preset');
          if (setup.presetId === 'custom') {
            setup.totalRounds = setup.customRules.totalRounds;
          } else if (Rules.RULE_PRESETS[setup.presetId]) {
            setup.totalRounds = Rules.RULE_PRESETS[setup.presetId].rules.totalRounds;
          }
          renderSetupBody();
        });
      });

      modalBodyEl.querySelectorAll('[data-setup-rounds]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          saveCurrentInputs();
          setup.totalRounds = Number(btn.getAttribute('data-setup-rounds'));
          renderSetupBody();
        });
      });

      document.getElementById('setupCancelBtn').addEventListener('click', closeModal);
      document.getElementById('setupStartBtn').addEventListener('click', function () {
        saveCurrentInputs();

        var rules;
        if (setup.presetId === 'custom') {
          rules = Rules.clone(setup.customRules);
          rules.presetId = 'custom';
          rules.totalRounds = setup.totalRounds;
          state.prefs.customRules = Rules.clone(rules);
        } else {
          var basePreset = Rules.RULE_PRESETS[setup.presetId] || Rules.RULE_PRESETS.classic;
          rules = Rules.clone(basePreset.rules);
          rules.totalRounds = setup.totalRounds;
        }

        var participants;
        var namesToRemember = [];
        if (setup.mode === 'tekli') {
          participants = [];
          for (var i = 0; i < setup.playerCount; i++) {
            var nm = (setup.tekliNames[i] || '').trim() || ('Oyuncu ' + (i + 1));
            participants.push({
              id: 'p_' + (i + 1),
              name: nm,
              color: Rules.PLAYER_COLORS[i % Rules.PLAYER_COLORS.length]
            });
            namesToRemember.push(nm);
          }
          state.prefs.savedPlayers = setup.tekliNames.slice();
        } else {
          participants = Rules.clone(setup.esliTeams);
          setup.esliTeams.forEach(function (t) {
            t.members.forEach(function (m) { namesToRemember.push(m.name); });
          });
          state.prefs.savedTeams = Rules.clone(setup.esliTeams);
        }

        Storage.addNamesToRoster(state.prefs, namesToRemember);
        state.prefs.lastMode = setup.mode;
        state.prefs.lastPresetId = setup.presetId;
        Storage.savePrefs(state.prefs);

        // Save previous finished or active game with rounds to history before overwriting
        if (state.game && state.game.rounds && state.game.rounds.length > 0) {
          Storage.saveMatchToHistory(state.game);
        }

        state.game = Rules.createNewGame({
          mode: setup.mode,
          presetId: setup.presetId,
          rules: rules,
          participants: participants
        });
        persistGame();
        closeModal();
        switchTab('masa');
        playTone('round');
        renderAll();
        showToast('Yeni oyun masası kuruldu!', false);
      });
    }

    function saveCurrentInputs() {
      modalBodyEl.querySelectorAll('[data-tekli-name]').forEach(function (inp) {
        var idx = Number(inp.getAttribute('data-tekli-name'));
        setup.tekliNames[idx] = inp.value;
      });
      modalBodyEl.querySelectorAll('[data-team-name]').forEach(function (inp) {
        var ti = Number(inp.getAttribute('data-team-name'));
        if (setup.esliTeams[ti]) setup.esliTeams[ti].name = inp.value.trim() || ('Takım ' + (ti + 1));
      });
      modalBodyEl.querySelectorAll('[data-member-name]').forEach(function (inp) {
        var parts = inp.getAttribute('data-member-name').split('_');
        var ti = Number(parts[0]);
        var mi = Number(parts[1]);
        if (setup.esliTeams[ti] && setup.esliTeams[ti].members[mi]) {
          setup.esliTeams[ti].members[mi].name = inp.value.trim() || ('Oyuncu');
        }
      });
      var crPen = document.getElementById('setupCrPenalty');
      if (crPen) {
        var pVal = parseInt(crPen.value, 10);
        if (Number.isFinite(pVal)) setup.customRules.penaltyAmount = Math.max(0, pVal);
      }
      var crUnop = document.getElementById('setupCrUnopened');
      if (crUnop) {
        var uVal = parseInt(crUnop.value, 10);
        if (Number.isFinite(uVal)) setup.customRules.unopenedPenalty = Math.max(0, uVal);
      }
      var crFin = document.getElementById('setupCrFinish');
      if (crFin) {
        var fVal = parseInt(crFin.value, 10);
        if (Number.isFinite(fVal)) setup.customRules.finishBonus = fVal;
      }
      var crSpec = document.getElementById('setupCrSpecial');
      if (crSpec) {
        var sVal = parseInt(crSpec.value, 10);
        if (Number.isFinite(sVal)) setup.customRules.specialFinishBonus = sVal;
      }
      var crMult = document.getElementById('setupCrMult');
      if (crMult) {
        var mVal = crMult.checked ? 2 : 1;
        setup.customRules.okeyMultiplier = mVal;
        setup.customRules.eldenMultiplier = mVal;
        setup.customRules.ciftMultiplier = mVal;
        setup.customRules.doubleUnopenedToo = crMult.checked;
      }
    }

    renderSetupBody();
  }

  // ---------- View Renderers ----------
  function renderMasaTab() {
    var container = document.getElementById('view-masa');
    var game = state.game;
    if (!container || !game) return;

    var stats = Rules.getTotals(game);
    var leaderInfo = Rules.getLeaderAndTrailer(game);
    var totalRounds = Number(game.rules.totalRounds) || 0;
    var dealerName = Rules.getDealerLabel(game);

    var html = '';

    // Round Banner
    html += '<div class="round-banner">';
    html += '  <div class="round-banner-top">';
    html += '    <div class="round-badge">';
    if (game.status === 'finished') {
      html += '      <span class="round-number">Oyun Tamamlandı</span>';
      html += '      <span class="round-total">(' + game.rounds.length + ' El)</span>';
    } else {
      html += '      <span class="round-number">' + game.currentRound + '. El</span>';
      html += '      <span class="round-total">' + (totalRounds > 0 ? '/ ' + totalRounds + ' El' : '(Serbest)') + '</span>';
    }
    html += '    </div>';
    if (game.rules.trackDealer && dealerName && game.status === 'active') {
      html += '    <button type="button" class="dealer-pill" id="rotateDealerBtn" title="Dağıtıcıyı sıradakine geçir">🎲 Dağıtıcı: ' + escapeHtml(dealerName) + '</button>';
    }
    html += '  </div>';
    if (totalRounds > 0) {
      var doneCount = Math.min(totalRounds, game.rounds.length);
      var pct = Math.round((doneCount / totalRounds) * 100);
      html += '  <div class="round-progress-track"><div class="round-progress-fill" style="width:' + pct + '%"></div></div>';
    }
    html += '</div>';

    // Finished Callout
    if (game.status === 'finished') {
      var winners = game.participants.filter(function (p) { return leaderInfo.leaders.indexOf(p.id) !== -1; });
      var winnerNames = winners.map(function (w) { return w.name; }).join(' & ') || '-';
      html += '<div class="finished-banner">';
      html += '  <div>';
      html += '    <h3>🏆 ' + (winners.length > 1 ? 'Ortak Kazananlar: ' : 'Kazanan: ') + escapeHtml(winnerNames) + '</h3>';
      html += '    <p>' + game.rounds.length + ' el tamamlandı. Dilerseniz 1 el daha uzatabilir veya yeni oyun kurabilirsiniz.</p>';
      html += '  </div>';
      html += '  <button type="button" class="btn btn-primary btn-sm" id="openPodiumBtn">Sıralamayı Gör</button>';
      html += '</div>';
    }

    // Player / Team Cards
    html += '<div class="players-grid' + (game.mode === 'esli' ? ' mode-esli' : '') + '">';
    game.participants.forEach(function (p) {
      var total = stats.totals[p.id] || 0;
      var currPen = stats.currentPenaltiesByTarget[p.id] || 0;
      var penCount = stats.penaltyCountByTarget[p.id] || 0;
      var isLeader = leaderInfo.leaders.indexOf(p.id) !== -1;
      var isTrailer = leaderInfo.trailers.indexOf(p.id) !== -1;

      html += '<article class="player-card' + (isLeader ? ' is-leader' : '') + (isTrailer ? ' is-trailer' : '') + '">';
      html += '  <div class="player-card-head">';
      html += '    <div style="min-width:0;cursor:pointer;" data-rename-id="' + escapeHtml(p.id) + '" title="İsmi düzenlemek için dokunun">';
      html += '      <div class="player-identity">';
      html += '        <span class="color-dot" style="background:' + p.color + '"></span>';
      html += '        <span class="player-name">' + escapeHtml(p.name) + '</span>';
      html += '      </div>';
      if (game.mode === 'esli' && p.members && game.status !== 'active') {
        html += '      <div class="team-members-sub">' + p.members.map(function (m) { return escapeHtml(m.name); }).join(' • ') + '</div>';
      }
      html += '    </div>';
      html += '    <div class="status-pills">';
      if (isLeader) html += '<span class="pill pill-leader">👑 Lider</span>';
      if (currPen > 0) html += '<span class="pill pill-penalty">' + formatSigned(currPen) + ' ⚡</span>';
      if (currPen < 0) html += '<span class="pill pill-leader">' + formatSigned(currPen) + ' ✨</span>';
      html += '    </div>';
      html += '  </div>';

      if (game.mode === 'esli' && p.members && game.status === 'active') {
        html += '  <div class="partner-opened-row">';
        p.members.forEach(function (m) {
          var mOpened = Rules.isSeatOpened(game, m.id);
          html += '<button type="button" class="opened-toggle-btn' + (mOpened ? ' is-opened' : '') + '" data-toggle-opened="' + escapeHtml(m.id) + '">' + (mOpened ? '🔓 ' : '🔒 ') + escapeHtml(m.name) + (mOpened ? ' Açtı' : '') + '</button>';
        });
        html += '  </div>';
      }

      html += '  <div class="player-score-row">';
      html += '    <span class="score-big tabular' + (total < 0 ? ' negative' : '') + '">' + total + '</span>';
      html += '    <span class="score-meta">' + (penCount > 0 ? penCount + ' ceza' : 'Temiz') + '</span>';
      html += '  </div>';

      if (game.mode === 'tekli' && game.status === 'active') {
        var pOpened = Rules.isSeatOpened(game, p.id);
        html += '  <div class="card-opened-row">';
        html += '    <button type="button" class="opened-toggle-btn' + (pOpened ? ' is-opened' : '') + '" data-toggle-opened="' + escapeHtml(p.id) + '">' + (pOpened ? '🔓 Açtı' : '🔒 Açmadı') + '</button>';
        html += '  </div>';
      }

      if (game.status === 'active') {
        html += '  <div class="card-actions">';
        html += '    <button type="button" class="btn btn-danger-soft" data-fast-penalty="' + escapeHtml(p.id) + '">⚡ +' + game.rules.penaltyAmount + '</button>';
        html += '    <button type="button" class="btn btn-secondary" data-open-penalty="' + escapeHtml(p.id) + '">🎯 Ceza Seç</button>';
        html += '  </div>';
      }
      html += '</article>';
    });
    html += '</div>';

    // Current Round Live Penalties
    if (game.currentPenalties.length > 0) {
      html += '<div class="live-penalties-box">';
      html += '  <div class="section-label"><span>' + game.currentRound + '. El Anlık Cezalar</span><span>Kaldırmak için × dokun</span></div>';
      html += '  <div class="penalty-chips">';
      game.currentPenalties.forEach(function (pen) {
        var target = game.participants.find(function (p) { return p.id === pen.targetId; });
        var who = target ? target.name : '';
        if (pen.memberId && target && target.members) {
          var m = target.members.find(function (x) { return x.id === pen.memberId; });
          if (m) who = m.name;
        }
        html += '<span class="penalty-chip' + (pen.points < 0 ? ' is-credit' : '') + '">';
        html += '  <span>' + escapeHtml(who) + ': ' + escapeHtml(pen.label) + ' ' + formatSigned(pen.points) + '</span>';
        html += '  <button type="button" class="chip-remove" data-remove-pen="' + escapeHtml(pen.id) + '" aria-label="Cezayı kaldır">×</button>';
        html += '</span>';
      });
      html += '  </div>';
      html += '</div>';
    }

    // Yazboz Score Sheet Table
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Yazboz Tablosu</span>';
    if (game.rounds.length) {
      html += '    <button type="button" class="btn btn-ghost btn-sm" id="shareActiveGameBtn" style="padding:3px 9px;font-size:11.5px;">💬 Paylaş</button>';
    } else {
      html += '    <span>Henüz el bitmedi</span>';
    }
    html += '  </div>';
    if (!game.rounds.length && !game.currentPenalties.length) {
      html += '  <div class="empty-state">İlk el tamamlandığında skorlar burada kağıt-kalem düzeninde listelenecek.</div>';
    } else {
      html += '  <div class="yazboz-scroll">';
      html += '    <table class="yazboz-table">';
      html += '      <thead><tr><th>El</th>';
      game.participants.forEach(function (p) {
        html += '<th>' + escapeHtml(p.name) + '</th>';
      });
      html += '      </tr></thead>';
      html += '      <tbody>';
      game.rounds.forEach(function (r, idx) {
        html += '<tr class="yazboz-row-btn" data-edit-round="' + idx + '" title="Eli düzenlemek için dokunun">';
        html += '  <td><strong>' + r.roundNumber + '. El</strong><span class="cell-sub">' + escapeHtml(Rules.formatFinishLabel(r.finishType)) + '</span></td>';
        game.participants.forEach(function (p) {
          var entry = r.entries && r.entries[p.id];
          var pts = entry ? entry.totalRoundPoints : 0;
          var isWin = r.winnerTargetId === p.id;
          var hasPen = entry && entry.penaltyPoints !== 0;
          html += '<td>';
          html += '  <span class="cell-main' + (isWin ? ' cell-win' : '') + '">' + (isWin ? '🏆 ' : '') + formatSigned(pts) + '</span>';
          if (hasPen) {
            html += '  <span class="cell-sub">ceza: ' + formatSigned(entry.penaltyPoints) + '</span>';
          }
          html += '</td>';
        });
        html += '</tr>';
      });
      if (game.currentPenalties.length > 0 && game.status === 'active') {
        html += '<tr style="opacity:0.85;font-style:italic;">';
        html += '  <td><strong>' + game.currentRound + '. El</strong><span class="cell-sub">Devam ediyor</span></td>';
        game.participants.forEach(function (p) {
          var cp = stats.currentPenaltiesByTarget[p.id] || 0;
          html += '<td>' + (cp !== 0 ? formatSigned(cp) : '0') + '</td>';
        });
        html += '</tr>';
      }
      html += '      </tbody>';
      html += '      <tfoot><tr><td>TOPLAM</td>';
      game.participants.forEach(function (p) {
        html += '<td>' + (stats.totals[p.id] || 0) + '</td>';
      });
      html += '      </tr></tfoot>';
      html += '    </table>';
      html += '  </div>';
    }
    html += '</div>';

    container.innerHTML = html;

    // Bind events
    var dealerBtn = document.getElementById('rotateDealerBtn');
    if (dealerBtn) dealerBtn.addEventListener('click', rotateDealer);

    var podiumBtn = document.getElementById('openPodiumBtn');
    if (podiumBtn) podiumBtn.addEventListener('click', openMatchFinishedModal);

    var shareActiveBtn = document.getElementById('shareActiveGameBtn');
    if (shareActiveBtn) {
      shareActiveBtn.addEventListener('click', function () {
        openShareModal(state.game);
      });
    }

    container.querySelectorAll('[data-rename-id]').forEach(function (el) {
      el.addEventListener('click', function () {
        openRenameModal(el.getAttribute('data-rename-id'));
      });
    });

    container.querySelectorAll('[data-toggle-opened]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-toggle-opened');
        var nowOpened = Rules.toggleSeatOpened(state.game, key);
        persistGame();
        playTone('click');
        renderMasaTab();
        if (nowOpened) showToast('El içi açan olarak işaretlendi', false);
      });
    });

    container.querySelectorAll('[data-fast-penalty]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-fast-penalty');
        applyQuickPenalty(targetId, null, 'islek', 'Hızlı Ceza', Number(game.rules.penaltyAmount) || 101);
      });
    });

    container.querySelectorAll('[data-open-penalty]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openPenaltyModal(btn.getAttribute('data-open-penalty'));
      });
    });

    container.querySelectorAll('[data-remove-pen]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        removeCurrentPenalty(btn.getAttribute('data-remove-pen'));
      });
    });

    container.querySelectorAll('[data-edit-round]').forEach(function (row) {
      row.addEventListener('click', function () {
        openRoundModal(Number(row.getAttribute('data-edit-round')));
      });
    });
  }

  function renderGecmisTab() {
    var container = document.getElementById('view-gecmis');
    if (!container) return;
    var game = state.game;
    var history = Storage.loadMatchHistory();

    var html = '';

    // Active game penalty summary & feed
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Aktif Oyun Ceza Günlüğü</span><span>' + (game ? game.participants.length : 0) + ' taraf</span></div>';

    if (game) {
      var summary = Rules.getPenaltySummaryByTarget(game);
      html += '  <div class="history-standings" style="margin-bottom:10px;">';
      game.participants.forEach(function (p) {
        var s = summary[p.id] || { totalPenaltyPoints: 0, count: 0 };
        html += '<span class="standing-tag"><span class="color-dot" style="display:inline-block;margin-right:5px;background:' + p.color + '"></span>' + escapeHtml(p.name) + ': ' + s.count + ' ceza (' + formatSigned(s.totalPenaltyPoints) + ')</span>';
      });
      html += '  </div>';

      var allPens = [];
      (game.rounds || []).forEach(function (r) {
        (r.penalties || []).forEach(function (pen) { allPens.push(pen); });
      });
      (game.currentPenalties || []).forEach(function (pen) { allPens.push(pen); });

      if (!allPens.length) {
        html += '<div class="empty-state" style="padding:10px;">Bu oyunda henüz ceza yazılmadı.</div>';
      } else {
        allPens.slice().reverse().forEach(function (pen) {
          var target = game.participants.find(function (p) { return p.id === pen.targetId; });
          var who = target ? target.name : '';
          if (pen.memberId && target && target.members) {
            var m = target.members.find(function (x) { return x.id === pen.memberId; });
            if (m) who = m.name + ' (' + target.name + ')';
          }
          html += '<div class="setting-row" style="padding:8px 0;">';
          html += '  <div class="setting-info"><h4>' + escapeHtml(who) + ' — ' + escapeHtml(pen.label) + '</h4><p>' + pen.round + '. El</p></div>';
          html += '  <strong class="tabular" style="color:' + (pen.points >= 0 ? 'var(--danger)' : 'var(--accent-text)') + ';">' + formatSigned(pen.points) + '</strong>';
          html += '</div>';
        });
      }
    }
    html += '</div>';

    // Saved previous matches
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Kaydedilmiş Eski Maçlar</span>';
    if (history.length) {
      html += '<button type="button" class="btn btn-ghost btn-sm" id="clearHistoryBtn" style="padding:3px 8px;font-size:11.5px;">Temizle</button>';
    }
    html += '</div>';

    if (!history.length) {
      html += '<div class="empty-state">Tamamlanan veya yeni oyunla değiştirilen maçlar otomatik olarak burada saklanır.</div>';
    } else {
      history.forEach(function (match) {
        html += '<div class="history-match">';
        html += '  <div class="history-match-head">';
        html += '    <div>';
        html += '      <strong>' + (match.mode === 'esli' ? '👥 Eşli' : '👤 Tekli') + ' • ' + match.totalRoundsPlayed + ' El</strong>';
        html += '      <div style="font-size:12px;color:var(--text-muted);">' + escapeHtml(formatDateTR(match.finishedAt)) + ' • ' + escapeHtml(match.presetName) + '</div>';
        html += '    </div>';
        html += '    <div style="display:flex;gap:6px;flex-wrap:wrap;">';
        html += '      <button type="button" class="btn btn-secondary btn-sm" data-share-match="' + escapeHtml(match.id) + '">Paylaş</button>';
        html += '      <button type="button" class="btn btn-secondary btn-sm" data-view-match="' + escapeHtml(match.id) + '">Detay</button>';
        html += '      <button type="button" class="btn btn-ghost btn-sm" data-del-match="' + escapeHtml(match.id) + '">Sil</button>';
        html += '    </div>';
        html += '  </div>';
        html += '  <div class="history-standings">';
        (match.standings || []).forEach(function (st, i) {
          html += '<span class="standing-tag">' + (i === 0 ? '🏆 ' : '') + escapeHtml(st.name) + ': ' + st.total + '</span>';
        });
        html += '  </div>';
        html += '</div>';
      });
    }
    html += '</div>';

    container.innerHTML = html;

    var clearBtn = document.getElementById('clearHistoryBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        Storage.clearMatchHistory();
        renderGecmisTab();
        showToast('Maç geçmişi temizlendi', false);
      });
    }

    container.querySelectorAll('[data-del-match]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Storage.deleteMatchFromHistory(btn.getAttribute('data-del-match'));
        renderGecmisTab();
      });
    });

    container.querySelectorAll('[data-share-match]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var matchId = btn.getAttribute('data-share-match');
        var match = history.find(function (m) { return m.id === matchId; });
        if (!match || !match.gameSnapshot) return;
        openShareModal(match.gameSnapshot);
      });
    });

    container.querySelectorAll('[data-view-match]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var matchId = btn.getAttribute('data-view-match');
        var match = history.find(function (m) { return m.id === matchId; });
        if (!match || !match.gameSnapshot) return;
        openMatchDetailModal(match);
      });
    });
  }

  function openMatchDetailModal(match) {
    var snap = match.gameSnapshot;
    var stats = Rules.getTotals(snap);
    var html = '<div class="yazboz-scroll"><table class="yazboz-table"><thead><tr><th>El</th>';
    snap.participants.forEach(function (p) {
      html += '<th>' + escapeHtml(p.name) + '</th>';
    });
    html += '</tr></thead><tbody>';
    (snap.rounds || []).forEach(function (r) {
      html += '<tr><td><strong>' + r.roundNumber + '. El</strong><span class="cell-sub">' + escapeHtml(Rules.formatFinishLabel(r.finishType)) + '</span></td>';
      snap.participants.forEach(function (p) {
        var e = r.entries && r.entries[p.id];
        html += '<td>' + formatSigned(e ? e.totalRoundPoints : 0) + '</td>';
      });
      html += '</tr>';
    });
    html += '</tbody><tfoot><tr><td>TOPLAM</td>';
    snap.participants.forEach(function (p) {
      html += '<td>' + (stats.totals[p.id] || 0) + '</td>';
    });
    html += '</tr></tfoot></table></div>';

    openModal(
      (match.mode === 'esli' ? 'Eşli' : 'Tekli') + ' Maç Özeti',
      html,
      '<button type="button" class="btn btn-secondary" id="detailShareBtn">💬 Paylaş / Kart</button>' +
      '<button type="button" class="btn btn-primary" id="closeDetailBtn">Kapat</button>'
    );
    document.getElementById('detailShareBtn').addEventListener('click', function () {
      openShareModal(snap);
    });
    document.getElementById('closeDetailBtn').addEventListener('click', closeModal);
  }

  function renderKurallarTab() {
    var container = document.getElementById('view-kurallar');
    if (!container || !state.game) return;
    var rules = state.game.rules;

    var html = '';

    // Presets
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Hazır Kural Şablonları</span></div>';
    html += '  <div class="preset-grid">';
    Object.keys(Rules.RULE_PRESETS).forEach(function (key) {
      var preset = Rules.RULE_PRESETS[key];
      var isActive = rules.presetId === key;
      html += '<button type="button" class="preset-card' + (isActive ? ' active' : '') + '" data-apply-preset="' + key + '">';
      html += '  <h4>' + (isActive ? '✓ ' : '') + escapeHtml(preset.name) + '</h4>';
      html += '  <p>' + escapeHtml(preset.description) + '</p>';
      html += '</button>';
    });
    var isCustomActive = rules.presetId === 'custom';
    var customPreviewRules = isCustomActive ? rules : state.prefs.customRules;
    var customDesc = customPreviewRules
      ? Rules.describeRules(customPreviewRules)
      : 'Puan, ceza ve çarpan ayarlarını aşağıdan ailenize göre özelleştirin';
    html += '<button type="button" class="preset-card' + (isCustomActive ? ' active' : '') + '" data-apply-preset="custom">';
    html += '  <h4>' + (isCustomActive ? '✓ ' : '⚙️ ') + 'Özel Kurallar</h4>';
    html += '  <p>' + escapeHtml(customDesc) + '</p>';
    html += '</button>';
    html += '  </div>';
    html += '</div>';

    // Numeric Rules
    html += '<div class="card-panel" id="rulesNumericSection">';
    html += '  <div class="section-label"><span>El ve Puan Ayarları</span></div>';

    html += '  <div class="setting-row" style="flex-direction:column;align-items:stretch;">';
    html += '    <div class="setting-info"><h4>Toplam El Sayısı</h4><p>Bitiş elini buradan değiştirebilirsiniz</p></div>';
    html += '    <div class="choice-grid">';
    [
      { val: 5, label: '5 El' },
      { val: 7, label: '7 El' },
      { val: 9, label: '9 El' },
      { val: 11, label: '11 El' },
      { val: 0, label: 'Sınırsız' }
    ].forEach(function (opt) {
      html += '<button type="button" class="choice-pill' + (Number(rules.totalRounds) === opt.val ? ' selected' : '') + '" data-rule-rounds="' + opt.val + '">' + opt.label + '</button>';
    });
    html += '    </div>';
    html += '  </div>';

    var numFields = [
      { key: 'penaltyAmount', title: 'Standart Ceza Puanı', desc: 'İşlek atma, yanlış açma, hızlı ceza', signed: false },
      { key: 'okeyDiscardPenalty', title: 'Okey Atma Cezası', desc: 'Yere yanlışlıkla okey atılınca', signed: false },
      { key: 'unopenedPenalty', title: 'El Açmama Cezası', desc: 'El bittiğinde hiç açamamış oyuncu', signed: false },
      { key: 'finishBonus', title: 'Düz Bitme Puanı', desc: 'Eli bitiren oyuncuya yazılan (düşüm için eksi, ör. -101)', signed: true },
      { key: 'specialFinishBonus', title: 'Özel Bitme Puanı', desc: '2× bitişte eli bitirene (düşüm için eksi, ör. -202)', signed: true }
    ];

    numFields.forEach(function (f) {
      html += '  <div class="setting-row">';
      html += '    <div class="setting-info"><h4>' + f.title + '</h4><p>' + f.desc + '</p></div>';
      html += '    <div class="stepper">';
      if (f.signed) {
        html += '      <button type="button" class="btn btn-ghost btn-sm" data-flip-sign="' + f.key + '" title="Eksi/Artı işaretini değiştir">±</button>';
      }
      html += '      <input type="number" class="input tabular" style="width:86px;text-align:center;padding:7px;" data-rule-num="' + f.key + '" value="' + Number(rules[f.key]) + '">';
      html += '    </div>';
      html += '  </div>';
    });
    html += '</div>';

    // Toggles
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Çarpan & Masa Tercihleri</span></div>';

    var toggleFields = [
      { key: 'okeyMultiplier', isMult: true, title: 'Okeyle Bitmede 2× Çarpan', desc: 'Rakiplerin kalan taşları 2 ile çarpılır' },
      { key: 'eldenMultiplier', isMult: true, title: 'Elden Bitmede 2× Çarpan', desc: 'Rakiplerin kalan taşları 2 ile çarpılır' },
      { key: 'ciftMultiplier', isMult: true, title: 'Çiftle Bitmede 2× Çarpan', desc: 'Rakiplerin kalan taşları 2 ile çarpılır' },
      { key: 'doubleUnopenedToo', isMult: false, title: '2× Çarpanda Açmayanlar da Katlansın', desc: 'Açık: 202 → 404 | Kapalı: 202 sabit kalır' },
      { key: 'partnerExemptOnWin', isMult: false, title: 'Eşlide Ortağı Bitiren 0 Puan Alsın', desc: 'Takım arkadaşın eli bitirdiğinde taşın sayılmaz' },
      { key: 'trackDealer', isMult: false, title: 'Dağıtıcı Sırasını Göster', desc: 'Her el sonunda taş dizme sırasını otomatik ilerletir' }
    ];

    toggleFields.forEach(function (t) {
      var checked = t.isMult ? Number(rules[t.key]) > 1 : Boolean(rules[t.key]);
      html += '  <div class="setting-row">';
      html += '    <div class="setting-info"><h4>' + t.title + '</h4><p>' + t.desc + '</p></div>';
      html += '    <label class="switch">';
      html += '      <input type="checkbox" data-rule-toggle="' + t.key + '" data-is-mult="' + (t.isMult ? '1' : '0') + '"' + (checked ? ' checked' : '') + '>';
      html += '      <span class="slider"></span>';
      html += '    </label>';
      html += '  </div>';
    });

    html += '  <div class="setting-row">';
    html += '    <div class="setting-info"><h4>Ekranı Açık Tut</h4><p>Masa ortasında telefon/tablet ekranının kapanmasını önler</p></div>';
    html += '    <label class="switch">';
    html += '      <input type="checkbox" id="rulesWakeLockSwitch"' + (state.prefs.wakeLockEnabled ? ' checked' : '') + '>';
    html += '      <span class="slider"></span>';
    html += '    </label>';
    html += '  </div>';
    html += '</div>';

    // Saved Family Roster Manager
    var rosterList = Array.isArray(state.prefs.familyRoster) ? state.prefs.familyRoster : [];
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Erenler Aile Kadrosu</span><span>' + rosterList.length + ' kişi</span></div>';
    html += '  <div class="roster-chips" style="margin-bottom:10px;">';
    if (!rosterList.length) {
      html += '    <span style="font-size:12.5px;color:var(--text-muted);">Henüz kayıtlı kişi yok.</span>';
    } else {
      rosterList.forEach(function (name) {
        html += '<span class="roster-chip">';
        html += '  <span>' + escapeHtml(name) + '</span>';
        html += '  <button type="button" class="roster-del-btn" data-rules-roster-del="' + escapeHtml(name) + '" aria-label="Sil">×</button>';
        html += '</span>';
      });
    }
    html += '  </div>';
    html += '  <div class="custom-pts-row">';
    html += '    <input type="text" id="rulesRosterAddInput" class="input" maxlength="20" placeholder="Yeni aile üyesi adı...">';
    html += '    <button type="button" id="rulesRosterAddBtn" class="btn btn-secondary btn-sm">Ekle</button>';
    html += '  </div>';
    html += '</div>';

    // App / PWA Guide & Version
    html += '<div class="card-panel">';
    html += '  <div class="section-label"><span>Telefona Uygulama Gibi Kur (PWA)</span><span>v11</span></div>';
    html += '  <p style="margin:0 0 8px;font-size:13.5px;line-height:1.5;color:var(--text-muted);">Bu web uygulaması internet olmadan da çalışır ve telefonunuzun ana ekranına gerçek bir uygulama gibi eklenebilir:</p>';
    html += '  <ul style="margin:0 0 12px;padding-left:18px;font-size:13px;line-height:1.6;color:var(--text-main);">';
    html += '    <li><strong>Android (Chrome):</strong> Sağ üst üç nokta (⋮) → <em>Ana ekrana ekle / Uygulamayı yükle</em></li>';
    html += '    <li><strong>iPhone / iPad (Safari):</strong> Alt menüden <em>Paylaş</em> ikonu → <em>Ana Ekrana Ekle</em></li>';
    html += '  </ul>';
    html += '  <button type="button" id="forceRefreshAppBtn" class="btn btn-secondary btn-sm" style="width:100%;">🔄 Güncellemeyi Kontrol Et / Yenile</button>';
    html += '</div>';

    container.innerHTML = html;

    container.querySelectorAll('[data-apply-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-apply-preset');
        var wasFinished = state.game.status === 'finished';
        if (key === 'custom') {
          var nextCustom = state.prefs.customRules
            ? Rules.clone(state.prefs.customRules)
            : Rules.clone(state.game.rules);
          nextCustom.presetId = 'custom';
          state.game.rules = nextCustom;
          state.prefs.customRules = Rules.clone(nextCustom);
          state.prefs.lastPresetId = 'custom';
        } else {
          var preset = Rules.RULE_PRESETS[key];
          if (!preset) return;
          state.game.rules = Rules.clone(preset.rules);
          state.prefs.lastPresetId = key;
        }

        var tr = Number(state.game.rules.totalRounds) || 0;
        if (tr === 0 || state.game.rounds.length < tr) {
          state.game.status = 'active';
          if (wasFinished) Storage.deleteMatchFromHistory(state.game.id);
        } else {
          state.game.status = 'finished';
          if (state.game.rounds.length > 0) Storage.saveMatchToHistory(state.game);
        }

        Storage.savePrefs(state.prefs);
        persistGame();
        renderAll();
        showToast((key === 'custom' ? 'Özel Kurallar' : Rules.RULE_PRESETS[key].name) + ' uygulandı', false);
        if (key === 'custom') {
          var sec = document.getElementById('rulesNumericSection');
          if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    function saveCustomSnapshot() {
      state.game.rules.presetId = 'custom';
      state.prefs.customRules = Rules.clone(state.game.rules);
      state.prefs.lastPresetId = 'custom';
      Storage.savePrefs(state.prefs);
    }

    container.querySelectorAll('[data-rule-rounds]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = Number(btn.getAttribute('data-rule-rounds'));
        var wasFinished = state.game.status === 'finished';
        state.game.rules.totalRounds = val;
        if (state.game.rules.presetId === 'custom') {
          saveCustomSnapshot();
        }
        if (val === 0 || state.game.rounds.length < val) {
          state.game.status = 'active';
          if (wasFinished) Storage.deleteMatchFromHistory(state.game.id);
        } else {
          state.game.status = 'finished';
          if (state.game.rounds.length > 0) Storage.saveMatchToHistory(state.game);
        }
        persistGame();
        renderAll();
      });
    });

    container.querySelectorAll('[data-flip-sign]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-flip-sign');
        var cur = Number(state.game.rules[key]) || 0;
        if (cur === 0) return;
        state.game.rules[key] = -cur;
        saveCustomSnapshot();
        persistGame();
        renderAll();
      });
    });

    container.querySelectorAll('[data-rule-num]').forEach(function (inp) {
      var nonNegativeKeys = { penaltyAmount: true, okeyDiscardPenalty: true, unopenedPenalty: true };
      inp.addEventListener('input', function () {
        var key = inp.getAttribute('data-rule-num');
        var val = parseInt(inp.value, 10);
        if (!Number.isFinite(val)) return;
        if (nonNegativeKeys[key]) val = Math.max(0, val);
        state.game.rules[key] = val;
        saveCustomSnapshot();
        persistGame();
      });
      inp.addEventListener('change', function () {
        var key = inp.getAttribute('data-rule-num');
        var val = parseInt(inp.value, 10);
        if (!Number.isFinite(val)) {
          inp.value = String(state.game.rules[key]);
          return;
        }
        if (nonNegativeKeys[key]) val = Math.max(0, val);
        state.game.rules[key] = val;
        saveCustomSnapshot();
        persistGame();
        renderAll();
      });
    });

    container.querySelectorAll('[data-rule-toggle]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var key = chk.getAttribute('data-rule-toggle');
        var isMult = chk.getAttribute('data-is-mult') === '1';
        state.game.rules[key] = isMult ? (chk.checked ? 2 : 1) : chk.checked;
        saveCustomSnapshot();
        persistGame();
        renderAll();
      });
    });

    var wakeSwitch = document.getElementById('rulesWakeLockSwitch');
    if (wakeSwitch) {
      wakeSwitch.addEventListener('change', function () {
        toggleWakeLock(wakeSwitch.checked);
      });
    }

    container.querySelectorAll('[data-rules-roster-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Storage.removeNameFromRoster(state.prefs, btn.getAttribute('data-rules-roster-del'));
        renderKurallarTab();
      });
    });

    var rAddBtn = document.getElementById('rulesRosterAddBtn');
    var rAddInp = document.getElementById('rulesRosterAddInput');
    if (rAddBtn && rAddInp) {
      var addRulesRosterName = function () {
        var nm = (rAddInp.value || '').trim();
        if (!nm) return;
        Storage.addNamesToRoster(state.prefs, [nm]);
        renderKurallarTab();
      };
      rAddBtn.addEventListener('click', addRulesRosterName);
      rAddInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          addRulesRosterName();
        }
      });
    }

    var forceRefreshBtn = document.getElementById('forceRefreshAppBtn');
    if (forceRefreshBtn) {
      forceRefreshBtn.addEventListener('click', function () {
        var tasks = [];
        if ('caches' in global) {
          tasks.push(
            caches.keys().then(function (keys) {
              return Promise.all(keys.map(function (k) { return caches.delete(k); }));
            })
          );
        }
        if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
          tasks.push(
            navigator.serviceWorker.getRegistrations().then(function (regs) {
              return Promise.all(regs.map(function (r) { return r.update(); }));
            })
          );
        }
        Promise.all(tasks).finally(function () {
          global.location.reload();
        });
      });
    }
  }

  function updateStickyBar() {
    var bar = document.getElementById('stickyActionBar');
    var undoBtn = document.getElementById('undoBtn');
    var finishBtn = document.getElementById('finishRoundBtn');
    if (!bar || !state.game) return;

    var onMasa = state.activeTab === 'masa';
    bar.classList.toggle('hidden', !onMasa);

    if (undoBtn) {
      undoBtn.disabled = !state.game.historyStack || state.game.historyStack.length === 0;
    }

    if (finishBtn) {
      if (state.game.status === 'finished') {
        finishBtn.innerHTML = '<span>🏆</span><span>Yeni Oyun Kur</span>';
      } else {
        finishBtn.innerHTML = '<span>🏁</span><span>' + state.game.currentRound + '. Eli Bitir</span>';
      }
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-view').forEach(function (view) {
      view.classList.toggle('active', view.id === 'view-' + tabName);
    });
    updateStickyBar();
    if (tabName === 'gecmis') renderGecmisTab();
    if (tabName === 'kurallar') renderKurallarTab();
  }

  function renderAll() {
    updateHeaderSubtitle();
    renderMasaTab();
    if (state.activeTab === 'gecmis') renderGecmisTab();
    if (state.activeTab === 'kurallar') renderKurallarTab();
    updateStickyBar();
  }

  // ---------- Bootstrap ----------
  function init() {
    modalBackdrop = document.getElementById('modalBackdrop');
    modalTitleEl = document.getElementById('modalTitle');
    modalBodyEl = document.getElementById('modalBody');
    modalFooterEl = document.getElementById('modalFooter');

    state.prefs = Storage.loadPrefs();
    state.game = Storage.loadActiveGame();
    if (!state.game) {
      var initialRules = state.prefs.lastPresetId === 'custom' && state.prefs.customRules
        ? Rules.clone(state.prefs.customRules)
        : null;
      state.game = Rules.createNewGame({
        mode: state.prefs.lastMode || 'tekli',
        presetId: state.prefs.lastPresetId || 'classic',
        rules: initialRules
      });
      persistGame();
    }

    applyTheme();
    renderAll();

    if (state.prefs.wakeLockEnabled) {
      acquireWakeLock(true);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && state.prefs && state.prefs.wakeLockEnabled) {
        acquireWakeLock(true);
      }
    });

    // Header actions
    document.getElementById('wakeLockBtn').addEventListener('click', function () {
      toggleWakeLock();
    });

    document.getElementById('themeToggleBtn').addEventListener('click', function () {
      state.prefs.theme = state.prefs.theme === 'dark' ? 'light' : 'dark';
      Storage.savePrefs(state.prefs);
      applyTheme();
    });

    document.getElementById('soundToggleBtn').addEventListener('click', function () {
      state.prefs.soundEnabled = !state.prefs.soundEnabled;
      Storage.savePrefs(state.prefs);
      applyTheme();
      if (state.prefs.soundEnabled) playTone('click');
    });

    document.getElementById('newGameBtn').addEventListener('click', openNewGameModal);

    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    // Bottom sticky bar
    document.getElementById('undoBtn').addEventListener('click', handleUndo);
    document.getElementById('finishRoundBtn').addEventListener('click', function () {
      if (state.game && state.game.status === 'finished') {
        openNewGameModal();
      } else {
        openRoundModal(null);
      }
    });

    // Modal backdrop close
    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    modalBackdrop.addEventListener('click', function (e) {
      if (e.target === modalBackdrop) closeModal();
    });

    // PWA install prompt
    global.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.deferredPrompt = e;
      var installBtn = document.getElementById('installPwaBtn');
      if (installBtn) installBtn.classList.remove('hidden');
    });

    var installBtn = document.getElementById('installPwaBtn');
    if (installBtn) {
      installBtn.addEventListener('click', function () {
        if (!state.deferredPrompt) return;
        state.deferredPrompt.prompt();
        state.deferredPrompt.userChoice.then(function () {
          state.deferredPrompt = null;
          installBtn.classList.add('hidden');
        });
      });
    }

    // Service Worker registration only over HTTP/HTTPS (avoids file:// console error)
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
        if (reg && reg.update) reg.update();
      }).catch(function () {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
