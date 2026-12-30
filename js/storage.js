(function (global) {
  'use strict';

  var STORAGE_KEY = 'paper_bujo_inbox_v1';
  var SCHEMA_VERSION = 1;
  var MAX_EXP = 5;
  var VALID_STATUSES = ['todo', 'done', 'migrated'];
  var DATE_PATTERN = /^\d{4}-\d{2}(-\d{2})?$/;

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

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      futureLog: [],
      weeklyPool: [],
      paperSync: {
        date: '',
        synced: false,
        syncedAt: ''
      },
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

    if (source.paperSync && typeof source.paperSync === 'object') {
      base.paperSync = {
        date: typeof source.paperSync.date === 'string' ? source.paperSync.date : '',
        synced: Boolean(source.paperSync.synced),
        syncedAt: typeof source.paperSync.syncedAt === 'string' ? source.paperSync.syncedAt : ''
      };
    }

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
          var payload = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
          var hasKnownKeys =
            Array.isArray(payload.futureLog) ||
            Array.isArray(payload.weeklyPool) ||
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
