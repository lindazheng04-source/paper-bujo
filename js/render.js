(function (global) {
  'use strict';

  var Store = global.PaperBujo.Store;

  var STATUS_META = {
    todo: {
      glyph: '•',
      label: '待辦（點擊切換為已完成）',
      btnClass: 'bullet-btn--todo',
      titleClass: ''
    },
    done: {
      glyph: '×',
      label: '已完成（點擊切換為移轉）',
      btnClass: 'bullet-btn--done',
      titleClass: 'is-done'
    },
    migrated: {
      glyph: '>',
      label: '已移轉（點擊切換為待辦）',
      btnClass: 'bullet-btn--migrated',
      titleClass: 'is-migrated'
    }
  };

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatFutureDate(iso) {
    return String(iso || '').replace(/-/g, '.');
  }

  function renderHeaderDate() {
    var display = Store.formatDisplayDate(new Date());
    var headerEl = document.getElementById('today-date');
    var cardEl = document.getElementById('paper-card-date');
    if (headerEl) headerEl.textContent = display;
    if (cardEl) cardEl.textContent = display;
  }

  function renderFutureLog(state, ui) {
    var listEl = document.getElementById('future-list');
    var countEl = document.getElementById('future-count');
    if (!listEl || !countEl) return;

    var items = state.futureLog;
    countEl.textContent = items.length + ' 筆';

    if (items.length === 0) {
      listEl.innerHTML =
        '<li class="empty-note">目前尚未記錄未來事項，可先放上近期死線或月份目標。</li>';
      return;
    }

    listEl.innerHTML = items
      .map(function (item) {
        if (ui.editingFutureId === item.id) {
          var isMonth = item.date.length === 7;
          var inputType = isMonth ? 'month' : 'date';
          return (
            '<li class="entry-item">' +
            '<form class="edit-form" data-action="save-future-edit" data-id="' +
            escapeHtml(item.id) +
            '">' +
            '<div class="form-row">' +
            '<input class="field-input field-input--date" type="' +
            inputType +
            '" name="date" value="' +
            escapeHtml(item.date) +
            '" required aria-label="編輯日期或月份">' +
            '<input class="field-input field-input--title" type="text" name="title" value="' +
            escapeHtml(item.title) +
            '" maxlength="120" required aria-label="編輯標題">' +
            '</div>' +
            '<input class="field-input" type="text" name="note" value="' +
            escapeHtml(item.note) +
            '" placeholder="簡短備註（選填）" maxlength="200" aria-label="編輯備註">' +
            '<div class="edit-actions">' +
            '<button type="button" class="btn btn--ghost" data-action="cancel-future-edit">取消</button>' +
            '<button type="submit" class="btn btn--primary">儲存</button>' +
            '</div>' +
            '</form>' +
            '</li>'
          );
        }

        var isConfirming = ui.confirmDeleteId === 'future:' + item.id;
        var deleteBtnHtml = isConfirming
          ? '<button type="button" class="btn btn--ghost btn--confirm-delete" data-action="confirm-delete-future" data-id="' +
            escapeHtml(item.id) +
            '">確認刪除</button>'
          : '<button type="button" class="btn btn--ghost btn--ghost-danger" data-action="ask-delete-future" data-id="' +
            escapeHtml(item.id) +
            '">刪除</button>';

        return (
          '<li class="entry-item">' +
          '<div class="future-row">' +
          '<span class="future-symbol" aria-hidden="true">○</span>' +
          '<span class="future-date">' +
          escapeHtml(formatFutureDate(item.date)) +
          '</span>' +
          '<div class="future-content">' +
          '<div class="future-title">' +
          escapeHtml(item.title) +
          '</div>' +
          (item.note
            ? '<p class="future-note">' + escapeHtml(item.note) + '</p>'
            : '') +
          '</div>' +
          '<div class="item-actions">' +
          '<button type="button" class="btn btn--ghost" data-action="start-future-edit" data-id="' +
          escapeHtml(item.id) +
          '">編輯</button>' +
          deleteBtnHtml +
          '</div>' +
          '</div>' +
          '</li>'
        );
      })
      .join('');
  }

  function renderWeeklyPool(state, ui) {
    var listEl = document.getElementById('pool-list');
    var countEl = document.getElementById('pool-count');
    var hintEl = document.getElementById('pool-hint');
    var footerEl = document.getElementById('pool-footer');
    if (!listEl || !countEl || !hintEl || !footerEl) return;

    var tasks = state.weeklyPool;
    var todayCount = tasks.filter(function (t) {
      return t.isToday;
    }).length;
    var doneCount = tasks.filter(function (t) {
      return t.status === 'done';
    }).length;

    countEl.textContent =
      '今日已選 ' + todayCount + ' / ' + Store.MAX_DAILY_PICKS;
    hintEl.textContent = ui.poolHint || '';

    if (tasks.length === 0) {
      listEl.innerHTML =
        '<li class="empty-note">待辦池目前是空的，把這週要處理的雜事全部放進來吧。</li>';
      footerEl.hidden = true;
      footerEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = tasks
      .map(function (task) {
        var meta = STATUS_META[task.status] || STATUS_META.todo;
        var isConfirming = ui.confirmDeleteId === 'pool:' + task.id;

        var deleteBtnHtml = isConfirming
          ? '<button type="button" class="btn btn--ghost btn--confirm-delete" data-action="confirm-delete-pool" data-id="' +
            escapeHtml(task.id) +
            '">確認刪除</button>'
          : '<button type="button" class="btn btn--ghost btn--ghost-danger" data-action="ask-delete-pool" data-id="' +
            escapeHtml(task.id) +
            '">刪除</button>';

        return (
          '<li class="entry-item">' +
          '<div class="pool-row">' +
          '<div class="pool-main">' +
          '<button type="button" class="bullet-btn ' +
          meta.btnClass +
          '" data-action="cycle-pool-status" data-id="' +
          escapeHtml(task.id) +
          '" title="' +
          escapeHtml(meta.label) +
          '" aria-label="' +
          escapeHtml(task.title + '：' + meta.label) +
          '">' +
          escapeHtml(meta.glyph) +
          '</button>' +
          '<span class="pool-title ' +
          meta.titleClass +
          '">' +
          escapeHtml(task.title) +
          '</span>' +
          '</div>' +
          '<div class="pool-controls">' +
          '<button type="button" class="pick-btn ' +
          (task.isToday ? 'is-picked' : '') +
          '" data-action="toggle-today" data-id="' +
          escapeHtml(task.id) +
          '" aria-pressed="' +
          (task.isToday ? 'true' : 'false') +
          '">' +
          (task.isToday ? '已選入今日' : '選入今日') +
          '</button>' +
          deleteBtnHtml +
          '</div>' +
          '</div>' +
          '</li>'
        );
      })
      .join('');

    var footerButtons = [];
    if (todayCount > 0) {
      footerButtons.push(
        '<button type="button" class="btn btn--ghost" data-action="clear-today-picks">重設今日選取</button>'
      );
    }
    if (doneCount > 0) {
      footerButtons.push(
        '<button type="button" class="btn btn--ghost" data-action="clear-completed-pool">清理已完成（' +
          doneCount +
          '）</button>'
      );
    }

    if (footerButtons.length > 0) {
      footerEl.innerHTML = footerButtons.join('');
      footerEl.hidden = false;
    } else {
      footerEl.innerHTML = '';
      footerEl.hidden = true;
    }
  }

  function renderPaperSync(state) {
    var listEl = document.getElementById('paper-sync-list');
    var countEl = document.getElementById('sync-count');
    var controlsEl = document.getElementById('sync-controls');
    if (!listEl || !countEl || !controlsEl) return;

    var todayTasks = Store.getTodayTasks();
    var synced = Store.isSyncedToday();
    countEl.textContent = todayTasks.length + ' 件';

    if (todayTasks.length === 0) {
      listEl.innerHTML =
        '<li class="empty-note">從「本週待辦池」挑選 3～5 件今日核心任務，便會在此以子彈筆記格式呈現。</li>';
      controlsEl.innerHTML =
        '<button type="button" class="btn btn--primary btn--full" disabled>已抄到紙上，準備關螢幕</button>';
      return;
    }

    listEl.innerHTML = todayTasks
      .map(function (task) {
        var meta = STATUS_META[task.status] || STATUS_META.todo;
        var doneClass = task.status === 'done' ? ' is-done' : '';
        return (
          '<li class="paper-list-item' +
          doneClass +
          '">' +
          '<span class="paper-bullet" aria-hidden="true">' +
          escapeHtml(meta.glyph) +
          '</span>' +
          '<span class="paper-text">' +
          escapeHtml(task.title) +
          '</span>' +
          '</li>'
        );
      })
      .join('');

    if (synced) {
      var timeNote = state.paperSync.syncedAt
        ? '已於 ' + escapeHtml(state.paperSync.syncedAt) + ' 確認抄錄'
        : '今日已確認抄錄';
      controlsEl.innerHTML =
        '<div class="sync-confirmation" role="status">' +
        '<div>今日任務已抄錄完成，可以安心關掉螢幕，去享受紙筆與專注時光。</div>' +
        '<div class="sync-confirmation-meta">' +
        '<span>' +
        timeNote +
        '</span>' +
        '<button type="button" class="btn btn--ghost" data-action="reset-paper-sync">取消標記</button>' +
        '</div>' +
        '</div>';
    } else {
      controlsEl.innerHTML =
        '<button type="button" class="btn btn--primary btn--full" data-action="confirm-paper-sync">已抄到紙上，準備關螢幕</button>';
    }
  }

  function renderRpg(state, ui) {
    var questListEl = document.getElementById('rpg-quest-list');
    var expBarEl = document.getElementById('exp-bar');
    var expCounterEl = document.getElementById('exp-counter');
    var cyclesBadgeEl = document.getElementById('rpg-cycles-badge');
    var historyEl = document.getElementById('reward-history-text');
    var rewardInputEl = document.getElementById('reward-input');
    var readyAreaEl = document.getElementById('reward-ready-area');
    var feedbackEl = document.getElementById('reward-feedback');

    if (
      !questListEl ||
      !expBarEl ||
      !expCounterEl ||
      !cyclesBadgeEl ||
      !historyEl ||
      !rewardInputEl ||
      !readyAreaEl ||
      !feedbackEl
    ) {
      return;
    }

    var todayTasks = Store.getTodayTasks();
    var rpg = state.rpg;

    cyclesBadgeEl.textContent = '累計達成 ' + rpg.completedCycles + ' 次';
    historyEl.textContent = '歷史集滿：' + rpg.completedCycles + ' 次';
    expCounterEl.textContent = rpg.exp + ' / ' + rpg.maxExp;

    if (document.activeElement !== rewardInputEl) {
      rewardInputEl.value = rpg.rewardText;
    }

    if (todayTasks.length === 0) {
      questListEl.innerHTML =
        '<li class="empty-note">尚未選出今日核心任務。選出後可於完成時來此打勾累積 EXP。</li>';
    } else {
      questListEl.innerHTML = todayTasks
        .map(function (task) {
          var isDone = task.status === 'done';
          var earnedThisCycle = task.creditedCycle !== null;
          var tagText = earnedThisCycle
            ? '已計入'
            : isDone
            ? '已完成'
            : '+1 EXP';
          var tagClass = earnedThisCycle ? ' is-earned' : '';

          return (
            '<li class="rpg-quest-item' +
            (isDone ? ' is-done' : '') +
            '">' +
            '<button type="button" class="rpg-check-btn" data-action="toggle-rpg-done" data-id="' +
            escapeHtml(task.id) +
            '" aria-pressed="' +
            (isDone ? 'true' : 'false') +
            '">' +
            '<span class="rpg-box" aria-hidden="true">' +
            (isDone ? '[×]' : '[ ]') +
            '</span>' +
            '<span class="rpg-quest-title">' +
            escapeHtml(task.title) +
            '</span>' +
            '</button>' +
            '<span class="rpg-exp-tag' +
            tagClass +
            '">' +
            tagText +
            '</span>' +
            '</li>'
          );
        })
        .join('');
    }

    var cellsHtml = '';
    for (var i = 0; i < rpg.maxExp; i += 1) {
      cellsHtml +=
        '<div class="exp-cell' +
        (i < rpg.exp ? ' is-filled' : '') +
        '" aria-hidden="true"></div>';
    }
    expBarEl.innerHTML = cellsHtml;
    expBarEl.setAttribute('aria-valuenow', String(rpg.exp));

    readyAreaEl.hidden = rpg.exp < rpg.maxExp;

    if (ui.rewardFeedback) {
      feedbackEl.textContent = ui.rewardFeedback;
      feedbackEl.hidden = false;
    } else {
      feedbackEl.textContent = '';
      feedbackEl.hidden = true;
    }
  }

  function renderBackupStatus(ui) {
    var statusEl = document.getElementById('backup-status');
    if (!statusEl) return;

    if (ui.backupMessage) {
      statusEl.textContent = ' · ' + ui.backupMessage;
      statusEl.classList.toggle('is-error', Boolean(ui.backupIsError));
    } else {
      statusEl.textContent = '';
      statusEl.classList.remove('is-error');
    }
  }

  function renderAll(state, ui) {
    renderHeaderDate();
    renderFutureLog(state, ui);
    renderWeeklyPool(state, ui);
    renderPaperSync(state);
    renderRpg(state, ui);
    renderBackupStatus(ui);
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Render = {
    renderAll: renderAll
  };
})(window);
