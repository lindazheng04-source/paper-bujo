(function (global) {
  'use strict';

  var STORAGE_KEY = 'paper_bujo_inbox_v1';
  var SCHEMA_VERSION = 2;
  var MAX_EXP = 5;
  var VALID_STATUSES = ['todo', 'done', 'migrated'];
  var VALID_TRANSFER_STATUSES = ['pending', 'transferred'];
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

  function createDefaultCheckInBuffer() {
    return {
      rangeDays: 3,
      hideTransferred: false,
      entries: []
    };
  }

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      futureLog: [],
      weeklyPool: [],
      paperSync: {
        date: '',
        synced: false,
        syncedAt: '',
        transferStatus: 'pending',
        transferredAt: ''
      },
      checkInBuffer: createDefaultCheckInBuffer(),
      rpg: {
        exp: 0,
        maxExp: MAX_EXP,
        rewardText: '安心玩 1 小時遊戲',
        completedCycles: 0
      }
    };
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
    var creditedCycle =
      typeof item.creditedCycle === 'number' &&
      Number.isInteger(item.creditedCycle) &&
      item.creditedCycle >= 0
        ? item.creditedCycle
        : null;

    return {
      id: typeof item.id === 'string' && item.id ? item.id : generateId('wp'),
      title: title.slice(0, 140),
      status: status,
      isToday: Boolean(item.isToday),
      creditedCycle: creditedCycle,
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
      VALID_TRANSFER_STATUSES.indexOf(entry.transferStatus) !== -1
        ? entry.transferStatus
        : 'pending';
    var transferredAt =
      typeof entry.transferredAt === 'string' ? entry.transferredAt : '';

    return {
      id: typeof entry.id === 'string' && entry.id ? entry.id : generateId('cb'),
      date: date,
      items: items,
      note: note,
      transferStatus: transferStatus,
      transferredAt: transferredAt
    };
  }

  function sanitizeCheckInBuffer(rawBuffer) {
    var fallback = createDefaultCheckInBuffer();
    if (!rawBuffer || typeof rawBuffer !== 'object') {
      return fallback;
    }

    var rangeDays = Number(rawBuffer.rangeDays) === 7 ? 7 : 3;
    var hideTransferred = Boolean(rawBuffer.hideTransferred);
    var entriesMap = {};

    if (Array.isArray(rawBuffer.entries)) {
      rawBuffer.entries
        .map(sanitizeBufferEntry)
        .filter(Boolean)
        .forEach(function (entry) {
          entriesMap[entry.date] = entry;
        });
    }

    var entries = Object.keys(entriesMap)
      .sort()
      .reverse()
      .map(function (dateKey) {
        return entriesMap[dateKey];
      });

    return {
      rangeDays: rangeDays,
      hideTransferred: hideTransferred,
      entries: entries
    };
  }

  function sanitizePaperSync(rawSync) {
    var fallback = createDefaultState().paperSync;
    if (!rawSync || typeof rawSync !== 'object') {
      return fallback;
    }

    var date = typeof rawSync.date === 'string' ? rawSync.date : '';
    var syncedAt = typeof rawSync.syncedAt === 'string' ? rawSync.syncedAt : '';

    // Backward compatible with v1 (which only stored `synced: boolean`)
    var transferStatus;
    if (VALID_TRANSFER_STATUSES.indexOf(rawSync.transferStatus) !== -1) {
      transferStatus = rawSync.transferStatus;
    } else {
      transferStatus = rawSync.synced ? 'transferred' : 'pending';
    }

    var transferredAt =
      typeof rawSync.transferredAt === 'string' ? rawSync.transferredAt : '';
    if (!transferredAt && transferStatus === 'transferred') {
      transferredAt = date && syncedAt ? date + ' ' + syncedAt : date || syncedAt;
    }

    return {
      date: date,
      synced: transferStatus === 'transferred',
      syncedAt: syncedAt,
      transferStatus: transferStatus,
      transferredAt: transferredAt
    };
  }

  function sanitizeState(raw) {
    var base = createDefaultState();
    if (!raw || typeof raw !== 'object') {
      return base;
    }

    var source = raw.data && typeof raw.data === 'object' ? raw.data : raw;

    if (Array.isArray(source.futureLog)) {
      base.futureLog = source.futureLog
        .map(sanitizeFutureItem)
        .filter(Boolean);
    }

    if (Array.isArray(source.weeklyPool)) {
      var todayCount = 0;
      base.weeklyPool = source.weeklyPool
        .map(sanitizePoolItem)
        .filter(Boolean)
        .map(function (task) {
          if (task.isToday) {
            if (todayCount < 5) {
              todayCount += 1;
            } else {
              task.isToday = false;
            }
          }
          return task;
        });
    }

    base.paperSync = sanitizePaperSync(source.paperSync);
    base.checkInBuffer = sanitizeCheckInBuffer(source.checkInBuffer);

    if (source.rpg && typeof source.rpg === 'object') {
      var rawExp = Number(source.rpg.exp);
      var clampedExp = Number.isFinite(rawExp)
        ? Math.max(0, Math.min(MAX_EXP, Math.floor(rawExp)))
        : 0;
      var rawCycles = Number(source.rpg.completedCycles);
      var safeCycles =
        Number.isFinite(rawCycles) && rawCycles >= 0 ? Math.floor(rawCycles) : 0;

      base.rpg = {
        exp: clampedExp,
        maxExp: MAX_EXP,
        rewardText:
          typeof source.rpg.rewardText === 'string'
            ? source.rpg.rewardText.slice(0, 120)
            : base.rpg.rewardText,
        completedCycles: safeCycles
      };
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
    MAX_EXP: MAX_EXP,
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
