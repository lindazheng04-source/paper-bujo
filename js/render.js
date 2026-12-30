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
      label: '已完成（點擊切換為移轉並回退分數）',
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

  function formatDotDate(iso) {
    return String(iso || '').replace(/-/g, '.');
  }

  function renderHeader(state, ui) {
    var display = Store.formatDisplayDate(new Date());
    var headerEl = document.getElementById('today-date');
    if (headerEl) headerEl.textContent = display;

    var toggleBtn = document.getElementById('settings-toggle-btn');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', ui.settingsOpen ? 'true' : 'false');
    }

    var statusBar = document.getElementById('header-status-bar');
    var levelBadge = document.getElementById('header-level-badge');
    var expTrack = document.getElementById('header-exp-bar');
    var expFill = document.getElementById('header-exp-fill');
    var expValue = document.getElementById('header-exp-value');
    var pointsValue = document.getElementById('header-points-value');
    if (
      !statusBar ||
      !levelBadge ||
      !expTrack ||
      !expFill ||
      !expValue ||
      !pointsValue
    ) {
      return;
    }

    var progress = Store.getExpProgress();
    var points = state.stats.points;

    levelBadge.textContent = 'Lv.' + progress.level;
    expFill.style.width = progress.percent + '%';
    expTrack.setAttribute('aria-valuemax', String(progress.expNeeded));
    expTrack.setAttribute('aria-valuenow', String(progress.exp));
    expValue.textContent =
      progress.exp + ' / ' + progress.expNeeded + ' (' + progress.percent + '%)';

    pointsValue.textContent = points + ' pt';
    pointsValue.classList.toggle('is-negative', points < 0);
    statusBar.classList.toggle('is-negative', points < 0);
  }

  function renderSettingsPanel(state, ui) {
    var panel = document.getElementById('settings-panel');
    if (!panel) return;

    panel.hidden = !ui.settingsOpen;
    if (!ui.settingsOpen) return;

    var settings = state.settings;
    var defaultPtsEl = document.getElementById('setting-default-task-pts');
    var checkInPtsEl = document.getElementById('setting-checkin-pts');
    var pointRateEl = document.getElementById('setting-point-rate');
    var multEasyEl = document.getElementById('setting-mult-easy');
    var multNormalEl = document.getElementById('setting-mult-normal');
    var multHardEl = document.getElementById('setting-mult-hard');
    var previewEl = document.getElementById('setting-level-preview');
    var catListEl = document.getElementById('setting-categories-list');
    var feedbackEl = document.getElementById('settings-feedback');

    if (defaultPtsEl && document.activeElement !== defaultPtsEl) {
      defaultPtsEl.value = String(settings.defaultTaskPoints);
    }
    if (checkInPtsEl && document.activeElement !== checkInPtsEl) {
      checkInPtsEl.value = String(settings.checkInPoints);
    }
    if (pointRateEl && document.activeElement !== pointRateEl) {
      pointRateEl.value = String(settings.pointRate);
    }
    if (multEasyEl && document.activeElement !== multEasyEl) {
      multEasyEl.value = String(settings.difficultyMultipliers.easy);
    }
    if (multNormalEl && document.activeElement !== multNormalEl) {
      multNormalEl.value = String(settings.difficultyMultipliers.normal);
    }
    if (multHardEl && document.activeElement !== multHardEl) {
      multHardEl.value = String(settings.difficultyMultipliers.hard);
    }

    document.querySelectorAll('[data-setting-overdue]').forEach(function (btn) {
      btn.classList.toggle(
        'is-active',
        btn.getAttribute('data-setting-overdue') === settings.overduePenaltyMode
      );
    });

    document
      .querySelectorAll('[data-setting-difficulty]')
      .forEach(function (btn) {
        btn.classList.toggle(
          'is-active',
          btn.getAttribute('data-setting-difficulty') === settings.difficulty
        );
      });

    if (previewEl) {
      var meta = Store.getLevelMeta();
      if (meta.sampleCount > 0) {
        previewEl.textContent =
          '試算：依你近 ' +
          meta.sampleCount +
          ' 筆任務平均 ' +
          meta.avgDisplay +
          ' pt × ' +
          meta.multiplier +
          ' = 需 ' +
          meta.expNeeded +
          ' EXP 升級';
      } else {
        previewEl.textContent =
          '試算：目前尚無含分值待辦，依預設 ' +
          meta.avgDisplay +
          ' pt × ' +
          meta.multiplier +
          ' = 需 ' +
          meta.expNeeded +
          ' EXP 升級';
      }
    }

    if (catListEl) {
      var canDelete = settings.rewardCategories.length > 1;
      catListEl.innerHTML = settings.rewardCategories
        .map(function (cat) {
          var isConfirming = ui.confirmDeleteId === 'cat:' + cat.id;
          var delBtn = canDelete
            ? isConfirming
              ? '<button type="button" class="btn btn--ghost btn--confirm-delete" data-action="confirm-delete-category" data-id="' +
                escapeHtml(cat.id) +
                '">確認刪除</button>'
              : '<button type="button" class="btn btn--ghost btn--ghost-danger" data-action="ask-delete-category" data-id="' +
                escapeHtml(cat.id) +
                '">刪除</button>'
            : '';

          return (
            '<li class="category-manage-item">' +
            '<input class="field-input" type="text" data-action="rename-category" data-id="' +
            escapeHtml(cat.id) +
            '" value="' +
            escapeHtml(cat.name) +
            '" maxlength="40" aria-label="重新命名分類 ' +
            escapeHtml(cat.name) +
            '">' +
            delBtn +
            '</li>'
          );
        })
        .join('');
    }

    if (feedbackEl) {
      feedbackEl.textContent = ui.settingsFeedback || '';
      feedbackEl.classList.toggle('is-warn', Boolean(ui.settingsFeedbackIsWarn));
    }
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
          escapeHtml(formatDotDate(item.date)) +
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
    var pointsInput = document.getElementById('pool-points-input');
    if (!listEl || !countEl || !hintEl || !footerEl) return;

    if (pointsInput && !ui.poolPointsTouched && document.activeElement !== pointsInput) {
      pointsInput.value = String(state.settings.defaultTaskPoints);
    }

    var tasks = state.weeklyPool;
    var today = Store.getTodayISO();
    var openCount = tasks.filter(function (t) {
      return t.status === 'todo';
    }).length;
    var doneCount = tasks.filter(function (t) {
      return t.status === 'done';
    }).length;

    countEl.textContent = openCount + ' 件待辦';
    hintEl.textContent = ui.poolHint || '';
    hintEl.classList.toggle('is-warn', Boolean(ui.poolHintIsWarn));

    if (tasks.length === 0) {
      listEl.innerHTML =
        '<li class="empty-note">待辦池目前是空的，把這週要處理的事放進來，有死線的可自動加減分。</li>';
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

        var pills = [];
        if (task.deadline) {
          pills.push(
            '<span class="meta-pill">死線 ' +
              escapeHtml(formatDotDate(task.deadline)) +
              '</span>'
          );

          if (task.status === 'done') {
            if (task.scoredDelta > 0) {
              pills.push(
                '<span class="meta-pill meta-pill--gain">如期 +' +
                  task.scoredDelta +
                  ' pt</span>'
              );
            } else if (task.scoredDelta < 0) {
              pills.push(
                '<span class="meta-pill meta-pill--overdue">逾期 ' +
                  task.scoredDelta +
                  ' pt</span>'
              );
            } else if (task.isOverdue) {
              pills.push('<span class="meta-pill meta-pill--overdue">逾期</span>');
            }
          } else {
            if (task.pointsValue > 0) {
              pills.push(
                '<span class="meta-pill">' + task.pointsValue + ' pt</span>'
              );
            }
            if (task.deadline < today) {
              pills.push(
                '<span class="meta-pill meta-pill--overdue">已逾期</span>'
              );
            }
          }
        } else if (task.pointsValue > 0 && task.status !== 'done') {
          pills.push(
            '<span class="meta-pill">' + task.pointsValue + ' pt（未設死線）</span>'
          );
        }

        var submetaHtml =
          pills.length > 0
            ? '<div class="pool-submeta">' + pills.join('') + '</div>'
            : '';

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
          '<div class="pool-text-col">' +
          '<div class="pool-title ' +
          meta.titleClass +
          '">' +
          escapeHtml(task.title) +
          '</div>' +
          submetaHtml +
          '</div>' +
          '</div>' +
          '<div class="item-actions">' +
          deleteBtnHtml +
          '</div>' +
          '</div>' +
          '</li>'
        );
      })
      .join('');

    if (doneCount > 0) {
      footerEl.innerHTML =
        '<button type="button" class="btn btn--ghost" data-action="clear-completed-pool">清理已完成（' +
        doneCount +
        '）</button>';
      footerEl.hidden = false;
    } else {
      footerEl.innerHTML = '';
      footerEl.hidden = true;
    }
  }

  function renderTransferBuffer(state, ui) {
    var gridContainer = document.getElementById('habit-grid-container');
    var habitPtsHint = document.getElementById('habit-pts-hint');
    var pendingMeta = document.getElementById('pending-tasks-meta');
    var listEl = document.getElementById('buffer-list');
    var summaryEl = document.getElementById('buffer-summary');
    var copyBtn = document.getElementById('buffer-copy-btn');
    var transferBtn = document.getElementById('buffer-transfer-clear-btn');
    var feedbackEl = document.getElementById('buffer-feedback');
    var historyDetails = document.getElementById('transfer-history-details');
    var historySummary = document.getElementById('transfer-history-summary');
    var historyList = document.getElementById('transfer-history-list');
    var rangeBtns = document.querySelectorAll('[data-buffer-range]');

    if (
      !gridContainer ||
      !habitPtsHint ||
      !pendingMeta ||
      !listEl ||
      !summaryEl ||
      !copyBtn ||
      !transferBtn ||
      !feedbackEl ||
      !historyDetails ||
      !historySummary ||
      !historyList
    ) {
      return;
    }

    var buffer = state.checkInBuffer;
    var habits = state.habits;
    var gridDates = Store.getHabitGridDates();
    var counts = Store.getTransferSummaryCounts();

    rangeBtns.forEach(function (btn) {
      var val = Number(btn.getAttribute('data-buffer-range'));
      btn.classList.toggle('is-active', val === buffer.rangeDays);
    });

    habitPtsHint.textContent =
      state.settings.checkInPoints > 0
        ? '每格 +' + state.settings.checkInPoints + ' pt'
        : '打卡不計分';

    if (counts.hasAnythingToTransfer) {
      var metaParts = [];
      if (counts.habitCheckCount > 0) {
        metaParts.push('打卡 ' + counts.habitCheckCount + ' 格');
      }
      if (counts.pendingTaskCount > 0) {
        metaParts.push('待辦 ' + counts.pendingTaskCount + ' 件');
      }
      summaryEl.textContent =
        metaParts.length > 0 ? metaParts.join(' · ') : '待轉移';
    } else {
      summaryEl.textContent = '尚無待轉移';
    }

    /* Sub-area 1: Habit Tracker Grid */
    if (habits.length === 0) {
      gridContainer.innerHTML =
        '<div class="empty-note">尚未建立固定習慣，在下方輸入習慣名稱（例如：練字、讀日文、運動）即可建立打卡格子表。</div>';
    } else {
      var headerCols = gridDates
        .map(function (iso) {
          var col = Store.formatShortDateCol(iso);
          return (
            '<th scope="col" class="habit-col-date' +
            (col.isToday ? ' is-today' : '') +
            '" title="' +
            escapeHtml(col.md + ' 週' + col.weekday) +
            '">' +
            '<span class="habit-date-day">' +
            escapeHtml(col.day) +
            '</span>' +
            '<span class="habit-date-wd">' +
            escapeHtml(col.weekday) +
            '</span>' +
            '</th>'
          );
        })
        .join('');

      var bodyRows = habits
        .map(function (habit) {
          var isConfirming = ui.confirmDeleteId === 'habit:' + habit.id;
          var isManageOpen = ui.activeHabitManageId === habit.id || isConfirming;
          var delBtn = isConfirming
            ? '<button type="button" class="habit-inline-del btn--confirm-delete" data-action="confirm-delete-habit" data-id="' +
              escapeHtml(habit.id) +
              '" aria-label="確認刪除習慣 ' +
              escapeHtml(habit.title) +
              '">刪?</button>'
            : '<button type="button" class="habit-inline-del" data-action="ask-delete-habit" data-id="' +
              escapeHtml(habit.id) +
              '" title="刪除習慣" aria-label="刪除習慣 ' +
              escapeHtml(habit.title) +
              '">×</button>';

          var cellsHtml = gridDates
            .map(function (iso) {
              var col = Store.formatShortDateCol(iso);
              var checked = Store.isHabitChecked(habit.id, iso);
              return (
                '<td class="habit-cell-td' +
                (col.isToday ? ' is-today' : '') +
                '">' +
                '<button type="button" class="habit-cell-btn' +
                (checked ? ' is-checked' : '') +
                '" data-action="toggle-habit-cell" data-id="' +
                escapeHtml(habit.id) +
                '" data-date="' +
                escapeHtml(iso) +
                '" aria-pressed="' +
                (checked ? 'true' : 'false') +
                '" aria-label="' +
                escapeHtml(
                  habit.title + ' ' + col.md + (checked ? ' 已完成，點擊取消' : ' 未完成，點擊打卡')
                ) +
                '">×</button>' +
                '</td>'
              );
            })
            .join('');

          return (
            '<tr class="habit-row' +
            (isManageOpen ? ' is-manage-open' : '') +
            '">' +
            '<th scope="row" class="habit-col-name">' +
            '<div class="habit-name-wrap">' +
            '<button type="button" class="habit-name-btn" data-action="toggle-habit-manage" data-id="' +
            escapeHtml(habit.id) +
            '" title="點擊可顯示刪除按鈕">' +
            escapeHtml(habit.title) +
            '</button>' +
            delBtn +
            '</div>' +
            '</th>' +
            cellsHtml +
            '</tr>'
          );
        })
        .join('');

      gridContainer.innerHTML =
        '<table class="habit-table" aria-label="習慣打卡格子表">' +
        '<thead><tr><th scope="col" class="habit-col-name">習慣</th>' +
        headerCols +
        '</tr></thead>' +
        '<tbody>' +
        bodyRows +
        '</tbody></table>';
    }

    /* Sub-area 2: Pending Completed Tasks */
    var pendingEntries = Store.getPendingTaskEntries(false).reverse();
    pendingMeta.textContent = counts.pendingTaskCount + ' 件';

    if (pendingEntries.length === 0) {
      var lastNote =
        !counts.hasAnythingToTransfer && buffer.lastTransferredAt
          ? '（上次轉移：' + escapeHtml(buffer.lastTransferredAt) + '）'
          : '';
      listEl.innerHTML =
        '<li class="empty-note' +
        (!counts.hasAnythingToTransfer ? ' empty-note--serene' : '') +
        '">本週待辦池中打勾完成的事項會自動列於此處，等待一起抄上拍紙本。' +
        lastNote +
        '</li>';
    } else {
      listEl.innerHTML = pendingEntries
        .map(function (entry) {
          var itemsHtml = '';
          if (entry.items.length > 0) {
            itemsHtml =
              '<ul class="pending-items">' +
              entry.items
                .map(function (item) {
                  var meta = STATUS_META[item.status] || STATUS_META.done;
                  return (
                    '<li class="pending-item-row">' +
                    '<div class="pending-item-main">' +
                    '<span class="pending-glyph" aria-hidden="true">' +
                    escapeHtml(meta.glyph) +
                    '</span>' +
                    '<span class="pending-item-title">' +
                    escapeHtml(item.title) +
                    '</span>' +
                    '</div>' +
                    '<button type="button" class="btn btn--ghost" data-action="delete-buffer-item" data-date="' +
                    escapeHtml(entry.date) +
                    '" data-id="' +
                    escapeHtml(item.id) +
                    '" aria-label="從待轉移列表移除">移除</button>' +
                    '</li>'
                  );
                })
                .join('') +
              '</ul>';
          }

          var legacyNoteHtml = (entry.note || '').trim()
            ? '<p class="pending-legacy-note">備註：' +
              escapeHtml(entry.note.trim()) +
              '</p>'
            : '';

          return (
            '<li class="pending-date-group">' +
            '<div class="pending-date-title">' +
            escapeHtml(Store.formatISODisplayDate(entry.date)) +
            '</div>' +
            itemsHtml +
            legacyNoteHtml +
            '</li>'
          );
        })
        .join('');
    }

    /* Unified Transfer Actions */
    copyBtn.disabled = !counts.hasAnythingToTransfer;
    transferBtn.disabled = !counts.hasAnythingToTransfer;
    transferBtn.classList.toggle(
      'btn--confirm-action',
      Boolean(ui.confirmTransferClear && counts.hasAnythingToTransfer)
    );
    transferBtn.textContent =
      ui.confirmTransferClear && counts.hasAnythingToTransfer
        ? '再次點擊確認：轉移清空並重置打卡格'
        : '確認已抄至紙上（一鍵轉移並清空）';

    feedbackEl.textContent = ui.bufferFeedback || '';

    if (buffer.lastTransferredAt || buffer.history.length > 0) {
      historyDetails.hidden = false;
      var summaryParts = [];
      if (buffer.lastTransferredAt) {
        summaryParts.push('上次轉移：' + buffer.lastTransferredAt);
      }
      if (buffer.history.length > 0) {
        summaryParts.push('純文字歷史（' + buffer.history.length + ' 筆）');
      }
      historySummary.textContent = summaryParts.join(' · ');

      if (buffer.history.length === 0) {
        historyList.innerHTML =
          '<p class="empty-note">尚無純文字轉移紀錄。</p>';
      } else {
        historyList.innerHTML = buffer.history
          .map(function (rec) {
            return (
              '<div class="history-entry">' +
              '<div class="history-entry-meta">' +
              escapeHtml(rec.transferredAt) +
              ' · 共 ' +
              rec.itemCount +
              ' 筆</div>' +
              '<pre class="history-entry-text">' +
              escapeHtml(rec.text) +
              '</pre>' +
              '</div>'
            );
          })
          .join('');
      }
    } else {
      historyDetails.hidden = true;
    }
  }

  function renderRewardsAndLedger(state, ui) {
    var rateInput = document.getElementById('point-rate-input');
    var filterTabsEl = document.getElementById('reward-filter-tabs');
    var catSelectEl = document.getElementById('reward-category-select');
    var listEl = document.getElementById('reward-list');
    var feedbackEl = document.getElementById('reward-feedback');
    var amountInput = document.getElementById('reward-amount-input');
    var previewPts = document.getElementById('reward-preview-pts');
    var ledgerSummary = document.getElementById('ledger-summary');
    var ledgerList = document.getElementById('point-ledger-list');

    if (
      !rateInput ||
      !filterTabsEl ||
      !catSelectEl ||
      !listEl ||
      !feedbackEl ||
      !amountInput ||
      !previewPts ||
      !ledgerSummary ||
      !ledgerList
    ) {
      return;
    }

    var categories = state.settings.rewardCategories;

    if (document.activeElement !== rateInput) {
      rateInput.value = String(state.settings.pointRate);
    }

    // Ensure active filter & selected category exist
    var validCatIds = {};
    categories.forEach(function (c) {
      validCatIds[c.id] = true;
    });
    if (ui.rewardFilter !== 'all' && !validCatIds[ui.rewardFilter]) {
      ui.rewardFilter = 'all';
    }
    if (!validCatIds[ui.newRewardCategory]) {
      ui.newRewardCategory = categories[0].id;
    }

    filterTabsEl.innerHTML =
      '<button type="button" class="cat-tab' +
      (ui.rewardFilter === 'all' ? ' is-active' : '') +
      '" data-action="filter-reward-cat" data-cat="all">全部</button>' +
      categories
        .map(function (cat) {
          return (
            '<button type="button" class="cat-tab' +
            (ui.rewardFilter === cat.id ? ' is-active' : '') +
            '" data-action="filter-reward-cat" data-cat="' +
            escapeHtml(cat.id) +
            '">' +
            escapeHtml(cat.name) +
            '</button>'
          );
        })
        .join('');

    catSelectEl.innerHTML = categories
      .map(function (cat) {
        return (
          '<option value="' +
          escapeHtml(cat.id) +
          '"' +
          (ui.newRewardCategory === cat.id ? ' selected' : '') +
          '>' +
          escapeHtml(cat.name) +
          '</option>'
        );
      })
      .join('');

    var previewVal = Store.calcPointsFromAmount(amountInput.value || 0);
    previewPts.textContent = '= ' + previewVal + ' pt';

    feedbackEl.textContent = ui.rewardFeedback || '';
    feedbackEl.classList.toggle('is-warn', Boolean(ui.rewardFeedbackIsWarn));

    var filtered = state.rewardItems.filter(function (item) {
      if (ui.rewardFilter === 'all') return true;
      return item.category === ui.rewardFilter;
    });

    if (filtered.length === 0) {
      listEl.innerHTML =
        '<li class="empty-note">尚無兌換項目，可先放入想買的小物或放鬆活動，並設定金額。</li>';
    } else {
      listEl.innerHTML = filtered
        .map(function (item) {
          var catText = Store.getCategoryName(item.category);
          var isAltStyle = item.category === 'relax';
          var requiredPts = Store.calcPointsFromAmount(item.amount);
          var ptsLabel = item.redeemed
            ? '已扣 ' + item.redeemedPoints + ' pt'
            : '需 ' + requiredPts + ' pt';

          var isConfirming = ui.confirmDeleteId === 'reward:' + item.id;
          var deleteBtnHtml = isConfirming
            ? '<button type="button" class="btn btn--ghost btn--confirm-delete" data-action="confirm-delete-reward" data-id="' +
              escapeHtml(item.id) +
              '">確認刪除</button>'
            : '<button type="button" class="btn btn--ghost btn--ghost-danger" data-action="ask-delete-reward" data-id="' +
              escapeHtml(item.id) +
              '">刪除</button>';

          var redeemBtnHtml = item.redeemed
            ? '<button type="button" class="btn btn--ghost" data-action="toggle-redeem-reward" data-id="' +
              escapeHtml(item.id) +
              '">取消兌換</button>'
            : '<button type="button" class="btn btn--outline btn--compact" data-action="toggle-redeem-reward" data-id="' +
              escapeHtml(item.id) +
              '">兌換／使用</button>';

          return (
            '<li class="entry-item">' +
            '<div class="reward-row">' +
            '<div class="reward-row-top">' +
            '<div class="reward-title-group">' +
            '<span class="cat-pill' +
            (isAltStyle ? ' cat-pill--relax' : '') +
            '">' +
            escapeHtml(catText) +
            '</span>' +
            '<span class="reward-title' +
            (item.redeemed ? ' is-redeemed' : '') +
            '">' +
            escapeHtml(item.title) +
            '</span>' +
            '</div>' +
            '<span class="reward-pts-badge' +
            (item.redeemed ? ' is-redeemed' : '') +
            '">' +
            escapeHtml(ptsLabel) +
            '</span>' +
            '</div>' +
            '<div class="reward-row-bottom">' +
            '<label class="reward-amount-editor">' +
            '<span>金額</span>' +
            '<input class="field-input field-input--amount" type="number" min="0" max="999999" step="1" data-action="edit-reward-amount" data-id="' +
            escapeHtml(item.id) +
            '" value="' +
            escapeHtml(item.amount) +
            '" aria-label="調整 ' +
            escapeHtml(item.title) +
            ' 金額">' +
            '</label>' +
            '<div class="reward-controls">' +
            redeemBtnHtml +
            deleteBtnHtml +
            '</div>' +
            '</div>' +
            '</div>' +
            '</li>'
          );
        })
        .join('');
    }

    var logs = state.pointLogs;
    ledgerSummary.textContent = '近期積分收支紀錄（' + logs.length + ' 筆）';

    if (logs.length === 0) {
      ledgerList.innerHTML =
        '<li class="empty-note">尚無積分收支紀錄。完成待辦、打卡或兌換項目後將自動記帳。</li>';
    } else {
      ledgerList.innerHTML = logs
        .slice(0, 15)
        .map(function (log) {
          var isPos = log.delta > 0;
          var sign = isPos ? '+' : '';
          return (
            '<li class="ledger-item">' +
            '<div class="ledger-left">' +
            '<span class="ledger-date">' +
            escapeHtml(formatDotDate(log.date)) +
            '</span>' +
            '<span class="ledger-label">' +
            escapeHtml(log.label) +
            '</span>' +
            '</div>' +
            '<span class="ledger-delta ' +
            (isPos ? 'ledger-delta--pos' : 'ledger-delta--neg') +
            '">' +
            sign +
            log.delta +
            ' pt</span>' +
            '</li>'
          );
        })
        .join('');
    }
  }

  function renderBackupStatus(ui) {
    var statusEl = document.getElementById('backup-status');
    if (statusEl) {
      if (ui.backupMessage) {
        statusEl.textContent = ' · ' + ui.backupMessage;
        statusEl.classList.toggle('is-error', Boolean(ui.backupIsError));
      } else {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
    }

    var reminderEl = document.getElementById('backup-reminder');
    if (reminderEl) {
      var reminder = Store.getBackupReminderStatus();
      var baseText =
        reminder.daysSince === null
          ? '上次備份：尚未備份'
          : '上次備份：' + reminder.daysSince + ' 天前';
      var warnHtml = reminder.needsReminder
        ? '<span class="backup-reminder-warn">· 建議匯出 JSON 備份</span>'
        : '';
      reminderEl.innerHTML = '<span>' + escapeHtml(baseText) + '</span>' + warnHtml;
    }
  }

  function renderAll(state, ui) {
    renderHeader(state, ui);
    renderSettingsPanel(state, ui);
    renderFutureLog(state, ui);
    renderWeeklyPool(state, ui);
    renderTransferBuffer(state, ui);
    renderRewardsAndLedger(state, ui);
    renderBackupStatus(ui);
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Render = {
    renderAll: renderAll
  };
})(window);
