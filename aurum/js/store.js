/* ==========================================================================
   AURUM — store.js
   Persistent application state (localStorage) + derived helpers
   ========================================================================== */
(function () {
  'use strict';

  var A = (window.AURUM = window.AURUM || {});

  var KEY = 'aurum_state_v1';
  var DEFAULT_WALLET = 'CyaE1VxvBrahnPWkqm5VsdCvyS2QmNht2UFrKJHga54o';

  function freshBot() {
    return {
      enabled: true,
      capital: 300,
      positionSize: 50,
      maxPositions: 6,
      feePct: 0.003,
      slippage: 0.005,
      reinvest: true,
      cash: 300,
      realizedPnl: 0,
      feesPaid: 0,
      withdrawn: 0,
      positions: [],
      trades: [],
      curve: []
    };
  }

  function defaults() {
    return {
      v: 1,
      createdAt: Date.now(),
      wallets: [
        {
          address: DEFAULT_WALLET,
          label: 'المحفظة الرئيسية',
          enabled: true,
          addedAt: Date.now(),
          color: '#E9C46A',
          backfilled: false,
          holdings: null,
          holdingsTs: 0,
          lastTx: null
        }
      ],
      bot: freshBot(),
      settings: {
        rpcUrl: '',
        pollMs: 30000,
        backfill: true,
        backfillCount: 18,
        autoStart: true
      },
      activity: [],
      seen: {},
      tokens: {},
      prices: {}
    };
  }

  function migrate(s) {
    var d = defaults();
    if (!s || typeof s !== 'object') return d;
    s.v = 1;
    s.wallets = Array.isArray(s.wallets) ? s.wallets : d.wallets;
    if (!s.wallets.length) s.wallets = d.wallets;
    s.bot = Object.assign({}, freshBot(), s.bot || {});
    s.bot.positions = Array.isArray(s.bot.positions) ? s.bot.positions : [];
    s.bot.trades = Array.isArray(s.bot.trades) ? s.bot.trades : [];
    s.bot.curve = Array.isArray(s.bot.curve) ? s.bot.curve : [];
    s.settings = Object.assign({}, d.settings, s.settings || {});
    s.activity = Array.isArray(s.activity) ? s.activity : [];
    s.seen = s.seen && typeof s.seen === 'object' ? s.seen : {};
    s.tokens = s.tokens && typeof s.tokens === 'object' ? s.tokens : {};
    s.prices = s.prices && typeof s.prices === 'object' ? s.prices : {};
    s.wallets.forEach(function (w) {
      if (w.enabled == null) w.enabled = true;
      if (!w.color) w.color = '#E9C46A';
    });
    return s;
  }

  var cache = null;

  function load() {
    if (cache) return cache;
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    var parsed = null;
    if (raw) { try { parsed = JSON.parse(raw); } catch (e) { parsed = null; } }
    cache = migrate(parsed);
    return cache;
  }

  var saveFn = A.util ? null : null;
  var _save = function () {
    try {
      var s = load();
      // cap bulky maps
      var keys = Object.keys(s.seen);
      if (keys.length > 1200) {
        keys.sort(function (a, b) { return (s.seen[a] || 0) - (s.seen[b] || 0); });
        keys.slice(0, keys.length - 800).forEach(function (k) { delete s.seen[k]; });
      }
      var tk = Object.keys(s.tokens);
      if (tk.length > 600) {
        tk.sort(function (a, b) { return (s.tokens[a].ts || 0) - (s.tokens[b].ts || 0); });
        tk.slice(0, tk.length - 400).forEach(function (k) { delete s.tokens[k]; });
      }
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {
      // quota — drop the heavy bits and retry once
      try {
        var s2 = load();
        s2.activity = s2.activity.slice(0, 120);
        s2.seen = {};
        s2.tokens = {};
        localStorage.setItem(KEY, JSON.stringify(s2));
      } catch (e2) {}
    }
  };

  var saveDebounced = null;

  var Store = (A.store = {
    get: load,
    defaults: defaults,
    freshBot: freshBot,

    save: function () {
      if (!saveDebounced) saveDebounced = A.util.debounce(_save, 350);
      saveDebounced();
    },

    saveNow: function () { _save(); },

    reset: function (keepWallets) {
      var d = defaults();
      var old = load();
      if (keepWallets) d.wallets = old.wallets;
      cache = d;
      _save();
      return d;
    },

    addActivity: function (t) {
      var s = load();
      var key = (t.sig || '') + ':' + (t.mint || '') + ':' + t.side + ':' + Math.round((t.qty || 0) * 1e6);
      if (s.activity.some(function (a) { return a.key === key; })) return false;
      t.key = key;
      s.activity.unshift(t);
      if (s.activity.length > 400) s.activity.length = 400;
      return true;
    },

    addWallet: function (address, label) {
      var s = load();
      address = (address || '').trim();
      if (!A.util.base58.test(address)) throw new Error('عنوان محفظة غير صالح');
      if (s.wallets.some(function (w) { return w.address === address; })) throw new Error('المحفظة مضافة مسبقاً');
      var palette = ['#E9C46A', '#2FD79B', '#5B8DEF', '#A78BFA', '#FF8A5B', '#4FD1C5', '#F687B3'];
      var w = {
        address: address,
        label: label || 'محفظة ' + A.util.short(address),
        enabled: true,
        addedAt: Date.now(),
        color: palette[s.wallets.length % palette.length],
        backfilled: false,
        holdings: null,
        holdingsTs: 0,
        lastTx: null
      };
      s.wallets.push(w);
      Store.save();
      return w;
    },

    removeWallet: function (address) {
      var s = load();
      s.wallets = s.wallets.filter(function (w) { return w.address !== address; });
      s.bot.positions = s.bot.positions.filter(function (p) { return p.wallet !== address; });
      Store.save();
    }
  });
})();
