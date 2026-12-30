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
    var addTodayBtn = document.getElementById('buffer-add-today-btn');
    var pullOpenBtn = document.getElementById('buffer-pull-open-btn');
    var backfillForm = document.getElementById('buffer-backfill-form');
    var backfillDateInput = document.getElementById('buffer-backfill-date');
    var copyBtn = document.getElementById('buffer-copy-btn');
    var transferBtn = document.getElementById('buffer-transfer-clear-btn');

    var now = new Date();
    var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    backfillDateInput.value = Storage.getLocalDateISO(yesterday);
    backfillDateInput.max = Store.getTodayISO();

    rangeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var days = Number(btn.getAttribute('data-buffer-range'));
        Store.setBufferRangeDays(days);
      });
    });

    addTodayBtn.addEventListener('click', function () {
      uiState.confirmTransferClear = false;
      var res = Store.ensureBufferDate(Store.getTodayISO());
      if (res.ok) {
        setBufferFeedback('已開啟今日暫存卡片，可補記項目或備註。');
      }
    });

    pullOpenBtn.addEventListener('click', function () {
      uiState.confirmTransferClear = false;
      var res = Store.pullOpenTasksToTodayBuffer();
      if (!res.ok && res.message) {
        setBufferFeedback(res.message);
      } else if (res.added > 0) {
        setBufferFeedback('已帶入 ' + res.added + ' 件未完成待辦至今日暫存區。');
      } else {
        setBufferFeedback('未完成待辦皆已在今日暫存清單中。');
      }
    });

    backfillForm.addEventListener('submit', function (event) {
      event.preventDefault();
      uiState.confirmTransferClear = false;
      var res = Store.ensureBufferDate(backfillDateInput.value);
      if (res.ok) {
        setBufferFeedback(
          res.existed
            ? '日期 ' + res.date + ' 已在列表中，可直接補寫紀錄。'
            : '已新增補填日期 ' + res.date + '。'
        );
      } else if (res.error) {
        setBufferFeedback(res.error);
      }
    });

    copyBtn.addEventListener('click', function () {
      uiState.confirmTransferClear = false;
      var built = Store.buildPendingTransferText();
      if (!built.ok) {
        setBufferFeedback('目前沒有待轉移的紀錄可複製。');
        return;
      }
      copyTextOffline(built.text).then(function (ok) {
        if (ok) {
          setBufferFeedback(
            '已複製 ' +
              built.dayCount +
              ' 天待轉移文字（共 ' +
              built.itemCount +
              ' 筆項目），可對照手寫至拍紙本。'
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
          res.dayCount > 0
            ? '已將 ' +
                res.dayCount +
                ' 天（共 ' +
                res.itemCount +
                ' 筆）轉移並清空，已獲得的 EXP、等級與積分均完整保留。'
            : '已清空暫存列表，可安心關掉螢幕。'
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
        if (uiState.confirmDeleteId) {
          uiState.confirmDeleteId = null;
          render();
        }
        return;
      }

      var action = target.getAttribute('data-action');
      var id = target.getAttribute('data-id');
      var dateISO = target.getAttribute('data-date');

      if (
        action !== 'ask-delete-future' &&
        action !== 'confirm-delete-future' &&
        action !== 'ask-delete-pool' &&
        action !== 'confirm-delete-pool' &&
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

        case 'cycle-buffer-item': {
          var bufRes = Store.cycleBufferItemStatus(dateISO, id);
          if (bufRes.ok && bufRes.message) {
            setBufferFeedback(bufRes.message);
          }
          break;
        }

        case 'delete-buffer-item': {
          var delRes = Store.deleteBufferItem(dateISO, id);
          if (delRes.ok && delRes.message) {
            setBufferFeedback(delRes.message);
          }
          break;
        }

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

    document.addEventListener('input', function (event) {
      var target = event.target;
      if (!target || !target.getAttribute) return;
      if (target.getAttribute('data-action') === 'buffer-note') {
        var dateISO = target.getAttribute('data-date');
        Store.updateBufferNote(dateISO, target.value);
      }
    });

    document.addEventListener(
      'blur',
      function (event) {
        var target = event.target;
        if (!target || !target.getAttribute) return;
        if (target.getAttribute('data-action') === 'buffer-note') {
          render();
        }
      },
      true
    );

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (
          uiState.editingFutureId ||
          uiState.confirmDeleteId ||
          uiState.confirmTransferClear ||
          uiState.settingsOpen
        ) {
          uiState.editingFutureId = null;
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
        return;
      }

      var bufferAddForm = event.target.closest(
        'form[data-action="add-buffer-item"]'
      );
      if (bufferAddForm) {
        event.preventDefault();
        var dateISO = bufferAddForm.getAttribute('data-date');
        var titleInput = bufferAddForm.elements.title;
        if (!titleInput) return;
        var addRes = Store.addBufferItem(dateISO, titleInput.value, 'done');
        if (addRes.ok) {
          titleInput.value = '';
          if (addRes.message) {
            setBufferFeedback(addRes.message);
          }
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

  function init() {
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
