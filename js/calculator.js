(function (global) {
  'use strict';

  var Okey101 = (global.Okey101 = global.Okey101 || {});

  function createTileCalculator(options) {
    var opts = options || {};
    var tiles = [];
    var container = opts.container;
    var onApply = opts.onApply || function () {};
    var onCancel = opts.onCancel || function () {};

    function getSum() {
      return tiles.reduce(function (acc, t) { return acc + t.value; }, 0);
    }

    function addTile(label, value, tone) {
      tiles.push({ label: String(label), value: Number(value) || 0, tone: tone || 'dark' });
      render();
    }

    function popTile() {
      if (tiles.length) {
        tiles.pop();
        render();
      }
    }

    function clearTiles() {
      tiles = [];
      render();
    }

    function render() {
      if (!container) return;
      var sum = getSum();
      var html = '';
      html += '<div class="calc-box">';
      html += '  <div class="calc-header">';
      html += '    <div>';
      html += '      <span class="calc-title">Taş Hesaplayıcı</span>';
      if (opts.playerName) {
        html += '      <span class="calc-sub">' + escapeHtml(opts.playerName) + '</span>';
      }
      html += '    </div>';
      html += '    <div class="calc-total-badge">' + sum + ' puan</div>';
      html += '  </div>';

      html += '  <div class="calc-tray" aria-live="polite">';
      if (!tiles.length) {
        html += '    <span class="calc-tray-empty">Eldeki taşlara tek tek dokunarak toplayın...</span>';
      } else {
        tiles.forEach(function (t) {
          html += '<span class="mini-tile tone-' + t.tone + '">' + escapeHtml(t.label) + '</span>';
        });
      }
      html += '  </div>';

      html += '  <div class="calc-grid">';
      var tones = ['red', 'black', 'blue', 'amber'];
      for (var n = 1; n <= 13; n++) {
        var tone = tones[(n - 1) % tones.length];
        html += '<button type="button" class="okey-tile-btn tone-' + tone + '" data-calc-val="' + n + '" data-calc-label="' + n + '" data-calc-tone="' + tone + '">';
        html += '  <span class="tile-num">' + n + '</span>';
        html += '  <span class="tile-dot"></span>';
        html += '</button>';
      }
      html += '    <button type="button" class="okey-tile-btn tone-okey" data-calc-val="25" data-calc-label="+25" data-calc-tone="okey" title="Özel 25 puan ekle">';
      html += '      <span class="tile-num">+25</span>';
      html += '      <span class="tile-dot"></span>';
      html += '    </button>';
      html += '    <button type="button" class="okey-tile-btn tone-okey" data-calc-val="101" data-calc-label="101" data-calc-tone="okey" title="Elde Okey (+101)">';
      html += '      <span class="tile-num">Okey</span>';
      html += '      <span class="tile-dot"></span>';
      html += '    </button>';
      html += '  </div>';

      html += '  <div class="calc-actions">';
      html += '    <button type="button" class="btn btn-ghost btn-sm" data-calc-action="pop"' + (tiles.length ? '' : ' disabled') + '>⌫ Son Taş</button>';
      html += '    <button type="button" class="btn btn-ghost btn-sm" data-calc-action="clear"' + (tiles.length ? '' : ' disabled') + '>Temizle</button>';
      html += '    <button type="button" class="btn btn-ghost btn-sm" data-calc-action="cancel">İptal</button>';
      html += '    <button type="button" class="btn btn-primary btn-sm" data-calc-action="apply">Uygula (' + sum + ')</button>';
      html += '  </div>';
      html += '</div>';

      container.innerHTML = html;

      container.querySelectorAll('[data-calc-val]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          addTile(
            btn.getAttribute('data-calc-label'),
            Number(btn.getAttribute('data-calc-val')),
            btn.getAttribute('data-calc-tone')
          );
        });
      });

      var popBtn = container.querySelector('[data-calc-action="pop"]');
      var clearBtn = container.querySelector('[data-calc-action="clear"]');
      var cancelBtn = container.querySelector('[data-calc-action="cancel"]');
      var applyBtn = container.querySelector('[data-calc-action="apply"]');

      if (popBtn) popBtn.addEventListener('click', popTile);
      if (clearBtn) clearBtn.addEventListener('click', clearTiles);
      if (cancelBtn) cancelBtn.addEventListener('click', function () { onCancel(); });
      if (applyBtn) applyBtn.addEventListener('click', function () { onApply(getSum()); });
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    render();

    return {
      getSum: getSum,
      clear: clearTiles
    };
  }

  Okey101.Calculator = {
    createTileCalculator: createTileCalculator
  };
})(window);
