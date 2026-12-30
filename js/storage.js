(function (global) {
  'use strict';

  var STORAGE_KEY = 'paper_bujo_inbox_v1';
  var SCHEMA_VERSION = 3;
  var DEFAULT_TASK_POINTS = 10;
  var MAX_LOGS = 60;
  var MAX_HISTORY = 25;
  var VALID_STATUSES = ['todo', 'done', 'migrated'];
  var VALID_CATEGORIES = ['shop', 'relax'];
  var DATE_PATTERN = /^\d{4}-\d{2}(-\d{2})?$/;
  var FULL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

  function normalizeDateInput(raw) {
    var text = String(raw || '').trim().replace(/[./]/g, '-');
    var monthMatch = text.match(/^(\d{4})-(\d{1,2})$/);
    if (monthMatch) {
      var mm = Number(monthMatch[2]);
      if (mm >= 1 && mm <= 12) {
        return monthMatch[1] + '-' + String(mm).padStart(2, '0');
      }
      return '';
    }
    var dayMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (dayMatch) {
      var m = Number(dayMatch[2]);
      var d = Number(dayMatch[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return (
          dayMatch[1] +
          '-' +
          String(m).padStart(2, '0') +
          '-' +
          String(d).padStart(2, '0')
        );
      }
      return '';
    }
    return '';
  }

  function getLocalDateISO(date) {
    var d = date || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function generateId(prefix) {
    return (
      prefix +
      '_' +
      Date.now().toString(36) +
      '_' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function createDefaultCheckInBuffer() {
    return {
      rangeDays: 3,
      lastTransferredAt: '',
      entries: [],
      history: []
    };
  }

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      stats: {
        exp: 0,
        points: 0,
        pointRate: 1
      },
      futureLog: [],
      weeklyPool: [],
      checkInBuffer: createDefaultCheckInBuffer(),
      rewardItems: [],
      pointLogs: []
    };
  }

  function sanitizeFutureItem(item) {
    if (!item || typeof item !== 'object') return null;
    var date = normalizeDateInput(item.date);
    var title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!DATE_PATTERN.test(date) || !title) return null;

    return {
      id: typeof item.id === 'string' && item.id ? item.id : generateId('fl'),
      date: date,
      title: title.slice(0, 120),
      note: typeof item.note === 'string' ? item.note.trim().slice(0, 200) : '',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now()
    };
  }

  function sanitizePoolItem(item) {
    if (!item || typeof item !== 'object') return null;
    var title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) return null;

    var status = VALID_STATUSES.indexOf(item.status) !== -1 ? item.status : 'todo';
    var deadline = normalizeDateInput(item.deadline);
    if (!FULL_DATE_PATTERN.test(deadline)) {
      deadline = '';
    }

    var rawPts = Number(item.pointsValue);
    var pointsValue =
      Number.isFinite(rawPts) && rawPts >= 0
        ? Math.min(9999, Math.round(rawPts))
        : DEFAULT_TASK_POINTS;

    var completedDate = normalizeDateInput(item.completedDate);
    if (!FULL_DATE_PATTERN.test(completedDate)) {
      completedDate = '';
    }

    var rawDelta = Number(item.scoredDelta);
    var scoredDelta = Number.isFinite(rawDelta) ? Math.round(rawDelta) : 0;

    return {
      id: typeof item.id === 'string' && item.id ? item.id : generateId('wp'),
      title: title.slice(0, 140),
      status: status,
      deadline: deadline,
      pointsValue: pointsValue,
      completedDate: completedDate,
      scoredDelta: scoredDelta,
      isOverdue: Boolean(item.isOverdue),
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now()
    };
  }

  function sanitizeBufferItem(item) {
    if (!item || typeof item !== 'object') return null;
    var title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) return null;

    var status = VALID_STATUSES.indexOf(item.status) !== -1 ? item.status : 'done';
    return {
      id: typeof item.id === 'string' && item.id ? item.id : generateId('cbi'),
      sourceTaskId:
        typeof item.sourceTaskId === 'string' && item.sourceTaskId
          ? item.sourceTaskId
          : null,
      title: title.slice(0, 140),
      status: status
    };
  }

  function sanitizeBufferEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    var date = normalizeDateInput(entry.date);
    if (!FULL_DATE_PATTERN.test(date)) return null;

    var items = Array.isArray(entry.items)
      ? entry.items.map(sanitizeBufferItem).filter(Boolean)
      : [];
    var note = typeof entry.note === 'string' ? entry.note.slice(0, 200) : '';
    var transferStatus =
      entry.transferStatus === 'transferred' ? 'transferred' : 'pending';

    return {
      id: typeof entry.id === 'string' && entry.id ? entry.id : generateId('cb'),
      date: date,
      items: items,
      note: note,
      transferStatus: transferStatus,
      transferredAt:
        typeof entry.transferredAt === 'string' ? entry.transferredAt : ''
    };
  }

  function sanitizeHistoryRecord(record) {
    if (!record || typeof record !== 'object') return null;
    var text = typeof record.text === 'string' ? record.text.trim() : '';
    if (!text) return null;
    return {
      id:
        typeof record.id === 'string' && record.id
          ? record.id
          : generateId('th'),
      transferredAt:
        typeof record.transferredAt === 'string' ? record.transferredAt : '',
      dayCount:
        Number.isFinite(Number(record.dayCount)) && Number(record.dayCount) > 0
          ? Math.floor(Number(record.dayCount))
          : 1,
      itemCount:
        Number.isFinite(Number(record.itemCount)) && Number(record.itemCount) >= 0
          ? Math.floor(Number(record.itemCount))
          : 0,
      text: text.slice(0, 5000)
    };
  }

  function sanitizeRewardItem(item) {
    if (!item || typeof item !== 'object') return null;
    var title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) return null;

    var category =
      VALID_CATEGORIES.indexOf(item.category) !== -1 ? item.category : 'shop';
    var rawAmount = Number(item.amount);
    var amount =
      Number.isFinite(rawAmount) && rawAmount >= 0
        ? Math.round(rawAmount * 100) / 100
        : 0;
    var redeemed = Boolean(item.redeemed);
    var rawRedeemedPts = Number(item.redeemedPoints);
    var redeemedPoints =
      redeemed && Number.isFinite(rawRedeemedPts) && rawRedeemedPts >= 0
        ? Math.round(rawRedeemedPts)
        : 0;

    return {
      id: typeof item.id === 'string' && item.id ? item.id : generateId('rw'),
      category: category,
      title: title.slice(0, 120),
      amount: amount,
      redeemed: redeemed,
      redeemedPoints: redeemedPoints,
      redeemedAt: typeof item.redeemedAt === 'string' ? item.redeemedAt : '',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now()
    };
  }

  function sanitizePointLog(log) {
    if (!log || typeof log !== 'object') return null;
    var label = typeof log.label === 'string' ? log.label.trim() : '';
    var delta = Number(log.delta);
    if (!label || !Number.isFinite(delta) || delta === 0) return null;

    return {
      id: typeof log.id === 'string' && log.id ? log.id : generateId('pl'),
      date:
        typeof log.date === 'string' && log.date
          ? log.date.slice(0, 16)
          : getLocalDateISO(),
      label: label.slice(0, 160),
      delta: Math.round(delta)
    };
  }

  function formatLegacyTransferredEntryText(entry) {
    var glyphMap = { todo: '•', done: '×', migrated: '>' };
    var lines = [entry.date.replace(/-/g, '.')];
    entry.items.forEach(function (item) {
      lines.push((glyphMap[item.status] || '•') + ' ' + item.title);
    });
    if ((entry.note || '').trim()) {
      lines.push('備註：' + entry.note.trim());
    }
    return lines.join('\n');
  }

  function sanitizeCheckInBuffer(rawBuffer, legacyPaperSync) {
    var result = createDefaultCheckInBuffer();

    if (rawBuffer && typeof rawBuffer === 'object') {
      result.rangeDays = Number(rawBuffer.rangeDays) === 7 ? 7 : 3;
      result.lastTransferredAt =
        typeof rawBuffer.lastTransferredAt === 'string'
          ? rawBuffer.lastTransferredAt
          : '';

      if (Array.isArray(rawBuffer.history)) {
        result.history = rawBuffer.history
          .map(sanitizeHistoryRecord)
          .filter(Boolean)
          .slice(0, MAX_HISTORY);
      }

      if (Array.isArray(rawBuffer.entries)) {
        var pendingMap = {};
        var legacyTransferred = [];

        rawBuffer.entries
          .map(sanitizeBufferEntry)
          .filter(Boolean)
          .forEach(function (entry) {
            var hasContent =
              entry.items.length > 0 || Boolean((entry.note || '').trim());
            if (!hasContent) return;

            if (entry.transferStatus === 'transferred') {
              legacyTransferred.push(entry);
            } else {
              pendingMap[entry.date] = entry;
            }
          });

        result.entries = Object.keys(pendingMap)
          .sort()
          .reverse()
          .map(function (key) {
            return pendingMap[key];
          });

        // Migrate any v2 already-transferred buffer rows cleanly into pure-text history
        if (legacyTransferred.length > 0) {
          legacyTransferred.sort(function (a, b) {
            return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
          });
          var totalItems = legacyTransferred.reduce(function (sum, e) {
            return sum + e.items.length;
          }, 0);
          var latestTs =
            legacyTransferred[legacyTransferred.length - 1].transferredAt ||
            result.lastTransferredAt ||
            getLocalDateISO();
          if (!result.lastTransferredAt) {
            result.lastTransferredAt = latestTs;
          }
          result.history.unshift({
            id: generateId('th'),
            transferredAt: latestTs,
            dayCount: legacyTransferred.length,
            itemCount: totalItems,
            text: legacyTransferred
              .map(formatLegacyTransferredEntryText)
              .join('\n\n')
          });
          result.history = result.history.slice(0, MAX_HISTORY);
        }
      }
    }

    if (
      !result.lastTransferredAt &&
      legacyPaperSync &&
      typeof legacyPaperSync === 'object'
    ) {
      if (legacyPaperSync.transferredAt) {
        result.lastTransferredAt = String(legacyPaperSync.transferredAt);
      } else if (legacyPaperSync.synced && legacyPaperSync.date) {
        result.lastTransferredAt =
          legacyPaperSync.date +
          (legacyPaperSync.syncedAt ? ' ' + legacyPaperSync.syncedAt : '');
      }
    }

    return result;
  }

  function sanitizeStats(source) {
    if (source.stats && typeof source.stats === 'object') {
      var rawExp = Number(source.stats.exp);
      var rawPoints = Number(source.stats.points);
      var rawRate = Number(source.stats.pointRate);
      return {
        exp: Number.isFinite(rawExp) ? Math.round(rawExp) : 0,
        points: Number.isFinite(rawPoints) ? Math.round(rawPoints) : 0,
        pointRate:
          Number.isFinite(rawRate) && rawRate > 0
            ? Math.round(rawRate * 100) / 100
            : 1
      };
    }

    // Backward-compatible migration from v1/v2 `rpg`
    if (source.rpg && typeof source.rpg === 'object') {
      var oldExp = Number(source.rpg.exp);
      var oldCycles = Number(source.rpg.completedCycles);
      var migratedExp =
        (Number.isFinite(oldCycles) && oldCycles > 0
          ? Math.floor(oldCycles) * 50
          : 0) +
        (Number.isFinite(oldExp) && oldExp > 0 ? Math.floor(oldExp) * 10 : 0);
      return {
        exp: migratedExp,
        points: migratedExp,
        pointRate: 1
      };
    }

    return { exp: 0, points: 0, pointRate: 1 };
  }

  function sanitizeState(raw) {
    var base = createDefaultState();
    if (!raw || typeof raw !== 'object') {
      return base;
    }

    var source = raw.data && typeof raw.data === 'object' ? raw.data : raw;

    base.stats = sanitizeStats(source);

    if (Array.isArray(source.futureLog)) {
      base.futureLog = source.futureLog
        .map(sanitizeFutureItem)
        .filter(Boolean);
    }

    if (Array.isArray(source.weeklyPool)) {
      base.weeklyPool = source.weeklyPool
        .map(sanitizePoolItem)
        .filter(Boolean);
    }

    base.checkInBuffer = sanitizeCheckInBuffer(
      source.checkInBuffer,
      source.paperSync
    );

    if (Array.isArray(source.rewardItems)) {
      base.rewardItems = source.rewardItems
        .map(sanitizeRewardItem)
        .filter(Boolean);
    } else if (
      source.rpg &&
      typeof source.rpg === 'object' &&
      typeof source.rpg.rewardText === 'string' &&
      source.rpg.rewardText.trim()
    ) {
      // Carry over legacy v1/v2 custom reward text into the new redemption list
      base.rewardItems = [
        {
          id: generateId('rw'),
          category: 'relax',
          title: source.rpg.rewardText.trim().slice(0, 120),
          amount: 50,
          redeemed: false,
          redeemedPoints: 0,
          redeemedAt: '',
          createdAt: Date.now()
        }
      ];
    }

    if (Array.isArray(source.pointLogs)) {
      base.pointLogs = source.pointLogs
        .map(sanitizePointLog)
        .filter(Boolean)
        .slice(0, MAX_LOGS);
    }

    return base;
  }

  function load() {
    try {
      var rawText = global.localStorage.getItem(STORAGE_KEY);
      if (!rawText) {
        return createDefaultState();
      }
      var parsed = JSON.parse(rawText);
      return sanitizeState(parsed);
    } catch (err) {
      return createDefaultState();
    }
  }

  function save(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: '本機儲存空間無法寫入，請確認瀏覽器設定。' };
    }
  }

  function exportBackup(state) {
    var payload = {
      app: 'paper-bujo',
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: state
    };

    var json = JSON.stringify(payload, null, 2);
    var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var filename = 'paper-bujo-backup-' + getLocalDateISO() + '.json';

    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    return filename;
  }

  function parseBackupFile(file) {
    return new Promise(function (resolve) {
      if (!file) {
        resolve({ ok: false, error: '未選擇檔案。' });
        return;
      }

      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result || ''));
          if (!parsed || typeof parsed !== 'object') {
            resolve({ ok: false, error: 'JSON 格式不正確。' });
            return;
          }
          var payload =
            parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
          var hasKnownKeys =
            Array.isArray(payload.futureLog) ||
            Array.isArray(payload.weeklyPool) ||
            Array.isArray(payload.rewardItems) ||
            (payload.stats && typeof payload.stats === 'object') ||
            (payload.checkInBuffer && typeof payload.checkInBuffer === 'object') ||
            (payload.rpg && typeof payload.rpg === 'object');

          if (!hasKnownKeys) {
            resolve({ ok: false, error: '這不是有效的紙上收件匣備份檔。' });
            return;
          }

          resolve({ ok: true, state: sanitizeState(parsed) });
        } catch (err) {
          resolve({ ok: false, error: '無法解析 JSON 檔案，請確認檔案未損毀。' });
        }
      };

      reader.onerror = function () {
        resolve({ ok: false, error: '讀取檔案時發生錯誤。' });
      };

      reader.readAsText(file, 'utf-8');
    });
  }

  global.PaperBujo = global.PaperBujo || {};
  global.PaperBujo.Storage = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    DEFAULT_TASK_POINTS: DEFAULT_TASK_POINTS,
    MAX_LOGS: MAX_LOGS,
    MAX_HISTORY: MAX_HISTORY,
    normalizeDateInput: normalizeDateInput,
    getLocalDateISO: getLocalDateISO,
    createDefaultState: createDefaultState,
    generateId: generateId,
    sanitizeState: sanitizeState,
    load: load,
    save: save,
    exportBackup: exportBackup,
    parseBackupFile: parseBackupFile
  };
})(window);
