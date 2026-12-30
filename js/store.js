(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var MAX_DAILY_PICKS = 5;
  var WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  var DATE_PATTERN = /^\d{4}-\d{2}(-\d{2})?$/;
  var FULL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  var STATUS_GLYPH = {
    todo: '•',
    done: '×',
    migrated: '>'
  };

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

  function sortBufferEntriesDesc(list) {
    return list.slice().sort(function (a, b) {
      if (a.date === b.date) return 0;
      return a.date > b.date ? -1 : 1;
    });
  }

  state.futureLog = sortFutureLog(state.futureLog);
  state.checkInBuffer.entries = sortBufferEntriesDesc(state.checkInBuffer.entries);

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

  function parseISODateLocal(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return new Date();
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function formatDisplayDate(date) {
    var d = date || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    var weekday = WEEKDAYS[d.getDay()];
    return y + '.' + m + '.' + day + ' ' + weekday;
  }

  function formatISODisplayDate(iso) {
    if (!FULL_DATE_PATTERN.test(iso)) return String(iso || '');
    return formatDisplayDate(parseISODateLocal(iso));
  }

  function formatTimeHHMM(date) {
    var d = date || new Date();
    return (
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }

  function formatTimestamp(date) {
    var d = date || new Date();
    return Storage.getLocalDateISO(d) + ' ' + formatTimeHHMM(d);
  }

  function getRecentDatesISO(days) {
    var count = days === 7 ? 7 : 3;
    var dates = [];
    var now = new Date();
    for (var i = 0; i < count; i += 1) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      dates.push(Storage.getLocalDateISO(d));
    }
    return dates;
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

  /* Check-in Buffer internal helpers */
  function findBufferEntryByDate(dateISO) {
    return state.checkInBuffer.entries.find(function (entry) {
      return entry.date === dateISO;
    });
  }

  function ensureBufferEntry(dateISO) {
    var cleanDate = Storage.normalizeDateInput(dateISO);
    if (!FULL_DATE_PATTERN.test(cleanDate)) return null;

    var existing = findBufferEntryByDate(cleanDate);
    if (existing) return existing;

    var created = {
      id: Storage.generateId('cb'),
      date: cleanDate,
      items: [],
      note: '',
      transferStatus: 'pending',
      transferredAt: ''
    };
    state.checkInBuffer.entries.push(created);
    state.checkInBuffer.entries = sortBufferEntriesDesc(state.checkInBuffer.entries);
    return created;
  }

  function syncTaskToTodayBuffer(task) {
    if (!task || !task.isToday) return;
    var today = getTodayISO();
    var entry = ensureBufferEntry(today);
    if (!entry) return;

    var existingItem = entry.items.find(function (item) {
      return item.sourceTaskId === task.id;
    });

    if (existingItem) {
      existingItem.title = task.title;
      existingItem.status = task.status;
    } else {
      entry.items.push({
        id: Storage.generateId('cbi'),
        sourceTaskId: task.id,
        title: task.title,
        status: task.status
      });
    }

    // Any new check-in update marks the day's record pending transfer
    entry.transferStatus = 'pending';
    entry.transferredAt = '';
  }

  /* EXP helpers for Today tasks (strictly independent of transferStatus) */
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

  function markPaperPending() {
    state.paperSync.transferStatus = 'pending';
    state.paperSync.synced = false;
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

    if (task.isToday) {
      syncTaskToTodayBuffer(task);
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
      markPaperPending();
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
    markPaperPending();
    persistAndNotify();
    return { ok: true, picked: true };
  }

  function deletePoolTask(id) {
    var target = state.weeklyPool.find(function (item) {
      return item.id === id;
    });
    if (!target) return;

    if (target.isToday) {
      markPaperPending();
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
      markPaperPending();
    }
    persistAndNotify();
  }

  function clearTodaySelection() {
    state.weeklyPool.forEach(function (item) {
      item.isToday = false;
    });
    state.paperSync = {
      date: '',
      synced: false,
      syncedAt: '',
      transferStatus: 'pending',
      transferredAt: ''
    };
    persistAndNotify();
  }

  /* 3. Multi-day Check-in Buffer (Batch Transfer) */
  function setBufferRangeDays(days) {
    state.checkInBuffer.rangeDays = days === 7 ? 7 : 3;
    persistAndNotify();
  }

  function toggleHideTransferred() {
    state.checkInBuffer.hideTransferred = !state.checkInBuffer.hideTransferred;
    persistAndNotify();
  }

  function backfillBufferDate(dateRaw) {
    var cleanDate = Storage.normalizeDateInput(dateRaw);
    if (!FULL_DATE_PATTERN.test(cleanDate)) {
      return { ok: false, error: '請選擇有效的日期。' };
    }

    var existed = Boolean(findBufferEntryByDate(cleanDate));
    ensureBufferEntry(cleanDate);
    persistAndNotify();
    return { ok: true, date: cleanDate, existed: existed };
  }

  function addBufferItem(dateISO, title, status) {
    var cleanTitle = (title || '').trim();
    if (!cleanTitle) return { ok: false };

    var entry = ensureBufferEntry(dateISO);
    if (!entry) return { ok: false };

    var safeStatus =
      status === 'todo' || status === 'migrated' ? status : 'done';
    entry.items.push({
      id: Storage.generateId('cbi'),
      sourceTaskId: null,
      title: cleanTitle.slice(0, 140),
      status: safeStatus
    });
    entry.transferStatus = 'pending';
    entry.transferredAt = '';
    persistAndNotify();
    return { ok: true };
  }

  function importTodayCoreToBuffer(dateISO) {
    var todayTasks = getTodayTasks();
    if (todayTasks.length === 0) {
      return { ok: false, message: '目前尚未選出今日核心任務。' };
    }

    var entry = ensureBufferEntry(dateISO);
    if (!entry) return { ok: false };

    var added = 0;
    todayTasks.forEach(function (task) {
      var exists = entry.items.some(function (item) {
        return (
          item.sourceTaskId === task.id ||
          (item.sourceTaskId === null && item.title === task.title)
        );
      });
      if (!exists) {
        entry.items.push({
          id: Storage.generateId('cbi'),
          sourceTaskId: task.id,
          title: task.title,
          status: task.status
        });
        added += 1;
      }
    });

    if (added > 0) {
      entry.transferStatus = 'pending';
      entry.transferredAt = '';
      persistAndNotify();
    }
    return { ok: true, added: added };
  }

  function cycleBufferItemStatus(dateISO, itemId) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return;
    var item = entry.items.find(function (i) {
      return i.id === itemId;
    });
    if (!item) return;

    if (item.status === 'done') {
      item.status = 'todo';
    } else if (item.status === 'todo') {
      item.status = 'migrated';
    } else {
      item.status = 'done';
    }

    persistAndNotify();
  }

  function deleteBufferItem(dateISO, itemId) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return;
    entry.items = entry.items.filter(function (i) {
      return i.id !== itemId;
    });
    persistAndNotify();
  }

  function updateBufferNote(dateISO, noteText) {
    var cleanNote = String(noteText || '').slice(0, 200);
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) {
      if (!cleanNote.trim()) return;
      entry = ensureBufferEntry(dateISO);
      if (!entry) return;
    }
    entry.note = cleanNote;
    Storage.save(state);
  }

  function hasEntryContent(entry) {
    if (!entry) return false;
    return entry.items.length > 0 || Boolean((entry.note || '').trim());
  }

  function markBufferDatesTransferred(dates) {
    if (!Array.isArray(dates) || dates.length === 0) {
      return { ok: false, count: 0 };
    }

    var ts = formatTimestamp(new Date());
    var count = 0;
    dates.forEach(function (dateISO) {
      var entry = findBufferEntryByDate(dateISO);
      if (entry && hasEntryContent(entry) && entry.transferStatus !== 'transferred') {
        entry.transferStatus = 'transferred';
        entry.transferredAt = ts;
        count += 1;
      }
    });

    if (count > 0) {
      persistAndNotify();
    }
    return { ok: count > 0, count: count };
  }

  function setBufferDateTransferStatus(dateISO, transferStatus) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return;

    if (transferStatus === 'transferred') {
      entry.transferStatus = 'transferred';
      entry.transferredAt = formatTimestamp(new Date());
    } else {
      entry.transferStatus = 'pending';
      entry.transferredAt = '';
    }
    persistAndNotify();
  }

  function getVisibleBufferRows() {
    var rangeDates = getRecentDatesISO(state.checkInBuffer.rangeDays);
    var dateSet = {};
    rangeDates.forEach(function (d) {
      dateSet[d] = true;
    });

    // Always include backfilled dates that exist in stored entries
    state.checkInBuffer.entries.forEach(function (entry) {
      dateSet[entry.date] = true;
    });

    var allDates = Object.keys(dateSet).sort().reverse();
    var hiddenTransferredCount = 0;
    var rows = [];

    allDates.forEach(function (dateISO) {
      var entry = findBufferEntryByDate(dateISO) || {
        id: null,
        date: dateISO,
        items: [],
        note: '',
        transferStatus: 'pending',
        transferredAt: ''
      };
      var hasContent = hasEntryContent(entry);
      var isTransferred = hasContent && entry.transferStatus === 'transferred';

      if (state.checkInBuffer.hideTransferred && isTransferred) {
        hiddenTransferredCount += 1;
        return;
      }

      rows.push({
        date: dateISO,
        entry: entry,
        hasContent: hasContent,
        isTransferred: isTransferred,
        isToday: dateISO === getTodayISO(),
        isBackfilled: rangeDates.indexOf(dateISO) === -1
      });
    });

    return {
      rows: rows,
      hiddenTransferredCount: hiddenTransferredCount
    };
  }

  function buildPendingTransferText(selectedDates) {
    var filterSet =
      Array.isArray(selectedDates) && selectedDates.length > 0
        ? selectedDates.reduce(function (acc, d) {
            acc[d] = true;
            return acc;
          }, {})
        : null;

    var pendingEntries = state.checkInBuffer.entries
      .filter(function (entry) {
        if (!hasEntryContent(entry)) return false;
        if (entry.transferStatus === 'transferred') return false;
        if (filterSet && !filterSet[entry.date]) return false;
        return true;
      })
      .slice()
      .sort(function (a, b) {
        // Chronological order (oldest -> newest) for natural writing in a notebook
        return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      });

    if (pendingEntries.length === 0) {
      return { ok: false, text: '', dayCount: 0, itemCount: 0 };
    }

    var totalItems = 0;
    var blocks = pendingEntries.map(function (entry) {
      var lines = [formatISODisplayDate(entry.date)];
      entry.items.forEach(function (item) {
        var glyph = STATUS_GLYPH[item.status] || '•';
        lines.push(glyph + ' ' + item.title);
        totalItems += 1;
      });
      var trimmedNote = (entry.note || '').trim();
      if (trimmedNote) {
        lines.push('備註：' + trimmedNote);
      }
      return lines.join('\n');
    });

    return {
      ok: true,
      text: blocks.join('\n\n'),
      dayCount: pendingEntries.length,
      itemCount: totalItems
    };
  }

  /* 4. Daily Paper-Sync (No forced next-day reset; persists transfer status) */
  function isPaperTransferred() {
    return state.paperSync.transferStatus === 'transferred';
  }

  function confirmPaperSync() {
    if (getTodayTasks().length === 0) return { ok: false };
    var now = new Date();
    var today = getTodayISO();
    state.paperSync = {
      date: today,
      synced: true,
      syncedAt: formatTimeHHMM(now),
      transferStatus: 'transferred',
      transferredAt: formatTimestamp(now)
    };
    persistAndNotify();
    return { ok: true };
  }

  function resetPaperSync() {
    state.paperSync = {
      date: state.paperSync.date || '',
      synced: false,
      syncedAt: '',
      transferStatus: 'pending',
      transferredAt: ''
    };
    persistAndNotify();
  }

  /* 5. Lightweight RPG & EXP */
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

    syncTaskToTodayBuffer(task);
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
    state.checkInBuffer.entries = sortBufferEntriesDesc(state.checkInBuffer.entries);
    persistAndNotify();
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Store = {
    MAX_DAILY_PICKS: MAX_DAILY_PICKS,
    getState: getState,
    subscribe: subscribe,
    getTodayISO: getTodayISO,
    formatDisplayDate: formatDisplayDate,
    formatISODisplayDate: formatISODisplayDate,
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
    setBufferRangeDays: setBufferRangeDays,
    toggleHideTransferred: toggleHideTransferred,
    backfillBufferDate: backfillBufferDate,
    addBufferItem: addBufferItem,
    importTodayCoreToBuffer: importTodayCoreToBuffer,
    cycleBufferItemStatus: cycleBufferItemStatus,
    deleteBufferItem: deleteBufferItem,
    updateBufferNote: updateBufferNote,
    markBufferDatesTransferred: markBufferDatesTransferred,
    setBufferDateTransferStatus: setBufferDateTransferStatus,
    getVisibleBufferRows: getVisibleBufferRows,
    buildPendingTransferText: buildPendingTransferText,
    isPaperTransferred: isPaperTransferred,
    confirmPaperSync: confirmPaperSync,
    resetPaperSync: resetPaperSync,
    toggleRpgTaskDone: toggleRpgTaskDone,
    updateRewardText: updateRewardText,
    claimReward: claimReward,
    replaceState: replaceState
  };
})(window);
