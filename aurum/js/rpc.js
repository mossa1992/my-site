/* ==========================================================================
   AURUM — rpc.js
   Utilities + Solana RPC client (multi-endpoint, cached, concurrency-limited)
   ========================================================================== */
(function () {
  'use strict';

  var A = (window.AURUM = window.AURUM || {});

  /* ---------------------------------------------------------------- utils */
  var U = (A.util = {});

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  U.short = function (a, n) {
    if (!a) return '';
    n = n || 4;
    if (a.length <= n * 2 + 2) return a;
    return a.slice(0, n) + '…' + a.slice(-n);
  };

  U.fmtUsd = function (v, d) {
    if (v == null || !isFinite(v)) return '—';
    var neg = v < 0;
    var a = Math.abs(v);
    var s;
    if (a >= 1000) s = a.toLocaleString('en-US', { maximumFractionDigits: 2 });
    else if (a >= 1) s = a.toFixed(d == null ? 2 : d);
    else if (a >= 0.01) s = a.toFixed(4);
    else if (a > 0) s = a.toPrecision(3);
    else s = '0.00';
    return (neg ? '-$' : '$') + s;
  };

  U.fmtNum = function (v, d) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a !== 0 && a < 0.0001) return v.toExponential(2);
    if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return a >= 1 ? v.toFixed(2) : v.toFixed(d == null ? 4 : d);
  };

  U.fmtCompact = function (v) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1e12) return (v / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return v.toFixed(2);
  };

  U.fmtPct = function (v, d) {
    if (v == null || !isFinite(v)) return '—';
    var s = (v > 0 ? '+' : '') + (v * 100).toFixed(d == null ? 2 : d) + '%';
    return s;
  };

  U.fmtQty = function (v) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a === 0) return '0';
    if (a >= 1000) return Math.round(v).toLocaleString('en-US');
    if (a >= 1) return v.toFixed(3);
    if (a >= 0.0001) return v.toFixed(5);
    return v.toExponential(2);
  };

  U.timeAgo = function (ts) {
    if (!ts) return '—';
    var d = Date.now() - ts;
    if (d < 0) d = 0;
    var s = Math.floor(d / 1000);
    if (s < 10) return 'الآن';
    if (s < 60) return 'قبل ' + s + ' ث';
    var m = Math.floor(s / 60);
    if (m < 60) return 'قبل ' + m + ' د';
    var h = Math.floor(m / 60);
    if (h < 24) return 'قبل ' + h + ' س';
    var dd = Math.floor(h / 24);
    if (dd < 30) return 'قبل ' + dd + ' ي';
    return new Date(ts).toLocaleDateString('en-GB');
  };

  U.fmtDate = function (ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('en-GB', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return '—'; }
  };

  U.uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  U.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };

  U.copy = function (text, okMsg) {
    var done = function () { A.ui.toast(okMsg || 'تم نسخ العنوان', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { U._copyFallback(text, done); });
    } else {
      U._copyFallback(text, done);
    }
  };

  U._copyFallback = function (text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) {
      A.ui.toast('تعذّر النسخ', 'err');
    }
  };

  U.base58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

  /* ----------------------------------------------------------------- rpc */
  var R = (A.rpc = {});

  var DEFAULT_ENDPOINTS = [
    'https://api.mainnet-beta.solana.com',
    'https://solana-rpc.publicnode.com',
    'https://endpoints.omniatech.io/v1/sol/mainnet/public',
    'https://solana-mainnet.g.alchemy.com/v2/demo'
  ];

  R.TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
  R.TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

  R.WSOL = 'So11111111111111111111111111111111111111112';
  R.USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  R.USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

  var S = {
    idx: 0,
    health: {},
    inflight: 0,
    queue: [],
    cache: {},
    MAX: 4,
    TIMEOUT: 24000
  };

  function endpoints() {
    var list = DEFAULT_ENDPOINTS.slice();
    var custom = '';
    try { custom = ((A.store && A.store.get().settings.rpcUrl) || '').trim(); } catch (e) {}
    if (custom) list.unshift(custom.replace(/\/$/, ''));
    return list;
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function pick() {
    var list = endpoints();
    for (var i = 0; i < list.length; i++) {
      var u = list[(S.idx + i) % list.length];
      var h = S.health[u];
      if (!h || h.fails < 2) { S.idx = (S.idx + i) % list.length; return u; }
    }
    return list[S.idx % list.length];
  }

  function rawFetch(url, body) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, S.TIMEOUT) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (j) {
      if (j && j.error) throw new Error(j.error.message || 'RPC error');
      return j && j.result;
    }).catch(function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }

  function attempt(body) {
    var list = endpoints();
    var tries = Math.min(list.length, 4);
    var p = Promise.reject();
    var tried = 0;
    for (var i = 0; i < tries; i++) {
      (function () {
        p = p.catch(function () {
          var url = pick();
          var h = (S.health[url] = S.health[url] || { fails: 0, ok: 0 });
          tried++;
          return rawFetch(url, body).then(function (res) {
            h.fails = 0; h.ok++; S.idx = endpoints().indexOf(url);
            return res;
          }).catch(function (err) {
            h.fails++;
            throw err;
          });
        });
      })();
    }
    return p;
  }

  function schedule(fn) {
    return new Promise(function (resolve, reject) {
      S.queue.push({ fn: fn, resolve: resolve, reject: reject });
      drain();
    });
  }

  function drain() {
    while (S.inflight < S.MAX && S.queue.length) {
      var job = S.queue.shift();
      S.inflight++;
      Promise.resolve()
        .then(job.fn)
        .then(function (v) { S.inflight--; job.resolve(v); drain(); })
        .catch(function (e) { S.inflight--; job.reject(e); drain(); });
    }
  }

  R.call = function (method, params, opts) {
    opts = opts || {};
    var key = opts.cacheKey;
    if (key && S.cache[key]) {
      var c = S.cache[key];
      if (Date.now() - c.t < (opts.ttl || 15000)) return Promise.resolve(c.v);
    }
    return schedule(function () {
      return attempt({ jsonrpc: '2.0', id: 1, method: method, params: params || [] });
    }).then(function (res) {
      if (key) S.cache[key] = { t: Date.now(), v: res };
      return res;
    });
  };

  R.flushCache = function () { S.cache = {}; };

  R.ping = function () {
    return R.call('getHealth', []).catch(function () {
      return R.call('getSlot', []);
    });
  };

  R.getSignatures = function (address, limit) {
    return R.call('getSignaturesForAddress', [address, { limit: limit || 20 }]);
  };

  R.getTransaction = function (sig) {
    return R.call('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }], {
      cacheKey: 'tx:' + sig, ttl: 3600000
    });
  };

  R.getBalance = function (address) {
    return R.call('getBalance', [address], { cacheKey: 'bal:' + address, ttl: 30000 });
  };

  R.getTokenAccounts = function (owner) {
    var k = 'ta:' + owner;
    return Promise.all([
      R.call('getTokenAccountsByOwner', [owner, { programId: R.TOKEN_PROGRAM }, { encoding: 'jsonParsed' }], { cacheKey: k + ':v1', ttl: 45000 }),
      R.call('getTokenAccountsByOwner', [owner, { programId: R.TOKEN_2022 }, { encoding: 'jsonParsed' }], { cacheKey: k + ':v2', ttl: 45000 }).catch(function () { return { value: [] }; })
    ]).then(function (rs) {
      var out = [];
      rs.forEach(function (r) {
        (r && r.value ? r.value : []).forEach(function (it) {
          try {
            var info = it.account.data.parsed.info;
            var amt = info.tokenAmount;
            var ui = amt.uiAmount != null ? amt.uiAmount : parseFloat(amt.uiAmountString || '0');
            if (ui > 0) out.push({ mint: info.mint, amount: ui, decimals: amt.decimals, raw: amt.amount, pubkey: it.pubkey });
          } catch (e) {}
        });
      });
      return out;
    });
  };

  R.getMintInfo = function (mint) {
    return R.call('getAccountInfo', [mint, { encoding: 'jsonParsed' }], { cacheKey: 'mint:' + mint, ttl: 600000 });
  };

  R.getLargestAccounts = function (mint) {
    return R.call('getTokenLargestAccounts', [mint], { cacheKey: 'la:' + mint, ttl: 300000 });
  };

  /* -------------------------------------------------------- tx parsing */
  var QUOTE = {};
  QUOTE[R.WSOL] = true;
  QUOTE[R.USDC] = true;
  QUOTE[R.USDT] = true;

  R.isQuote = function (m) { return !!QUOTE[m]; };

  /**
   * Parse a transaction into wallet-level buy/sell trade events.
   * Works for any DEX (Raydium, Jupiter, Pump.fun, Orca, Meteora…) because it
   * compares pre/post token balances owned by the tracked wallet.
   */
  R.parseTrades = function (tx, wallet) {
    if (!tx || !tx.meta || tx.meta.err) return [];
    var pre = tx.meta.preTokenBalances || [];
    var post = tx.meta.postTokenBalances || [];
    var mapPre = {}, mapPost = {};

    function add(map, b) {
      if (!b || b.owner !== wallet) return;
      var amt = 0;
      try { amt = b.uiTokenAmount.uiAmount != null ? b.uiTokenAmount.uiAmount : parseFloat(b.uiTokenAmount.uiAmountString); } catch (e) {}
      if (!isFinite(amt)) amt = 0;
      map[b.mint] = (map[b.mint] || 0) + amt;
    }
    pre.forEach(function (b) { add(mapPre, b); });
    post.forEach(function (b) { add(mapPost, b); });

    var keys = ((tx.transaction && tx.transaction.message && tx.transaction.message.accountKeys) || []).map(function (k) {
      return typeof k === 'string' ? k : k.pubkey;
    });
    var wi = keys.indexOf(wallet);
    var nativeDelta = 0;
    if (wi >= 0) {
      nativeDelta = ((tx.meta.postBalances[wi] || 0) - (tx.meta.preBalances[wi] || 0)) / 1e9;
      if (wi === 0) nativeDelta += (tx.meta.fee || 0) / 1e9;
    }

    var deltas = {};
    var mints = {};
    Object.keys(mapPre).forEach(function (m) { mints[m] = 1; });
    Object.keys(mapPost).forEach(function (m) { mints[m] = 1; });
    Object.keys(mints).forEach(function (m) {
      var d = (mapPost[m] || 0) - (mapPre[m] || 0);
      if (Math.abs(d) > 1e-9) deltas[m] = (deltas[m] || 0) + d;
    });

    var solDelta = nativeDelta;
    var stableDelta = 0;
    var tokenMints = [];
    Object.keys(deltas).forEach(function (m) {
      if (m === R.WSOL) solDelta += deltas[m];
      else if (m === R.USDC || m === R.USDT) stableDelta += deltas[m];
      else tokenMints.push(m);
    });

    var solPrice = A.prices ? A.prices.usd(R.WSOL) : 0;
    var quoteUsd = solDelta * (solPrice || 0) + stableDelta;

    var bought = [], sold = [];
    tokenMints.forEach(function (m) {
      if (deltas[m] > 0) bought.push({ mint: m, qty: deltas[m] });
      else sold.push({ mint: m, qty: -deltas[m] });
    });

    var out = [];

    // BUY: token in, quote out
    if (bought.length && quoteUsd < -0.02) {
      bought.forEach(function (b) {
        var cost = Math.abs(quoteUsd);
        var price = b.qty > 0 ? cost / b.qty : 0;
        if (price && cost >= 0.05) {
          out.push({
            side: 'buy', mint: b.mint, qty: b.qty, price: price,
            valueUsd: cost, frac: 1, quoteUsd: quoteUsd
          });
        }
      });
    }

    // SELL: token out, quote in
    if (sold.length && quoteUsd > 0.02) {
      sold.forEach(function (s) {
        var proceeds = quoteUsd;
        var price = s.qty > 0 ? proceeds / s.qty : 0;
        var preBal = mapPre[s.mint] || 0;
        var frac = preBal > 0 ? U.clamp(s.qty / preBal, 0, 1) : 1;
        if (price && proceeds >= 0.05) {
          out.push({
            side: 'sell', mint: s.mint, qty: s.qty, price: price,
            valueUsd: proceeds, frac: frac, quoteUsd: quoteUsd
          });
        }
      });
    }

    // TOKEN -> TOKEN swap
    if (bought.length && sold.length && Math.abs(quoteUsd) < 0.02) {
      var soldVal = 0;
      sold.forEach(function (s) {
        var p = A.prices ? A.prices.usd(s.mint) : 0;
        if (p) soldVal += s.qty * p;
      });
      if (soldVal > 0.05) {
        bought.forEach(function (b) {
          var price = b.qty > 0 ? soldVal / b.qty : 0;
          if (price) out.push({
            side: 'buy', mint: b.mint, qty: b.qty, price: price,
            valueUsd: soldVal, frac: 1, quoteUsd: 0
          });
        });
      }
    }

    return out;
  };

  /* ------------------------------------------------------------- prices */
  A.prices = {
    get: function (mint) {
      try { return (A.store.get().prices[mint] || {}).usd || 0; } catch (e) { return 0; }
    },
    usd: function (mint) { return A.prices.get(mint); },
    all: function () {
      try { return A.store.get().prices || {}; } catch (e) { return {}; }
    }
  };

  A.endpoints = endpoints;
  A.rpcState = S;
})();
