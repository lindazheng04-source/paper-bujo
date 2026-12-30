(function (global) {
  'use strict';

  var Storage = global.PaperBujo.Storage;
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

  function getCutoffDateISO(days) {
    var count = days === 7 ? 7 : 3;
    var now = new Date();
    var cutoff = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (count - 1)
    );
    return Storage.getLocalDateISO(cutoff);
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

  // Ensure loaded stats stay normalized to current dynamic threshold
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

  /* Buffer internal helpers */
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

  function syncTaskToTodayBuffer(task) {
    if (!task) return;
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
        status: task.status,
        scoredDelta: 0
      });
    }
    entry.transferStatus = 'pending';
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

      syncTaskToTodayBuffer(task);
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
      syncTaskToTodayBuffer(task);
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

  /* 3. Single Unified Transfer Buffer + Check-in Points */
  function setBufferRangeDays(days) {
    state.checkInBuffer.rangeDays = days === 7 ? 7 : 3;
    persistAndNotify();
  }

  function ensureBufferDate(dateRaw) {
    var cleanDate = Storage.normalizeDateInput(dateRaw);
    if (!FULL_DATE_PATTERN.test(cleanDate)) {
      return { ok: false, error: '請選擇有效的日期。' };
    }
    var existed = Boolean(findBufferEntryByDate(cleanDate));
    ensureBufferEntry(cleanDate);
    persistAndNotify();
    return { ok: true, date: cleanDate, existed: existed };
  }

  function canAwardBufferItem(item) {
    if (state.settings.checkInPoints <= 0) return false;
    if (item.scoredDelta !== 0) return false;
    if (item.sourceTaskId) {
      var linked = state.weeklyPool.find(function (t) {
        return t.id === item.sourceTaskId;
      });
      if (linked && linked.scoredDelta !== 0) {
        return false; // Already scored by Weekly Pool deadline rule
      }
    }
    return true;
  }

  function addBufferItem(dateISO, title, status) {
    var cleanTitle = (title || '').trim();
    if (!cleanTitle) return { ok: false };

    var entry = ensureBufferEntry(dateISO);
    if (!entry) return { ok: false };

    var safeStatus =
      status === 'todo' || status === 'migrated' ? status : 'done';
    var newItem = {
      id: Storage.generateId('cbi'),
      sourceTaskId: null,
      title: cleanTitle.slice(0, 140),
      status: safeStatus,
      scoredDelta: 0
    };

    var scoreMessage = '';
    if (safeStatus === 'done' && canAwardBufferItem(newItem)) {
      var gain = state.settings.checkInPoints;
      applyExpDelta(gain);
      state.stats.points += gain;
      newItem.scoredDelta = gain;
      addPointLog('打卡完成（' + dateISO + '）：' + newItem.title, gain);
      scoreMessage = '打卡完成「' + newItem.title + '」：+' + gain + ' EXP / +' + gain + ' pt';
    }

    entry.items.push(newItem);
    entry.transferStatus = 'pending';
    persistAndNotify();
    return { ok: true, message: scoreMessage };
  }

  function pullOpenTasksToTodayBuffer() {
    var openTasks = state.weeklyPool.filter(function (t) {
      return t.status === 'todo';
    });
    if (openTasks.length === 0) {
      return { ok: false, message: '本週待辦池目前沒有未完成項目。' };
    }

    var today = getTodayISO();
    var entry = ensureBufferEntry(today);
    var added = 0;

    openTasks.forEach(function (task) {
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
          status: task.status,
          scoredDelta: 0
        });
        added += 1;
      }
    });

    if (added > 0) {
      entry.transferStatus = 'pending';
      persistAndNotify();
    }
    return { ok: true, added: added };
  }

  function cycleBufferItemStatus(dateISO, itemId) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return { ok: false };
    var item = entry.items.find(function (i) {
      return i.id === itemId;
    });
    if (!item) return { ok: false };

    var prevStatus = item.status;
    var message = '';

    if (prevStatus === 'done') {
      item.status = 'todo';
      if (item.scoredDelta !== 0) {
        var revert = -item.scoredDelta;
        applyExpDelta(revert);
        state.stats.points += revert;
        addPointLog('撤銷打卡（' + dateISO + '）：' + item.title, revert);
        message = '已取消打卡並回退 ' + revert + ' pt';
        item.scoredDelta = 0;
      }
    } else if (prevStatus === 'todo') {
      item.status = 'migrated';
    } else {
      item.status = 'done';
      if (canAwardBufferItem(item)) {
        var gain = state.settings.checkInPoints;
        applyExpDelta(gain);
        state.stats.points += gain;
        item.scoredDelta = gain;
        addPointLog('打卡完成（' + dateISO + '）：' + item.title, gain);
        message = '打卡完成：+' + gain + ' EXP / +' + gain + ' pt';
      }
    }

    persistAndNotify();
    return { ok: true, message: message };
  }

  function deleteBufferItem(dateISO, itemId) {
    var entry = findBufferEntryByDate(dateISO);
    if (!entry) return { ok: false };
    var target = entry.items.find(function (i) {
      return i.id === itemId;
    });
    var message = '';

    if (target && target.scoredDelta !== 0) {
      var revert = -target.scoredDelta;
      applyExpDelta(revert);
      state.stats.points += revert;
      addPointLog('移除打卡（' + dateISO + '）：' + target.title, revert);
      message = '已移除項目並回退 ' + revert + ' pt';
    }

    entry.items = entry.items.filter(function (i) {
      return i.id !== itemId;
    });
    if (!hasEntryContent(entry)) {
      state.checkInBuffer.entries = state.checkInBuffer.entries.filter(
        function (e) {
          return e.date !== dateISO;
        }
      );
    }
    persistAndNotify();
    return { ok: true, message: message };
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

  function getPendingBufferEntries(upToTodayOnly) {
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

  function getVisibleBufferEntries() {
    var cutoff = getCutoffDateISO(state.checkInBuffer.rangeDays);
    var allEntries = state.checkInBuffer.entries.slice();
    var olderPendingCount = 0;

    var visible = allEntries.filter(function (entry) {
      if (entry.date >= cutoff) return true;
      if (hasEntryContent(entry)) {
        olderPendingCount += 1;
      }
      return true;
    });

    return {
      entries: sortBufferEntriesDesc(visible),
      olderPendingCount: olderPendingCount,
      pendingWithContentCount: state.checkInBuffer.entries.filter(hasEntryContent)
        .length
    };
  }

  function formatEntriesAsBulletText(entries) {
    var totalItems = 0;
    var blocks = entries.map(function (entry) {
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
      text: blocks.join('\n\n'),
      dayCount: entries.length,
      itemCount: totalItems
    };
  }

  function buildPendingTransferText() {
    var pending = getPendingBufferEntries(false);
    if (pending.length === 0) {
      return { ok: false, text: '', dayCount: 0, itemCount: 0 };
    }
    var formatted = formatEntriesAsBulletText(pending);
    return {
      ok: true,
      text: formatted.text,
      dayCount: formatted.dayCount,
      itemCount: formatted.itemCount
    };
  }

  // Strictly clears only buffer entries — NEVER resets earned EXP, Level, or Points!
  function confirmTransferAndClear() {
    var today = getTodayISO();
    var toTransfer = getPendingBufferEntries(true);
    var hasEmptyUpToToday = state.checkInBuffer.entries.some(function (e) {
      return e.date <= today;
    });

    if (toTransfer.length === 0 && !hasEmptyUpToToday) {
      return { ok: false, dayCount: 0, itemCount: 0 };
    }

    var ts = formatTimestamp(new Date());
    var formatted =
      toTransfer.length > 0
        ? formatEntriesAsBulletText(toTransfer)
        : { text: '', dayCount: 0, itemCount: 0 };

    if (formatted.text) {
      state.checkInBuffer.history.unshift({
        id: Storage.generateId('th'),
        transferredAt: ts,
        dayCount: formatted.dayCount,
        itemCount: formatted.itemCount,
        text: formatted.text
      });
      if (state.checkInBuffer.history.length > Storage.MAX_HISTORY) {
        state.checkInBuffer.history = state.checkInBuffer.history.slice(
          0,
          Storage.MAX_HISTORY
        );
      }
    }

    state.checkInBuffer.lastTransferredAt = ts;
    state.checkInBuffer.entries = state.checkInBuffer.entries.filter(
      function (entry) {
        return entry.date > today;
      }
    );

    persistAndNotify();
    return {
      ok: true,
      transferredAt: ts,
      dayCount: formatted.dayCount,
      itemCount: formatted.itemCount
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

  /* Backup Restore */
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
    ensureBufferDate: ensureBufferDate,
    addBufferItem: addBufferItem,
    pullOpenTasksToTodayBuffer: pullOpenTasksToTodayBuffer,
    cycleBufferItemStatus: cycleBufferItemStatus,
    deleteBufferItem: deleteBufferItem,
    updateBufferNote: updateBufferNote,
    getVisibleBufferEntries: getVisibleBufferEntries,
    buildPendingTransferText: buildPendingTransferText,
    confirmTransferAndClear: confirmTransferAndClear,
    setPointRate: setPointRate,
    addRewardItem: addRewardItem,
    updateRewardItemAmount: updateRewardItemAmount,
    toggleRedeemRewardItem: toggleRedeemRewardItem,
    deleteRewardItem: deleteRewardItem,
    replaceState: replaceState
  };
})(window);
