(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var Store = global.PaperBujo.Store;
  var Render = global.PaperBujo.Render;

  var uiState = {
    editingFutureId: null,
    confirmDeleteId: null,
    poolHint: '',
    bufferFeedback: '',
    deselectedBufferDates: {},
    rewardFeedback: '',
    backupMessage: '',
    backupIsError: false
  };

  var hintTimer = null;
  var bufferTimer = null;
  var backupTimer = null;
  var rewardTimer = null;

  function render() {
    Render.renderAll(Store.getState(), uiState);
  }

  function setPoolHint(message) {
    uiState.poolHint = message;
    render();
    if (hintTimer) clearTimeout(hintTimer);
    if (message) {
      hintTimer = setTimeout(function () {
        uiState.poolHint = '';
        render();
      }, 3600);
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
      }, 4500);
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

  function setRewardFeedback(message) {
    uiState.rewardFeedback = message;
    render();
    if (rewardTimer) clearTimeout(rewardTimer);
    if (message) {
      rewardTimer = setTimeout(function () {
        uiState.rewardFeedback = '';
        render();
      }, 5000);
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

  function getSelectedPendingDates() {
    var visible = Store.getVisibleBufferRows();
    return visible.rows
      .filter(function (row) {
        return (
          row.hasContent &&
          !row.isTransferred &&
          !uiState.deselectedBufferDates[row.date]
        );
      })
      .map(function (row) {
        return row.date;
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

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var result = Store.addPoolTask(titleInput.value);
      if (result.ok) {
        titleInput.value = '';
        uiState.confirmDeleteId = null;
        titleInput.focus();
      }
    });
  }

  function initBufferControls() {
    var rangeButtons = document.querySelectorAll('[data-buffer-range]');
    var backfillForm = document.getElementById('buffer-backfill-form');
    var backfillDateInput = document.getElementById('buffer-backfill-date');
    var hideCheck = document.getElementById('buffer-hide-transferred');
    var copyBtn = document.getElementById('buffer-copy-btn');
    var markBtn = document.getElementById('buffer-mark-transferred-btn');

    // Default backfill date to yesterday for quick catch-up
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

    backfillForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var result = Store.backfillBufferDate(backfillDateInput.value);
      if (result.ok) {
        delete uiState.deselectedBufferDates[result.date];
        setBufferFeedback(
          result.existed
            ? '日期 ' + result.date + ' 已存在於列表中，可直接補寫紀錄。'
            : '已新增補填日期 ' + result.date + '，可補記核心項目與備註。'
        );
      } else if (result.error) {
        setBufferFeedback(result.error);
      }
    });

    hideCheck.addEventListener('change', function () {
      Store.toggleHideTransferred();
    });

    copyBtn.addEventListener('click', function () {
      var selected = getSelectedPendingDates();
      var built = Store.buildPendingTransferText(
        selected.length > 0 ? selected : null
      );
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

    markBtn.addEventListener('click', function () {
      var selected = getSelectedPendingDates();
      if (selected.length === 0) {
        setBufferFeedback('請先勾選至少一筆待轉移日期。');
        return;
      }
      var result = Store.markBufferDatesTransferred(selected);
      if (result.ok) {
        selected.forEach(function (dateISO) {
          delete uiState.deselectedBufferDates[dateISO];
        });
        setBufferFeedback(
          '已將 ' + result.count + ' 天紀錄標記為「已轉移至紙本」。'
        );
      }
    });
  }

  function initRpgControls() {
    var rewardInput = document.getElementById('reward-input');
    var claimBtn = document.getElementById('claim-reward-btn');

    rewardInput.addEventListener('input', function () {
      Store.updateRewardText(rewardInput.value);
    });

    claimBtn.addEventListener('click', function () {
      var result = Store.claimReward();
      if (result.ok) {
        var suffix = result.rewardText ? '：「' + result.rewardText + '」' : '';
        setRewardFeedback(
          '已領取獎勵' +
            suffix +
            '，EXP 條已重置。累計達成 ' +
            result.completedCycles +
            ' 次。'
        );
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
        uiState.deselectedBufferDates = {};
        Store.replaceState(result.state);
        setBackupMessage('已成功匯入 JSON 備份資料', false);
      });
    });
  }

  function initDelegatedEvents() {
    document.addEventListener('click', function (event) {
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
        action !== 'confirm-delete-pool'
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

        case 'cycle-pool-status':
          Store.cyclePoolStatus(id);
          break;

        case 'toggle-today': {
          var pickResult = Store.toggleTodayPick(id);
          if (!pickResult.ok && pickResult.message) {
            setPoolHint(pickResult.message);
          } else {
            uiState.poolHint = '';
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

        case 'clear-today-picks':
          Store.clearTodaySelection();
          break;

        case 'import-today-to-buffer': {
          var imported = Store.importTodayCoreToBuffer(dateISO);
          if (imported.ok && imported.added > 0) {
            delete uiState.deselectedBufferDates[dateISO];
            setBufferFeedback('已帶入 ' + imported.added + ' 件今日核心任務。');
          } else {
            setBufferFeedback('今日核心任務皆已在暫存清單中。');
          }
          break;
        }

        case 'cycle-buffer-item':
          Store.cycleBufferItemStatus(dateISO, id);
          break;

        case 'delete-buffer-item':
          Store.deleteBufferItem(dateISO, id);
          break;

        case 'set-buffer-pending':
          delete uiState.deselectedBufferDates[dateISO];
          Store.setBufferDateTransferStatus(dateISO, 'pending');
          break;

        case 'confirm-paper-sync':
          Store.confirmPaperSync();
          break;

        case 'reset-paper-sync':
          Store.resetPaperSync();
          break;

        case 'toggle-rpg-done':
          Store.toggleRpgTaskDone(id);
          break;

        default:
          break;
      }
    });

    document.addEventListener('change', function (event) {
      var target = event.target;
      if (!target || !target.getAttribute) return;
      var action = target.getAttribute('data-action');
      var dateISO = target.getAttribute('data-date');

      if (action === 'toggle-buffer-select' && dateISO) {
        if (target.checked) {
          delete uiState.deselectedBufferDates[dateISO];
        } else {
          uiState.deselectedBufferDates[dateISO] = true;
        }
        render();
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
      if (
        event.key === 'Escape' &&
        (uiState.editingFutureId || uiState.confirmDeleteId)
      ) {
        uiState.editingFutureId = null;
        uiState.confirmDeleteId = null;
        render();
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
          delete uiState.deselectedBufferDates[dateISO];
          titleInput.value = '';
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
    initFutureForm();
    initPoolForm();
    initBufferControls();
    initRpgControls();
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
