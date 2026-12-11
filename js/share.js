(function (global) {
  'use strict';

  var Okey101 = (global.Okey101 = global.Okey101 || {});

  function extractMatchReport(game) {
    var Rules = Okey101.Rules;
    var stats = Rules.getTotals(game);
    var penSummary = Rules.getPenaltySummaryByTarget(game);

    var standings = (game.participants || []).map(function (p) {
      var pen = penSummary[p.id] || { totalPenaltyPoints: 0, count: 0 };
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        total: stats.totals[p.id] || 0,
        penaltyCount: pen.count,
        penaltyPoints: pen.totalPenaltyPoints
      };
    }).sort(function (a, b) {
      return a.total - b.total;
    });

    // Assign dense ranks so ties share 1st place cleanly
    var currentRank = 1;
    standings.forEach(function (st, idx) {
      if (idx > 0 && st.total !== standings[idx - 1].total) {
        currentRank = idx + 1;
      }
      st.rank = currentRank;
    });

    var winners = standings.length
      ? standings.filter(function (st) { return st.rank === 1; })
      : [];

    var cleanest = standings.slice().sort(function (a, b) {
      return a.penaltyCount - b.penaltyCount || a.total - b.total;
    })[0] || null;

    var mostPenalties = standings.slice().sort(function (a, b) {
      return b.penaltyCount - a.penaltyCount || b.penaltyPoints - a.penaltyPoints || b.total - a.total;
    })[0] || null;

    if (
      mostPenalties &&
      (mostPenalties.penaltyCount <= 0 || mostPenalties.penaltyPoints <= 0 || (cleanest && mostPenalties.id === cleanest.id))
    ) {
      mostPenalties = null;
    }

    var modeLabel = game.mode === 'esli' ? 'Eşli' : 'Tekli';
    var roundsPlayed = (game.rounds || []).length;
    var dateStr = '';
    try {
      dateStr = new Date(game.updatedAt || game.createdAt || Date.now()).toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });
    } catch (e) {
      dateStr = '';
    }

    return {
      title: 'Okey 101 Erenler',
      modeLabel: modeLabel,
      roundsPlayed: roundsPlayed,
      dateStr: dateStr,
      standings: standings,
      winners: winners,
      cleanest: cleanest,
      mostPenalties: mostPenalties
    };
  }

  function buildMatchSummaryText(game) {
    var report = extractMatchReport(game);
    var medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    var lines = [];

    lines.push('🎲 *Okey 101 Erenler — Maç Sonucu*');
    lines.push('📅 ' + (report.dateStr ? report.dateStr + ' • ' : '') + report.modeLabel + ' • ' + report.roundsPlayed + ' El');
    lines.push('');

    report.standings.forEach(function (st) {
      var prefix = medals[st.rank] || st.rank + '.';
      lines.push(prefix + ' ' + st.name + ': ' + st.total + ' puan');
    });

    if (report.cleanest || report.mostPenalties) {
      lines.push('');
      if (report.cleanest) {
        lines.push('✨ En Temiz El: ' + report.cleanest.name + ' (' + report.cleanest.penaltyCount + ' ceza)');
      }
      if (report.mostPenalties) {
        lines.push('⚡ Ceza Kralı: ' + report.mostPenalties.name + ' (' + report.mostPenalties.penaltyCount + ' ceza)');
      }
    }

    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopyText(text);
      });
    }
    return fallbackCopyText(text);
  }

  function fallbackCopyText(text) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('Copy failed'));
      } catch (e) {
        reject(e);
      }
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function renderResultCardDataUrl(game) {
    var report = extractMatchReport(game);
    var width = 900;
    var rowCount = Math.max(2, report.standings.length);
    var height = 520 + rowCount * 116 + (report.cleanest || report.mostPenalties ? 150 : 40);

    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');

    // Felt background
    var grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0f5132');
    grad.addColorStop(1, '#072a19');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle decorative gold frame
    roundRectPath(ctx, 28, 28, width - 56, height - 56, 36);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Ivory 101 Tile
    roundRectPath(ctx, 64, 68, 96, 108, 18);
    ctx.fillStyle = '#fdfaf3';
    ctx.fill();
    ctx.strokeStyle = '#d9b36c';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#b91c1c';
    ctx.font = '900 36px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('101', 112, 114);

    ctx.beginPath();
    ctx.arc(112, 148, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#d97706';
    ctx.fill();

    // Title & Metadata
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Okey 101 Erenler', 184, 115);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
    var subText = (report.dateStr ? report.dateStr + '  •  ' : '') + report.modeLabel + '  •  ' + report.roundsPlayed + ' El';
    ctx.fillText(subText, 184, 155);

    // Winner Banner
    var winnersText = report.winners.length > 1
      ? '🏆  ORTAK ŞAMPİYON: ' + report.winners.map(function (w) { return w.name; }).join(' & ').toLocaleUpperCase('tr-TR')
      : '🏆  ŞAMPİYON: ' + (report.winners[0] ? report.winners[0].name.toLocaleUpperCase('tr-TR') : '-');
    roundRectPath(ctx, 64, 210, width - 128, 92, 22);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(winnersText, 94, 265, width - 188);

    // Standings Cards
    var y = 334;
    report.standings.forEach(function (st) {
      var isFirst = st.rank === 1;
      roundRectPath(ctx, 64, y, width - 128, 96, 22);
      ctx.fillStyle = isFirst ? '#fffdf8' : 'rgba(255, 253, 248, 0.93)';
      ctx.fill();
      if (isFirst) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // Rank badge
      roundRectPath(ctx, 86, y + 22, 52, 52, 14);
      ctx.fillStyle = isFirst ? '#fef3c7' : '#f4efe4';
      ctx.fill();
      ctx.fillStyle = isFirst ? '#b45309' : '#6b6359';
      ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.rank + '.', 112, y + 57);

      // Name & penalties
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1c1917';
      ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(st.name, 160, y + 48, 430);

      ctx.fillStyle = '#6b6359';
      ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(st.penaltyCount > 0 ? st.penaltyCount + ' ceza' : 'Temiz oyun', 160, y + 77);

      // Score
      ctx.textAlign = 'right';
      ctx.fillStyle = st.total < 0 ? '#0f5132' : '#1c1917';
      ctx.font = '900 36px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(st.total + ' puan', width - 92, y + 59);

      y += 116;
    });

    // Awards
    if (report.cleanest || report.mostPenalties) {
      y += 12;
      var boxW = report.cleanest && report.mostPenalties ? (width - 148) / 2 : (width - 128);
      if (report.cleanest) {
        roundRectPath(ctx, 64, y, boxW, 88, 18);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('✨ En Temiz El', 88, y + 34);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(report.cleanest.name + ' (' + report.cleanest.penaltyCount + ' ceza)', 88, y + 67);
      }

      if (report.mostPenalties) {
        var bx = report.cleanest ? 64 + boxW + 20 : 64;
        roundRectPath(ctx, bx, y, boxW, 88, 18);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fecaca';
        ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('⚡ Ceza Kralı', bx + 24, y + 34);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(report.mostPenalties.name + ' (' + report.mostPenalties.penaltyCount + ' ceza)', bx + 24, y + 67);
      }
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.font = '600 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Okey 101 Erenler • Kağıtsız Aile Yazbozu', width / 2, height - 54);

    return {
      canvas: canvas,
      dataUrl: canvas.toDataURL('image/png')
    };
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(',');
    var mime = parts[0].match(/:(.*?);/)[1];
    var bstr = atob(parts[1]);
    var n = bstr.length;
    var u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  }

  function downloadDataUrl(dataUrl, filename) {
    var link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename || 'okey-101-erenler-sonuc.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function shareImageNative(dataUrl, summaryText) {
    return new Promise(function (resolve, reject) {
      try {
        var blob = dataUrlToBlob(dataUrl);
        var file = new File([blob], 'okey-101-erenler-sonuc.png', { type: 'image/png' });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({
            title: 'Okey 101 Erenler — Maç Sonucu',
            text: summaryText,
            files: [file]
          }).then(resolve).catch(reject);
        } else if (navigator.share) {
          navigator.share({
            title: 'Okey 101 Erenler — Maç Sonucu',
            text: summaryText
          }).then(resolve).catch(reject);
        } else {
          reject(new Error('Share API unavailable'));
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  Okey101.Share = {
    extractMatchReport: extractMatchReport,
    buildMatchSummaryText: buildMatchSummaryText,
    copyText: copyText,
    renderResultCardDataUrl: renderResultCardDataUrl,
    downloadDataUrl: downloadDataUrl,
    shareImageNative: shareImageNative
  };
})(window);
