(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var Store = global.PaperBujo.Store;
  var Render = global.PaperBujo.Render;

  var uiState = {
    editingFutureId: null,
    confirmDeleteId: null,
    poolHint: '',
    rewardFeedback: '',
    backupMessage: '',
    backupIsError: false
  };

  var hintTimer = null;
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

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && (uiState.editingFutureId || uiState.confirmDeleteId)) {
        uiState.editingFutureId = null;
        uiState.confirmDeleteId = null;
        render();
      }
    });

    document.addEventListener('submit', function (event) {
      var form = event.target.closest('form[data-action="save-future-edit"]');
      if (!form) return;
      event.preventDefault();

      var id = form.getAttribute('data-id');
      var dateVal = form.elements.date ? form.elements.date.value : '';
      var titleVal = form.elements.title ? form.elements.title.value : '';
      var noteVal = form.elements.note ? form.elements.note.value : '';

      var result = Store.updateFutureItem(id, {
        date: dateVal,
        title: titleVal,
        note: noteVal
      });

      if (result.ok) {
        uiState.editingFutureId = null;
        render();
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
