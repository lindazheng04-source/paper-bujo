(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
  var WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  var WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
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

  function formatShortDateCol(iso) {
    var d = parseISODateLocal(iso);
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var dayNum = String(d.getDate());
    var dayPad = dayNum.padStart(2, '0');
    return {
      day: dayNum,
      md: m + '/' + dayPad,
      weekday: WEEKDAYS_SHORT[d.getDay()],
      isToday: iso === getTodayISO()
    };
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

  function getHabitGridDates() {
    var count = state.checkInBuffer.rangeDays === 7 ? 7 : 3;
    var now = new Date();
    var dates = [];
    for (var i = count - 1; i >= 0; i -= 1) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      dates.push(Storage.getLocalDateISO(d));
    }
    return dates;
  }

  /* Dynamic Level & EXP Engine */
  function getLevelMeta() {
    var scoredTasks = state.weeklyPool
      .filter(function (t) {
        return Number(t.pointsValue) > 0;
      })
      .slice()
      .sort(function (a, b) {
        return (b.createdAt || 0) - (a.createdAt || 0);
      })
      .slice(0, 10);

    var sampleCount = scoredTasks.length;
    var avgTaskPoints;
    var usedFallback = false;

    if (sampleCount > 0) {
      var sum = scoredTasks.reduce(function (acc, t) {
        return acc + Number(t.pointsValue);
      }, 0);
      avgTaskPoints = sum / sampleCount;
    } else {
      usedFallback = true;
      avgTaskPoints =
        state.settings.defaultTaskPoints > 0
          ? state.settings.defaultTaskPoints
          : Storage.DEFAULT_TASK_POINTS;
    }

    var diff = state.settings.difficulty || 'normal';
    var multMap = state.settings.difficultyMultipliers || {
      easy: 3,
      normal: 5,
      hard: 8
    };
    var multiplier = Number(multMap[diff]) || 5;
    var expNeeded = Math.max(1, Math.round(avgTaskPoints * multiplier));
    var avgDisplay = Math.round(avgTaskPoints * 10) / 10;

    return {
      sampleCount: sampleCount,
      usedFallback: usedFallback,
      avgTaskPoints: avgTaskPoints,
      avgDisplay: avgDisplay,
      difficulty: diff,
      multiplier: multiplier,
      expNeeded: expNeeded
    };
  }

  function normalizeLevelExp() {
    var meta = getLevelMeta();
    var threshold = meta.expNeeded;

    if (!Number.isFinite(state.stats.level) || state.stats.level < 1) {
      state.stats.level = 1;
    }
    if (!Number.isFinite(state.stats.exp)) {
      state.stats.exp = 0;
    }

    while (state.stats.exp >= threshold) {
      state.stats.exp -= threshold;
      state.stats.level += 1;
    }

    while (state.stats.exp < 0) {
      if (state.stats.level > 1) {
        state.stats.level -= 1;
        state.stats.exp += threshold;
      } else {
        state.stats.exp = 0;
        break;
      }
    }
  }

  function applyExpDelta(delta) {
    if (!delta || !Number.isFinite(delta)) return;
    state.stats.exp += Math.round(delta);
    normalizeLevelExp();
  }

  function getExpProgress() {
    normalizeLevelExp();
    var meta = getLevelMeta();
    var current = Math.max(0, state.stats.exp);
    var needed = meta.expNeeded;
    var ratio = Math.min(1, current / needed);
    var percent = Math.min(100, Math.round(ratio * 100));

    return {
      level: state.stats.level,
      exp: current,
      expNeeded: needed,
      ratio: ratio,
      percent: percent,
      meta: meta
    };
  }

  normalizeLevelExp();

  function addPointLog(label, delta) {
    if (!delta || delta === 0) return;
    state.pointLogs.unshift({
      id: Storage.generateId('pl'),
      date: getTodayISO(),
      label: String(label || '').slice(0, 160),
      delta: Math.round(delta)
    });
    if (state.pointLogs.length > Storage.MAX_LOGS) {
      state.pointLogs = state.pointLogs.slice(0, Storage.MAX_LOGS);
    }
  }

  function calcPointsFromAmount(amount, rate) {
    var a = Number(amount);
    var r = Number(rate !== undefined ? rate : state.settings.pointRate);
    if (!Number.isFinite(a) || a < 0) return 0;
    if (!Number.isFinite(r) || r <= 0) r = 1;
    return Math.max(0, Math.round(a * r));
  }

  function getCategoryName(categoryId) {
    var found = state.settings.rewardCategories.find(function (c) {
      return c.id === categoryId;
    });
    return found ? found.name : '未分類';
  }

  /* Settings Mutations */
  function updateSettings(partial) {
    if (!partial || typeof partial !== 'object') return { ok: false };

    if (partial.defaultTaskPoints !== undefined) {
      var dtp = Number(partial.defaultTaskPoints);
      if (Number.isFinite(dtp) && dtp >= 0) {
        state.settings.defaultTaskPoints = Math.min(9999, Math.round(dtp));
      }
    }

    if (
      partial.overduePenaltyMode === 'full' ||
      partial.overduePenaltyMode === 'half' ||
      partial.overduePenaltyMode === 'none'
    ) {
      state.settings.overduePenaltyMode = partial.overduePenaltyMode;
    }

    if (partial.checkInPoints !== undefined) {
      var cp = Number(partial.checkInPoints);
      if (Number.isFinite(cp) && cp >= 0) {
        state.settings.checkInPoints = Math.min(9999, Math.round(cp));
      }
    }

    if (
      partial.difficulty === 'easy' ||
      partial.difficulty === 'normal' ||
      partial.difficulty === 'hard'
    ) {
      state.settings.difficulty = partial.difficulty;
    }

    if (partial.multiplierKey && partial.multiplierValue !== undefined) {
      var mk = partial.multiplierKey;
      var mv = Number(partial.multiplierValue);
      if (
        (mk === 'easy' || mk === 'normal' || mk === 'hard') &&
        Number.isFinite(mv) &&
        mv >= 1
      ) {
        state.settings.difficultyMultipliers[mk] = Math.min(
          50,
          Math.round(mv * 10) / 10
        );
      }
    }

    if (partial.pointRate !== undefined) {
      var pr = Number(partial.pointRate);
      if (Number.isFinite(pr) && pr > 0) {
        var roundedRate = Math.round(pr * 100) / 100;
        state.settings.pointRate = roundedRate;
        state.stats.pointRate = roundedRate;
      }
    }

    normalizeLevelExp();
    persistAndNotify();
    return { ok: true };
  }

  function addRewardCategory(name) {
    var clean = String(name || '').trim().slice(0, 40);
    if (!clean) return { ok: false, error: '請輸入分類名稱。' };
    var duplicate = state.settings.rewardCategories.some(function (c) {
      return c.name === clean;
    });
    if (duplicate) return { ok: false, error: '已存在相同名稱的分類。' };

    var created = {
      id: Storage.generateId('cat'),
      name: clean
    };
    state.settings.rewardCategories.push(created);
    persistAndNotify();
    return { ok: true, category: created };
  }

  function renameRewardCategory(id, newName) {
    var clean = String(newName || '').trim().slice(0, 40);
    if (!clean) return { ok: false, error: '分類名稱不可為空。' };
    var target = state.settings.rewardCategories.find(function (c) {
      return c.id === id;
    });
    if (!target) return { ok: false };

    target.name = clean;
    persistAndNotify();
    return { ok: true };
  }

  function deleteRewardCategory(id) {
    if (state.settings.rewardCategories.length <= 1) {
      return { ok: false, error: '至少須保留 1 個兌換分類。' };
    }
    var remaining = state.settings.rewardCategories.filter(function (c) {
      return c.id !== id;
    });
    if (remaining.length === state.settings.rewardCategories.length) {
      return { ok: false };
    }
    var fallbackId = remaining[0].id;
    state.settings.rewardCategories = remaining;
    state.rewardItems.forEach(function (item) {
      if (item.category === id) {
        item.category = fallbackId;
      }
    });
    persistAndNotify();
    return { ok: true, fallbackId: fallbackId };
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

  /* Pending Completed Tasks Buffer helpers */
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

  function hasEntryContent(entry) {
    if (!entry) return false;
    return entry.items.length > 0 || Boolean((entry.note || '').trim());
  }

  function cleanupEmptyBufferEntries() {
    state.checkInBuffer.entries = state.checkInBuffer.entries.filter(
      hasEntryContent
    );
  }

  function syncCompletedTaskToBuffer(task) {
    if (!task) return;
    var today = getTodayISO();

    if (task.status === 'done') {
      var entry = ensureBufferEntry(today);
      if (!entry) return;
      var existing = entry.items.find(function (item) {
        return item.sourceTaskId === task.id;
      });
      if (existing) {
        existing.title = task.title;
        existing.status = 'done';
      } else {
        entry.items.push({
          id: Storage.generateId('cbi'),
          sourceTaskId: task.id,
          title: task.title,
          status: 'done',
          scoredDelta: 0
        });
      }
      entry.transferStatus = 'pending';
    } else {
      // Remove un-completed task from pending buffer cleanly
      state.checkInBuffer.entries.forEach(function (entry) {
        entry.items = entry.items.filter(function (item) {
          return item.sourceTaskId !== task.id;
        });
      });
      cleanupEmptyBufferEntries();
    }
  }

  function calcOverduePenalty(pointsValue) {
    var mode = state.settings.overduePenaltyMode;
    if (mode === 'none' || pointsValue <= 0) return 0;
    if (mode === 'half') return -Math.round(pointsValue / 2);
    return -pointsValue;
  }

  /* 2. Weekly Pool (Deadline EXP & Points Scoring) */
  function addPoolTask(payload) {
    var title = (payload.title || '').trim();
    if (!title) return { ok: false };

    var deadline = Storage.normalizeDateInput(payload.deadline);
    if (!FULL_DATE_PATTERN.test(deadline)) {
      deadline = '';
    }

    var rawPts = Number(payload.pointsValue);
    var pointsValue =
      Number.isFinite(rawPts) && rawPts >= 0
        ? Math.min(9999, Math.round(rawPts))
        : state.settings.defaultTaskPoints;

    state.weeklyPool.push({
      id: Storage.generateId('wp'),
      title: title.slice(0, 140),
      status: 'todo',
      deadline: deadline,
      pointsValue: pointsValue,
      completedDate: '',
      scoredDelta: 0,
      isOverdue: false,
      createdAt: Date.now()
    });
    normalizeLevelExp();
    persistAndNotify();
    return { ok: true };
  }

  function cyclePoolStatus(id) {
    var task = state.weeklyPool.find(function (item) {
      return item.id === id;
    });
    if (!task) return { ok: false };

    var today = getTodayISO();
    var prevStatus = task.status;
    var scoreFeedback = '';

    if (prevStatus === 'todo') {
      task.status = 'done';
      task.completedDate = today;

      if (task.deadline && task.pointsValue > 0 && task.scoredDelta === 0) {
        if (today <= task.deadline) {
          var gain = task.pointsValue;
          applyExpDelta(gain);
          state.stats.points += gain;
          task.scoredDelta = gain;
          task.isOverdue = false;
          addPointLog('如期完成：' + task.title, gain);
          scoreFeedback =
            '如期完成「' + task.title + '」：+' + gain + ' EXP / +' + gain + ' pt';
        } else {
          var penalty = calcOverduePenalty(task.pointsValue);
          task.isOverdue = true;
          if (penalty !== 0) {
            applyExpDelta(penalty);
            state.stats.points += penalty;
            task.scoredDelta = penalty;
            addPointLog('逾期完成：' + task.title, penalty);
            scoreFeedback =
              '逾期完成「' +
              task.title +
              '」：' +
              penalty +
              ' EXP / ' +
              penalty +
              ' pt';
          } else {
            task.scoredDelta = 0;
            scoreFeedback = '逾期完成「' + task.title + '」（已設定逾期不倒扣）';
          }
        }
      } else {
        task.isOverdue = Boolean(task.deadline && today > task.deadline);
      }

      syncCompletedTaskToBuffer(task);
    } else if (prevStatus === 'done') {
      task.status = 'migrated';
      if (task.scoredDelta !== 0) {
        var revert = -task.scoredDelta;
        applyExpDelta(revert);
        state.stats.points += revert;
        addPointLog('撤銷完成：' + task.title, revert);
        scoreFeedback =
          '已安全回退「' +
          task.title +
          '」：' +
          (revert > 0 ? '+' : '') +
          revert +
          ' pt';
        task.scoredDelta = 0;
      }
      task.completedDate = '';
      task.isOverdue = false;
      syncCompletedTaskToBuffer(task);
    } else {
      task.status = 'todo';
    }

    persistAndNotify();
    return { ok: true, message: scoreFeedback };
  }

  function deletePoolTask(id) {
    state.weeklyPool = state.weeklyPool.filter(function (item) {
      return item.id !== id;
    });
    normalizeLevelExp();
    persistAndNotify();
  }

  function clearCompletedPoolTasks() {
    state.weeklyPool = state.weeklyPool.filter(function (item) {
      return item.status !== 'done';
    });
    normalizeLevelExp();
    persistAndNotify();
  }

  /* 3A. Habit Tracker Grid */
  function setBufferRangeDays(days) {
    state.checkInBuffer.rangeDays = days === 7 ? 7 : 3;
    persistAndNotify();
  }

  function addHabit(title) {
    var clean = String(title || '').trim().slice(0, 60);
    if (!clean) return { ok: false, error: '請輸入習慣名稱。' };
    var dup = state.habits.some(function (h) {
      return h.title === clean;
    });
    if (dup) return { ok: false, error: '已存在相同的習慣名稱。' };

    state.habits.push({
      id: Storage.generateId('hb'),
      title: clean,
      createdAt: Date.now()
    });
    persistAndNotify();
    return { ok: true };
  }

  function deleteHabit(habitId) {
    state.habits = state.habits.filter(function (h) {
      return h.id !== habitId;
    });
    if (state.habitChecks[habitId]) {
      delete state.habitChecks[habitId];
    }
    persistAndNotify();
  }

  function isHabitChecked(habitId, dateISO) {
    return Boolean(
      state.habitChecks[habitId] && state.habitChecks[habitId][dateISO]
    );
  }

  function toggleHabitCell(habitId, dateISO) {
    var habit = state.habits.find(function (h) {
      return h.id === habitId;
    });
    if (!habit || !FULL_DATE_PATTERN.test(dateISO)) return { ok: false };

    if (!state.habitChecks[habitId]) {
      state.habitChecks[habitId] = {};
    }

    var existing = state.habitChecks[habitId][dateISO];
    var shortDate = dateISO.slice(5).replace('-', '/');
    var message = '';

    if (!existing) {
      var gain = state.settings.checkInPoints > 0 ? state.settings.checkInPoints : 0;
      state.habitChecks[habitId][dateISO] = { scoredDelta: gain };
      if (gain > 0) {
        applyExpDelta(gain);
        state.stats.points += gain;
        addPointLog('習慣打卡（' + shortDate + '）：' + habit.title, gain);
        message =
          habit.title + '（' + shortDate + '）完成：+' + gain + ' EXP / +' + gain + ' pt';
      }
    } else {
      var prevDelta = Number(existing.scoredDelta) || 0;
      delete state.habitChecks[habitId][dateISO];
      if (Object.keys(state.habitChecks[habitId]).length === 0) {
        delete state.habitChecks[habitId];
      }
      if (prevDelta !== 0) {
        var revert = -prevDelta;
        applyExpDelta(revert);
        state.stats.points += revert;
        addPointLog('撤銷打卡（' + shortDate + '）：' + habit.title, revert);
        message =
          '已取消 ' + habit.title + '（' + shortDate + '），回退 ' + revert + ' pt';
      }
    }

    persistAndNotify();
    return { ok: true, message: message };
  }

  function countTotalHabitChecks() {
    var total = 0;
    state.habits.forEach(function (h) {
      var map = state.habitChecks[h.id];
      if (map && typeof map === 'object') {
        total += Object.keys(map).length;
      }
    });
    return total;
  }

  /* 3B. Pending Completed Tasks & Unified Transfer */
  function deleteBufferItem(dateISO, itemId) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return { ok: false };
    entry.items = entry.items.filter(function (i) {
      return i.id !== itemId;
    });
    cleanupEmptyBufferEntries();
    persistAndNotify();
    return { ok: true };
  }

  function getPendingTaskEntries(upToTodayOnly) {
    var today = getTodayISO();
    return state.checkInBuffer.entries
      .filter(function (entry) {
        if (!hasEntryContent(entry)) return false;
        if (upToTodayOnly && entry.date > today) return false;
        return true;
      })
      .slice()
      .sort(function (a, b) {
        return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      });
  }

  function getTransferSummaryCounts() {
    var habitCheckCount = countTotalHabitChecks();
    var pendingEntries = getPendingTaskEntries(false);
    var pendingTaskCount = pendingEntries.reduce(function (sum, entry) {
      return sum + entry.items.length;
    }, 0);
    var pendingNoteCount = pendingEntries.filter(function (entry) {
      return entry.items.length === 0 && Boolean((entry.note || '').trim());
    }).length;

    return {
      habitCheckCount: habitCheckCount,
      pendingTaskCount: pendingTaskCount,
      pendingEntryCount: pendingEntries.length,
      hasAnythingToTransfer:
        habitCheckCount > 0 || pendingTaskCount > 0 || pendingNoteCount > 0
    };
  }

  function buildCombinedTransferText(upToTodayOnly) {
    var sections = [];
    var gridDates = getHabitGridDates();
    var today = getTodayISO();

    // Section 1: Habit Tracker Grid summary
    var allCheckDatesMap = {};
    gridDates.forEach(function (d) {
      allCheckDatesMap[d] = true;
    });
    var habitCheckCount = 0;

    state.habits.forEach(function (h) {
      var map = state.habitChecks[h.id];
      if (!map) return;
      Object.keys(map).forEach(function (d) {
        if (upToTodayOnly && d > today) return;
        allCheckDatesMap[d] = true;
        habitCheckCount += 1;
      });
    });

    if (habitCheckCount > 0) {
      var sortedDates = Object.keys(allCheckDatesMap).sort();
      var habitLines = ['【習慣打卡】'];
      state.habits.forEach(function (habit) {
        var map = state.habitChecks[habit.id] || {};
        var checkedInHabit = 0;
        var tokens = sortedDates.map(function (d) {
          var md = d.slice(5).replace('-', '/');
          var isDone = Boolean(map[d]) && (!upToTodayOnly || d <= today);
          if (isDone) checkedInHabit += 1;
          return md + ' ' + (isDone ? '×' : '·');
        });
        if (checkedInHabit > 0) {
          habitLines.push(
            habit.title + '：' + tokens.join('  ') + '（' + checkedInHabit + ' 次）'
          );
        }
      });
      if (habitLines.length > 1) {
        sections.push(habitLines.join('\n'));
      }
    }

    // Section 2: Pending Completed Tasks
    var pendingEntries = getPendingTaskEntries(Boolean(upToTodayOnly));
    var pendingTaskCount = 0;
    if (pendingEntries.length > 0) {
      var taskBlocks = ['【待轉移事項】'];
      pendingEntries.forEach(function (entry) {
        var lines = [formatISODisplayDate(entry.date)];
        entry.items.forEach(function (item) {
          var glyph = STATUS_GLYPH[item.status] || '×';
          lines.push(glyph + ' ' + item.title);
          pendingTaskCount += 1;
        });
        var trimmedNote = (entry.note || '').trim();
        if (trimmedNote) {
          lines.push('備註：' + trimmedNote);
        }
        taskBlocks.push(lines.join('\n'));
      });
      sections.push(taskBlocks.join('\n\n'));
    }

    if (sections.length === 0) {
      return {
        ok: false,
        text: '',
        habitCheckCount: 0,
        taskCount: 0,
        dayCount: 0
      };
    }

    return {
      ok: true,
      text: sections.join('\n\n'),
      habitCheckCount: habitCheckCount,
      taskCount: pendingTaskCount,
      dayCount: pendingEntries.length
    };
  }

  // Strictly clears pending tasks & resets habit grid fills — keeps habits, EXP, Level, and Points!
  function confirmTransferAndClear() {
    var today = getTodayISO();
    var built = buildCombinedTransferText(true);
    if (!built.ok) {
      return { ok: false, habitCheckCount: 0, taskCount: 0 };
    }

    var ts = formatTimestamp(new Date());

    state.checkInBuffer.history.unshift({
      id: Storage.generateId('th'),
      transferredAt: ts,
      dayCount: built.dayCount,
      itemCount: built.habitCheckCount + built.taskCount,
      text: built.text
    });
    if (state.checkInBuffer.history.length > Storage.MAX_HISTORY) {
      state.checkInBuffer.history = state.checkInBuffer.history.slice(
        0,
        Storage.MAX_HISTORY
      );
    }

    state.checkInBuffer.lastTransferredAt = ts;

    // 1. Clear pending tasks up to today
    state.checkInBuffer.entries = state.checkInBuffer.entries.filter(
      function (entry) {
        return entry.date > today;
      }
    );

    // 2. Reset all habit check squares back to blank (preserve state.habits!)
    state.habitChecks = {};

    persistAndNotify();
    return {
      ok: true,
      transferredAt: ts,
      habitCheckCount: built.habitCheckCount,
      taskCount: built.taskCount
    };
  }

  /* 4. Points Redemption List (Custom Categories) */
  function setPointRate(rateVal) {
    return updateSettings({ pointRate: rateVal });
  }

  function addRewardItem(payload) {
    var title = (payload.title || '').trim();
    if (!title) return { ok: false };

    var cats = state.settings.rewardCategories;
    var validCat = cats.some(function (c) {
      return c.id === payload.category;
    });
    var category = validCat ? payload.category : cats[0].id;

    var rawAmount = Number(payload.amount);
    var amount =
      Number.isFinite(rawAmount) && rawAmount >= 0
        ? Math.round(rawAmount * 100) / 100
        : 0;

    state.rewardItems.push({
      id: Storage.generateId('rw'),
      category: category,
      title: title.slice(0, 120),
      amount: amount,
      redeemed: false,
      redeemedPoints: 0,
      redeemedAt: '',
      createdAt: Date.now()
    });
    persistAndNotify();
    return { ok: true };
  }

  function updateRewardItemAmount(id, newAmountRaw) {
    var item = state.rewardItems.find(function (r) {
      return r.id === id;
    });
    if (!item) return { ok: false };

    var rawAmount = Number(newAmountRaw);
    if (!Number.isFinite(rawAmount) || rawAmount < 0) return { ok: false };

    var prevAmount = item.amount;
    var nextAmount = Math.round(rawAmount * 100) / 100;
    if (prevAmount === nextAmount) return { ok: true, delta: 0 };

    item.amount = nextAmount;
    var deltaPoints = 0;

    if (item.redeemed) {
      var nextRequired = calcPointsFromAmount(nextAmount);
      var diff = nextRequired - item.redeemedPoints;
      if (diff !== 0) {
        state.stats.points -= diff;
        item.redeemedPoints = nextRequired;
        deltaPoints = -diff;
        addPointLog(
          '調整金額：' + item.title + '（' + prevAmount + ' → ' + nextAmount + '）',
          deltaPoints
        );
      }
    }

    persistAndNotify();
    return {
      ok: true,
      delta: deltaPoints,
      negativeBalance: state.stats.points < 0
    };
  }

  function toggleRedeemRewardItem(id) {
    var item = state.rewardItems.find(function (r) {
      return r.id === id;
    });
    if (!item) return { ok: false };

    var catLabel = getCategoryName(item.category);

    if (!item.redeemed) {
      var cost = calcPointsFromAmount(item.amount);
      state.stats.points -= cost;
      item.redeemed = true;
      item.redeemedPoints = cost;
      item.redeemedAt = getTodayISO();
      if (cost > 0) {
        addPointLog('兌換［' + catLabel + '］' + item.title, -cost);
      }
      persistAndNotify();
      return {
        ok: true,
        redeemed: true,
        cost: cost,
        negativeBalance: state.stats.points < 0
      };
    }

    var refund = item.redeemedPoints;
    state.stats.points += refund;
    item.redeemed = false;
    item.redeemedPoints = 0;
    item.redeemedAt = '';
    if (refund > 0) {
      addPointLog('取消兌換：' + item.title, refund);
    }
    persistAndNotify();
    return {
      ok: true,
      redeemed: false,
      refund: refund,
      negativeBalance: state.stats.points < 0
    };
  }

  function deleteRewardItem(id) {
    state.rewardItems = state.rewardItems.filter(function (r) {
      return r.id !== id;
    });
    persistAndNotify();
  }

  /* Backup Reminder & Restore */
  function recordBackupExported() {
    state.lastBackupAt = new Date().toISOString();
    persistAndNotify();
    return state.lastBackupAt;
  }

  function getBackupReminderStatus() {
    var hasData =
      state.futureLog.length > 0 ||
      state.weeklyPool.length > 0 ||
      state.habits.length > 0 ||
      state.rewardItems.length > 0 ||
      state.pointLogs.length > 0 ||
      state.checkInBuffer.entries.length > 0 ||
      state.checkInBuffer.history.length > 0;

    var lastBackupAt = state.lastBackupAt || null;
    var daysSince = null;
    if (lastBackupAt) {
      var ms = Date.parse(lastBackupAt);
      if (!Number.isNaN(ms)) {
        daysSince = Math.max(0, Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000)));
      }
    }

    var needsReminder =
      (daysSince !== null && daysSince > 14) ||
      (lastBackupAt === null && hasData);

    return {
      hasData: hasData,
      lastBackupAt: lastBackupAt,
      daysSince: daysSince,
      needsReminder: needsReminder
    };
  }

  function replaceState(newState) {
    state = Storage.sanitizeState(newState);
    state.futureLog = sortFutureLog(state.futureLog);
    state.checkInBuffer.entries = sortBufferEntriesDesc(state.checkInBuffer.entries);
    normalizeLevelExp();
    persistAndNotify();
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Store = {
    getState: getState,
    subscribe: subscribe,
    getTodayISO: getTodayISO,
    formatDisplayDate: formatDisplayDate,
    formatISODisplayDate: formatISODisplayDate,
    formatShortDateCol: formatShortDateCol,
    getHabitGridDates: getHabitGridDates,
    getLevelMeta: getLevelMeta,
    getExpProgress: getExpProgress,
    calcPointsFromAmount: calcPointsFromAmount,
    getCategoryName: getCategoryName,
    updateSettings: updateSettings,
    addRewardCategory: addRewardCategory,
    renameRewardCategory: renameRewardCategory,
    deleteRewardCategory: deleteRewardCategory,
    addFutureItem: addFutureItem,
    updateFutureItem: updateFutureItem,
    deleteFutureItem: deleteFutureItem,
    addPoolTask: addPoolTask,
    cyclePoolStatus: cyclePoolStatus,
    deletePoolTask: deletePoolTask,
    clearCompletedPoolTasks: clearCompletedPoolTasks,
    setBufferRangeDays: setBufferRangeDays,
    addHabit: addHabit,
    deleteHabit: deleteHabit,
    isHabitChecked: isHabitChecked,
    toggleHabitCell: toggleHabitCell,
    deleteBufferItem: deleteBufferItem,
    getPendingTaskEntries: getPendingTaskEntries,
    getTransferSummaryCounts: getTransferSummaryCounts,
    buildCombinedTransferText: buildCombinedTransferText,
    confirmTransferAndClear: confirmTransferAndClear,
    setPointRate: setPointRate,
    addRewardItem: addRewardItem,
    updateRewardItemAmount: updateRewardItemAmount,
    toggleRedeemRewardItem: toggleRedeemRewardItem,
    deleteRewardItem: deleteRewardItem,
    recordBackupExported: recordBackupExported,
    getBackupReminderStatus: getBackupReminderStatus,
    replaceState: replaceState
  };
})(window);
