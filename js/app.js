(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var Store = global.PaperBujo.Store;
  var Render = global.PaperBujo.Render;

  var uiState = {
    settingsOpen: false,
    settingsFeedback: '',
    settingsFeedbackIsWarn: false,
    editingFutureId: null,
    activeHabitManageId: null,
    confirmDeleteId: null,
    confirmTransferClear: false,
    poolPointsTouched: false,
    poolHint: '',
    poolHintIsWarn: false,
    bufferFeedback: '',
    rewardFilter: 'all',
    newRewardCategory: 'shop',
    rewardFeedback: '',
    rewardFeedbackIsWarn: false,
    backupMessage: '',
    backupIsError: false
  };

  var settingsTimer = null;
  var poolTimer = null;
  var bufferTimer = null;
  var rewardTimer = null;
  var backupTimer = null;

  function render() {
    Render.renderAll(Store.getState(), uiState);
  }

  function setSettingsFeedback(message, isWarn) {
    uiState.settingsFeedback = message;
    uiState.settingsFeedbackIsWarn = Boolean(isWarn);
    render();
    if (settingsTimer) clearTimeout(settingsTimer);
    if (message) {
      settingsTimer = setTimeout(function () {
        uiState.settingsFeedback = '';
        uiState.settingsFeedbackIsWarn = false;
        render();
      }, 4000);
    }
  }

  function setPoolHint(message, isWarn) {
    uiState.poolHint = message;
    uiState.poolHintIsWarn = Boolean(isWarn);
    render();
    if (poolTimer) clearTimeout(poolTimer);
    if (message) {
      poolTimer = setTimeout(function () {
        uiState.poolHint = '';
        uiState.poolHintIsWarn = false;
        render();
      }, 4200);
    }
  }

  function setBufferFeedback(message) {
    uiState.bufferFeedback = message;
    render();
    if (bufferTimer) clearTimeout(bufferTimer);
    if (message) {
      bufferTimer = setTimeout(function () {
        uiState.bufferFeedback = '';
        render();
      }, 4800);
    }
  }

  function setRewardFeedback(message, isWarn) {
    uiState.rewardFeedback = message;
    uiState.rewardFeedbackIsWarn = Boolean(isWarn);
    render();
    if (rewardTimer) clearTimeout(rewardTimer);
    if (message) {
      rewardTimer = setTimeout(function () {
        uiState.rewardFeedback = '';
        uiState.rewardFeedbackIsWarn = false;
        render();
      }, 4800);
    }
  }

  function setBackupMessage(message, isError) {
    uiState.backupMessage = message;
    uiState.backupIsError = Boolean(isError);
    render();
    if (backupTimer) clearTimeout(backupTimer);
    if (message) {
      backupTimer = setTimeout(function () {
        uiState.backupMessage = '';
        uiState.backupIsError = false;
        render();
      }, 4500);
    }
  }

  function fallbackCopyText(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (err) {
      return false;
    }
  }

  function copyTextOffline(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopyText(text);
        }
      );
    }
    return Promise.resolve(fallbackCopyText(text));
  }

  function initSettingsControls() {
    var toggleBtn = document.getElementById('settings-toggle-btn');
    var closeBtn = document.getElementById('settings-close-btn');
    var defaultTaskPts = document.getElementById('setting-default-task-pts');
    var checkInPts = document.getElementById('setting-checkin-pts');
    var pointRate = document.getElementById('setting-point-rate');
    var multEasy = document.getElementById('setting-mult-easy');
    var multNormal = document.getElementById('setting-mult-normal');
    var multHard = document.getElementById('setting-mult-hard');
    var addCatForm = document.getElementById('setting-add-category-form');
    var newCatInput = document.getElementById('setting-new-category-input');

    toggleBtn.addEventListener('click', function () {
      uiState.settingsOpen = !uiState.settingsOpen;
      render();
    });

    closeBtn.addEventListener('click', function () {
      uiState.settingsOpen = false;
      render();
    });

    defaultTaskPts.addEventListener('change', function () {
      uiState.poolPointsTouched = false;
      Store.updateSettings({ defaultTaskPoints: defaultTaskPts.value });
      setSettingsFeedback('已更新預設待辦分值。', false);
    });

    checkInPts.addEventListener('change', function () {
      Store.updateSettings({ checkInPoints: checkInPts.value });
      var val = Store.getState().settings.checkInPoints;
      setSettingsFeedback(
        val === 0
          ? '已關閉打卡給分。'
          : '已更新打卡暫存分值為 +' + val + ' pt。',
        false
      );
    });

    pointRate.addEventListener('change', function () {
      Store.updateSettings({ pointRate: pointRate.value });
      setSettingsFeedback(
        '已更新兌換比例：1 金額 = ' + Store.getState().settings.pointRate + ' pt。',
        false
      );
    });

    document.querySelectorAll('[data-setting-overdue]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.updateSettings({
          overduePenaltyMode: btn.getAttribute('data-setting-overdue')
        });
      });
    });

    document
      .querySelectorAll('[data-setting-difficulty]')
      .forEach(function (btn) {
        btn.addEventListener('click', function () {
          Store.updateSettings({
            difficulty: btn.getAttribute('data-setting-difficulty')
          });
        });
      });

    [
      { el: multEasy, key: 'easy' },
      { el: multNormal, key: 'normal' },
      { el: multHard, key: 'hard' }
    ].forEach(function (pair) {
      pair.el.addEventListener('change', function () {
        Store.updateSettings({
          multiplierKey: pair.key,
          multiplierValue: pair.el.value
        });
      });
    });

    addCatForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var res = Store.addRewardCategory(newCatInput.value);
      if (res.ok) {
        newCatInput.value = '';
        setSettingsFeedback('已新增分類「' + res.category.name + '」。', false);
        newCatInput.focus();
      } else if (res.error) {
        setSettingsFeedback(res.error, true);
      }
    });
  }

  function initFutureForm() {
    var form = document.getElementById('future-form');
    var dateInput = document.getElementById('future-date-input');
    var titleInput = document.getElementById('future-title-input');
    var noteInput = document.getElementById('future-note-input');
    var modeButtons = document.querySelectorAll('[data-date-mode]');

    dateInput.value = Store.getTodayISO();

    modeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-date-mode');
        modeButtons.forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        var today = Store.getTodayISO();
        if (mode === 'month') {
          dateInput.type = 'month';
          dateInput.placeholder = 'YYYY-MM';
          dateInput.value = today.slice(0, 7);
        } else {
          dateInput.type = 'date';
          dateInput.placeholder = 'YYYY-MM-DD';
          dateInput.value = today;
        }
      });
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var result = Store.addFutureItem({
        date: dateInput.value,
        title: titleInput.value,
        note: noteInput.value
      });
      if (result.ok) {
        titleInput.value = '';
        noteInput.value = '';
        uiState.confirmDeleteId = null;
        titleInput.focus();
      }
    });
  }

  function initPoolForm() {
    var form = document.getElementById('pool-form');
    var titleInput = document.getElementById('pool-title-input');
    var deadlineInput = document.getElementById('pool-deadline-input');
    var pointsInput = document.getElementById('pool-points-input');

    pointsInput.addEventListener('input', function () {
      uiState.poolPointsTouched = true;
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var result = Store.addPoolTask({
        title: titleInput.value,
        deadline: deadlineInput.value,
        pointsValue: pointsInput.value
      });
      if (result.ok) {
        titleInput.value = '';
        deadlineInput.value = '';
        uiState.poolPointsTouched = false;
        pointsInput.value = String(Store.getState().settings.defaultTaskPoints);
        uiState.confirmDeleteId = null;
        titleInput.focus();
      }
    });
  }

  function initTransferControls() {
    var rangeButtons = document.querySelectorAll('[data-buffer-range]');
    var habitForm = document.getElementById('habit-add-form');
    var habitInput = document.getElementById('habit-title-input');
    var copyBtn = document.getElementById('buffer-copy-btn');
    var transferBtn = document.getElementById('buffer-transfer-clear-btn');

    rangeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var days = Number(btn.getAttribute('data-buffer-range'));
        Store.setBufferRangeDays(days);
      });
    });

    habitForm.addEventListener('submit', function (event) {
      event.preventDefault();
      uiState.confirmTransferClear = false;
      var res = Store.addHabit(habitInput.value);
      if (res.ok) {
        habitInput.value = '';
        habitInput.focus();
      } else if (res.error) {
        setBufferFeedback(res.error);
      }
    });

    copyBtn.addEventListener('click', function () {
      uiState.confirmTransferClear = false;
      var built = Store.buildCombinedTransferText(false);
      if (!built.ok) {
        setBufferFeedback('目前沒有習慣打卡或待轉移事項可複製。');
        return;
      }
      copyTextOffline(built.text).then(function (ok) {
        if (ok) {
          var parts = [];
          if (built.habitCheckCount > 0) {
            parts.push('習慣打卡 ' + built.habitCheckCount + ' 格');
          }
          if (built.taskCount > 0) {
            parts.push('已完成事項 ' + built.taskCount + ' 件');
          }
          setBufferFeedback(
            '已複製待轉移文字（' + parts.join('、') + '），可對照手寫至拍紙本。'
          );
        } else {
          setBufferFeedback('瀏覽器不支援自動複製，請手動選取內容。');
        }
      });
    });

    transferBtn.addEventListener('click', function () {
      if (!uiState.confirmTransferClear) {
        uiState.confirmTransferClear = true;
        render();
        return;
      }
      uiState.confirmTransferClear = false;
      var res = Store.confirmTransferAndClear();
      if (res.ok) {
        setBufferFeedback(
          '已轉移並清空待辦、重置打卡格（固定習慣與已獲得的等級、EXP、積分均完整保留）。'
        );
      }
    });
  }

  function initRewardControls() {
    var rateInput = document.getElementById('point-rate-input');
    var catSelect = document.getElementById('reward-category-select');
    var form = document.getElementById('reward-form');
    var titleInput = document.getElementById('reward-title-input');
    var amountInput = document.getElementById('reward-amount-input');
    var previewPts = document.getElementById('reward-preview-pts');

    rateInput.addEventListener('change', function () {
      var res = Store.setPointRate(rateInput.value);
      if (!res.ok) {
        rateInput.value = String(Store.getState().settings.pointRate);
      } else {
        setRewardFeedback(
          '已更新換算比例：1 金額 = ' + Store.getState().settings.pointRate + ' pt',
          false
        );
      }
    });

    catSelect.addEventListener('change', function () {
      uiState.newRewardCategory = catSelect.value;
    });

    amountInput.addEventListener('input', function () {
      previewPts.textContent =
        '= ' + Store.calcPointsFromAmount(amountInput.value || 0) + ' pt';
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var res = Store.addRewardItem({
        category: catSelect.value || uiState.newRewardCategory,
        title: titleInput.value,
        amount: amountInput.value
      });
      if (res.ok) {
        titleInput.value = '';
        amountInput.value = '';
        previewPts.textContent = '= 0 pt';
        uiState.confirmDeleteId = null;
        titleInput.focus();
      }
    });
  }

  function initBackupControls() {
    var exportBtn = document.getElementById('export-json-btn');
    var importBtn = document.getElementById('import-json-btn');
    var importInput = document.getElementById('import-json-input');

    exportBtn.addEventListener('click', function () {
      Store.recordBackupExported();
      var filename = Storage.exportBackup(Store.getState());
      setBackupMessage('已匯出備份 ' + filename, false);
    });

    importBtn.addEventListener('click', function () {
      importInput.value = '';
      importInput.click();
    });

    importInput.addEventListener('change', function () {
      var file = importInput.files && importInput.files[0];
      if (!file) return;

      Storage.parseBackupFile(file).then(function (result) {
        if (!result.ok) {
          setBackupMessage(result.error, true);
          return;
        }
        uiState.editingFutureId = null;
        uiState.confirmDeleteId = null;
        uiState.confirmTransferClear = false;
        uiState.poolPointsTouched = false;
        Store.replaceState(result.state);
        setBackupMessage('已成功匯入 JSON 備份資料', false);
      });
    });
  }

  function initDelegatedEvents() {
    document.addEventListener('click', function (event) {
      if (
        uiState.confirmTransferClear &&
        !event.target.closest('#buffer-transfer-clear-btn')
      ) {
        uiState.confirmTransferClear = false;
        render();
      }

      var target = event.target.closest('[data-action]');
      if (!target) {
        if (uiState.confirmDeleteId || uiState.activeHabitManageId) {
          uiState.confirmDeleteId = null;
          uiState.activeHabitManageId = null;
          render();
        }
        return;
      }

      var action = target.getAttribute('data-action');
      var id = target.getAttribute('data-id');
      var dateISO = target.getAttribute('data-date');

      if (
        action !== 'toggle-habit-manage' &&
        action !== 'ask-delete-habit' &&
        action !== 'confirm-delete-habit'
      ) {
        uiState.activeHabitManageId = null;
      }

      if (
        action !== 'ask-delete-future' &&
        action !== 'confirm-delete-future' &&
        action !== 'ask-delete-pool' &&
        action !== 'confirm-delete-pool' &&
        action !== 'ask-delete-habit' &&
        action !== 'confirm-delete-habit' &&
        action !== 'ask-delete-reward' &&
        action !== 'confirm-delete-reward' &&
        action !== 'ask-delete-category' &&
        action !== 'confirm-delete-category'
      ) {
        uiState.confirmDeleteId = null;
      }

      switch (action) {
        case 'start-future-edit':
          uiState.editingFutureId = id;
          render();
          break;

        case 'cancel-future-edit':
          uiState.editingFutureId = null;
          render();
          break;

        case 'ask-delete-future':
          uiState.confirmDeleteId = 'future:' + id;
          render();
          break;

        case 'confirm-delete-future':
          uiState.confirmDeleteId = null;
          if (uiState.editingFutureId === id) {
            uiState.editingFutureId = null;
          }
          Store.deleteFutureItem(id);
          break;

        case 'cycle-pool-status': {
          var res = Store.cyclePoolStatus(id);
          if (res.ok && res.message) {
            setPoolHint(res.message, res.message.indexOf('逾期') !== -1);
          }
          break;
        }

        case 'ask-delete-pool':
          uiState.confirmDeleteId = 'pool:' + id;
          render();
          break;

        case 'confirm-delete-pool':
          uiState.confirmDeleteId = null;
          Store.deletePoolTask(id);
          break;

        case 'clear-completed-pool':
          Store.clearCompletedPoolTasks();
          break;

        case 'toggle-habit-manage':
          uiState.activeHabitManageId =
            uiState.activeHabitManageId === id ? null : id;
          render();
          break;

        case 'toggle-habit-cell': {
          var hbRes = Store.toggleHabitCell(id, dateISO);
          if (hbRes.ok && hbRes.message) {
            setBufferFeedback(hbRes.message);
          }
          break;
        }

        case 'ask-delete-habit':
          uiState.activeHabitManageId = id;
          uiState.confirmDeleteId = 'habit:' + id;
          render();
          break;

        case 'confirm-delete-habit':
          uiState.activeHabitManageId = null;
          uiState.confirmDeleteId = null;
          Store.deleteHabit(id);
          break;

        case 'delete-buffer-item':
          Store.deleteBufferItem(dateISO, id);
          break;

        case 'filter-reward-cat':
          uiState.rewardFilter = target.getAttribute('data-cat') || 'all';
          render();
          break;

        case 'toggle-redeem-reward': {
          var redeemRes = Store.toggleRedeemRewardItem(id);
          if (redeemRes.ok) {
            if (redeemRes.redeemed) {
              var msg = '已兌換並扣除 ' + redeemRes.cost + ' pt';
              if (redeemRes.negativeBalance) {
                msg += '（目前積分為負值，提醒留意額度）';
              }
              setRewardFeedback(msg, redeemRes.negativeBalance);
            } else {
              setRewardFeedback(
                '已取消兌換並退回 ' + redeemRes.refund + ' pt',
                false
              );
            }
          }
          break;
        }

        case 'ask-delete-reward':
          uiState.confirmDeleteId = 'reward:' + id;
          render();
          break;

        case 'confirm-delete-reward':
          uiState.confirmDeleteId = null;
          Store.deleteRewardItem(id);
          break;

        case 'ask-delete-category':
          uiState.confirmDeleteId = 'cat:' + id;
          render();
          break;

        case 'confirm-delete-category': {
          uiState.confirmDeleteId = null;
          var delCatRes = Store.deleteRewardCategory(id);
          if (delCatRes.ok) {
            setSettingsFeedback('已刪除分類，原屬項目已移至預設分類。', false);
          } else if (delCatRes.error) {
            setSettingsFeedback(delCatRes.error, true);
          }
          break;
        }

        default:
          break;
      }
    });

    document.addEventListener('change', function (event) {
      var target = event.target;
      if (!target || !target.getAttribute) return;
      var action = target.getAttribute('data-action');
      var id = target.getAttribute('data-id');

      if (action === 'edit-reward-amount') {
        var res = Store.updateRewardItemAmount(id, target.value);
        if (res.ok && res.delta !== 0) {
          var sign = res.delta > 0 ? '+' : '';
          var msg = '金額已更新，積分差額調整 ' + sign + res.delta + ' pt';
          if (res.negativeBalance) {
            msg += '（目前積分為負值）';
          }
          setRewardFeedback(msg, res.negativeBalance || res.delta < 0);
        } else {
          render();
        }
      } else if (action === 'rename-category') {
        var renameRes = Store.renameRewardCategory(id, target.value);
        if (renameRes.ok) {
          setSettingsFeedback('已更新分類名稱。', false);
        } else if (renameRes.error) {
          setSettingsFeedback(renameRes.error, true);
          render();
        }
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (
          uiState.editingFutureId ||
          uiState.activeHabitManageId ||
          uiState.confirmDeleteId ||
          uiState.confirmTransferClear ||
          uiState.settingsOpen
        ) {
          uiState.editingFutureId = null;
          uiState.activeHabitManageId = null;
          uiState.confirmDeleteId = null;
          uiState.confirmTransferClear = false;
          uiState.settingsOpen = false;
          render();
        }
      }
    });

    document.addEventListener('submit', function (event) {
      var futureEditForm = event.target.closest(
        'form[data-action="save-future-edit"]'
      );
      if (futureEditForm) {
        event.preventDefault();
        var id = futureEditForm.getAttribute('data-id');
        var dateVal = futureEditForm.elements.date
          ? futureEditForm.elements.date.value
          : '';
        var titleVal = futureEditForm.elements.title
          ? futureEditForm.elements.title.value
          : '';
        var noteVal = futureEditForm.elements.note
          ? futureEditForm.elements.note.value
          : '';

        var result = Store.updateFutureItem(id, {
          date: dateVal,
          title: titleVal,
          note: noteVal
        });

        if (result.ok) {
          uiState.editingFutureId = null;
          render();
        }
      }
    });
  }

  function registerOfflineCache() {
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function initThemeControl() {
    var THEME_KEY = 'bujo_theme_mode';
    var MODES = ['auto', 'dark', 'light'];
    var LABELS = { auto: '自動', dark: '黑夜', light: '白天' };
    var ICONS = {
      auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none"/></svg>',
      light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/></svg>',
      dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 14.8A8.2 8.2 0 1 1 9.2 3.8a6.5 6.5 0 0 0 11 11z"/></svg>'
    };
    var mq = global.matchMedia ? global.matchMedia('(prefers-color-scheme: dark)') : null;
    var btn = document.getElementById('theme-toggle-btn');
    var iconEl = document.getElementById('theme-btn-icon');
    var labelEl = document.getElementById('theme-btn-label');

    function getMode() {
      try {
        var saved = global.localStorage.getItem(THEME_KEY);
        return MODES.indexOf(saved) !== -1 ? saved : 'auto';
      } catch (e) {
        return 'auto';
      }
    }

    function apply(mode) {
      var dark = mode === 'dark' || (mode === 'auto' && Boolean(mq && mq.matches));
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', dark ? '#1E1D1B' : '#F7F4EF');
      if (iconEl) iconEl.innerHTML = ICONS[mode] || ICONS.auto;
      if (labelEl) labelEl.textContent = LABELS[mode] || LABELS.auto;
      if (btn) {
        var label = '顯示主題：' + (LABELS[mode] || LABELS.auto);
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
    }

    apply(getMode());

    if (btn) {
      btn.addEventListener('click', function () {
        var cur = getMode();
        var next = MODES[(MODES.indexOf(cur) + 1) % MODES.length];
        try {
          global.localStorage.setItem(THEME_KEY, next);
        } catch (e) {}
        apply(next);
      });
    }

    if (mq) {
      var onChange = function () {
        if (getMode() === 'auto') apply('auto');
      };
      if (mq.addEventListener) {
        mq.addEventListener('change', onChange);
      } else if (mq.addListener) {
        mq.addListener(onChange);
      }
    }
  }

  function init() {
    initThemeControl();
    Store.subscribe(render);
    initSettingsControls();
    initFutureForm();
    initPoolForm();
    initTransferControls();
    initRewardControls();
    initBackupControls();
    initDelegatedEvents();
    registerOfflineCache();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
