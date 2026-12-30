(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var MAX_DAILY_PICKS = 5;
  var WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  var DATE_PATTERN = /^\d{4}-\d{2}(-\d{2})?$/;

  var state = Storage.load();
  var listeners = [];

  function sortFutureLog(list) {
    return list.slice().sort(function (a, b) {
      var keyA = a.date.length === 7 ? a.date + '-00' : a.date;
      var keyB = b.date.length === 7 ? b.date + '-00' : b.date;
      if (keyA !== keyB) {
        return keyA < keyB ? -1 : 1;
      }
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }

  state.futureLog = sortFutureLog(state.futureLog);

  function notify() {
    var snapshot = getState();
    listeners.forEach(function (fn) {
      fn(snapshot);
    });
  }

  function persistAndNotify() {
    Storage.save(state);
    notify();
  }

  function getState() {
    return state;
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function unsubscribe() {
      listeners = listeners.filter(function (item) {
        return item !== fn;
      });
    };
  }

  function getTodayISO() {
    return Storage.getLocalDateISO(new Date());
  }

  function formatDisplayDate(date) {
    var d = date || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    var weekday = WEEKDAYS[d.getDay()];
    return y + '.' + m + '.' + day + ' ' + weekday;
  }

  function formatTimeHHMM(date) {
    var d = date || new Date();
    return (
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }

  /* 1. Future Log */
  function addFutureItem(entry) {
    var date = Storage.normalizeDateInput(entry.date);
    var title = (entry.title || '').trim();
    var note = (entry.note || '').trim();

    if (!DATE_PATTERN.test(date) || !title) {
      return { ok: false, error: '請填寫正確的日期／月份與標題。' };
    }

    state.futureLog.push({
      id: Storage.generateId('fl'),
      date: date,
      title: title.slice(0, 120),
      note: note.slice(0, 200),
      createdAt: Date.now()
    });
    state.futureLog = sortFutureLog(state.futureLog);
    persistAndNotify();
    return { ok: true };
  }

  function updateFutureItem(id, updates) {
    var date = Storage.normalizeDateInput(updates.date);
    var title = (updates.title || '').trim();
    var note = (updates.note || '').trim();

    if (!DATE_PATTERN.test(date) || !title) {
      return { ok: false, error: '請填寫正確的日期／月份與標題。' };
    }

    var found = false;
    state.futureLog = state.futureLog.map(function (item) {
      if (item.id !== id) return item;
      found = true;
      return {
        id: item.id,
        date: date,
        title: title.slice(0, 120),
        note: note.slice(0, 200),
        createdAt: item.createdAt
      };
    });

    if (!found) return { ok: false };
    state.futureLog = sortFutureLog(state.futureLog);
    persistAndNotify();
    return { ok: true };
  }

  function deleteFutureItem(id) {
    state.futureLog = state.futureLog.filter(function (item) {
      return item.id !== id;
    });
    persistAndNotify();
  }

  /* EXP helper for Today tasks */
  function applyExpForDone(task) {
    if (!task.isToday) return;
    if (task.creditedCycle === null && state.rpg.exp < state.rpg.maxExp) {
      state.rpg.exp += 1;
      task.creditedCycle = state.rpg.completedCycles;
    }
  }

  function revertExpForUndone(task) {
    if (
      task.creditedCycle === state.rpg.completedCycles &&
      state.rpg.exp > 0
    ) {
      state.rpg.exp -= 1;
      task.creditedCycle = null;
    }
  }

  /* 2. Weekly Pool */
  function addPoolTask(title) {
    var cleanTitle = (title || '').trim();
    if (!cleanTitle) return { ok: false };

    state.weeklyPool.push({
      id: Storage.generateId('wp'),
      title: cleanTitle.slice(0, 140),
      status: 'todo',
      isToday: false,
      creditedCycle: null,
      createdAt: Date.now()
    });
    persistAndNotify();
    return { ok: true };
  }

  function cyclePoolStatus(id) {
    var task = state.weeklyPool.find(function (item) {
      return item.id === id;
    });
    if (!task) return;

    var prevStatus = task.status;
    if (prevStatus === 'todo') {
      task.status = 'done';
      applyExpForDone(task);
    } else if (prevStatus === 'done') {
      task.status = 'migrated';
      revertExpForUndone(task);
    } else {
      task.status = 'todo';
    }

    persistAndNotify();
  }

  function getTodayTasks() {
    return state.weeklyPool.filter(function (task) {
      return task.isToday;
    });
  }

  function toggleTodayPick(id) {
    var task = state.weeklyPool.find(function (item) {
      return item.id === id;
    });
    if (!task) return { ok: false };

    if (task.isToday) {
      task.isToday = false;
      state.paperSync.synced = false;
      persistAndNotify();
      return { ok: true, picked: false };
    }

    var currentTodayCount = getTodayTasks().length;
    if (currentTodayCount >= MAX_DAILY_PICKS) {
      return {
        ok: false,
        reason: 'limit',
        message: '今日已選滿 5 件核心任務，維持精簡最容易專注完成。'
      };
    }

    task.isToday = true;
    if (task.status === 'migrated') {
      task.status = 'todo';
    }
    state.paperSync.synced = false;
    persistAndNotify();
    return { ok: true, picked: true };
  }

  function deletePoolTask(id) {
    var target = state.weeklyPool.find(function (item) {
      return item.id === id;
    });
    if (!target) return;

    if (target.isToday) {
      state.paperSync.synced = false;
    }

    state.weeklyPool = state.weeklyPool.filter(function (item) {
      return item.id !== id;
    });
    persistAndNotify();
  }

  function clearCompletedPoolTasks() {
    var hadTodayCompleted = state.weeklyPool.some(function (t) {
      return t.status === 'done' && t.isToday;
    });
    state.weeklyPool = state.weeklyPool.filter(function (item) {
      return item.status !== 'done';
    });
    if (hadTodayCompleted) {
      state.paperSync.synced = false;
    }
    persistAndNotify();
  }

  function clearTodaySelection() {
    state.weeklyPool.forEach(function (item) {
      item.isToday = false;
    });
    state.paperSync = {
      date: getTodayISO(),
      synced: false,
      syncedAt: ''
    };
    persistAndNotify();
  }

  /* 3. Daily Paper-Sync */
  function isSyncedToday() {
    return Boolean(
      state.paperSync.synced && state.paperSync.date === getTodayISO()
    );
  }

  function confirmPaperSync() {
    if (getTodayTasks().length === 0) return { ok: false };
    state.paperSync = {
      date: getTodayISO(),
      synced: true,
      syncedAt: formatTimeHHMM(new Date())
    };
    persistAndNotify();
    return { ok: true };
  }

  function resetPaperSync() {
    state.paperSync = {
      date: getTodayISO(),
      synced: false,
      syncedAt: ''
    };
    persistAndNotify();
  }

  /* 4. Lightweight RPG & EXP */
  function toggleRpgTaskDone(id) {
    var task = state.weeklyPool.find(function (item) {
      return item.id === id && item.isToday;
    });
    if (!task) return;

    if (task.status !== 'done') {
      task.status = 'done';
      applyExpForDone(task);
    } else {
      task.status = 'todo';
      revertExpForUndone(task);
    }

    persistAndNotify();
  }

  function updateRewardText(text) {
    state.rpg.rewardText = String(text || '').slice(0, 120);
    Storage.save(state);
  }

  function claimReward() {
    if (state.rpg.exp < state.rpg.maxExp) {
      return { ok: false };
    }
    state.rpg.completedCycles += 1;
    state.rpg.exp = 0;
    persistAndNotify();
    return {
      ok: true,
      completedCycles: state.rpg.completedCycles,
      rewardText: state.rpg.rewardText.trim()
    };
  }

  /* Backup Restore */
  function replaceState(newState) {
    state = Storage.sanitizeState(newState);
    state.futureLog = sortFutureLog(state.futureLog);
    persistAndNotify();
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Store = {
    MAX_DAILY_PICKS: MAX_DAILY_PICKS,
    getState: getState,
    subscribe: subscribe,
    getTodayISO: getTodayISO,
    formatDisplayDate: formatDisplayDate,
    addFutureItem: addFutureItem,
    updateFutureItem: updateFutureItem,
    deleteFutureItem: deleteFutureItem,
    addPoolTask: addPoolTask,
    cyclePoolStatus: cyclePoolStatus,
    getTodayTasks: getTodayTasks,
    toggleTodayPick: toggleTodayPick,
    deletePoolTask: deletePoolTask,
    clearCompletedPoolTasks: clearCompletedPoolTasks,
    clearTodaySelection: clearTodaySelection,
    isSyncedToday: isSyncedToday,
    confirmPaperSync: confirmPaperSync,
    resetPaperSync: resetPaperSync,
    toggleRpgTaskDone: toggleRpgTaskDone,
    updateRewardText: updateRewardText,
    claimReward: claimReward,
    replaceState: replaceState
  };
})(window);
