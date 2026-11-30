/* ==========================================================================
   AURUM — jupiter.js
   Token metadata + price oracle (Jupiter public lite-api, no key required)
   ========================================================================== */
(function () {
  'use strict';

  var A = (window.AURUM = window.AURUM || {});
  var J = (A.jupiter = {});

  var BASE = 'https://lite-api.jup.ag';

  function getJSON(url, timeout) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeout || 20000) : null;
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        throw e;
      });
  }

  J.getJSON = getJSON;

  /* ---------------------------------------------------------- metadata */
  function normalize(raw) {
    if (!raw) return null;
    var mint = raw.id || raw.address || raw.mint;
    if (!mint) return null;
    return {
      mint: mint,
      name: raw.name || raw.symbol || mint.slice(0, 6),
      symbol: raw.symbol || mint.slice(0, 6),
      decimals: raw.decimals != null ? raw.decimals : (raw.token_decimal != null ? raw.token_decimal : 6),
      logoURI: raw.logoURI || raw.logo_uri || '',
      tags: raw.tags || [],
      isVerified: (raw.tags || []).indexOf('verified') >= 0,
      mintAuthority: raw.mint_authority || null,
      freezeAuthority: raw.freeze_authority || null,
      holderCount: raw.holder_count || raw.holders || 0,
      liquidity: raw.liquidity || 0,
      mcap: raw.mcap || 0,
      fdv: raw.fdv || 0,
      organicScore: raw.organic_score != null ? raw.organic_score : null,
      organicLabel: raw.organic_score_label || '',
      firstPool: raw.first_pool || '',
      isHoneypot: !!raw.is_honeypot,
      audit: raw.audit || null,
      isStable: !!raw.is_stable,
      twitter: raw.twitter || '',
      telegram: raw.telegram || '',
      website: raw.website || '',
      ts: Date.now()
    };
  }

  function searchOne(mint) {
    var url = BASE + '/tokens/v2/search?query=' + encodeURIComponent(mint);
    return getJSON(url).then(function (j) {
      var arr = Array.isArray(j) ? j : (j && (j.tokens || j.data)) || [];
      if (!arr.length) return null;
      var best = null;
      for (var i = 0; i < arr.length; i++) {
        var id = arr[i].id || arr[i].address;
        if (id === mint) { best = arr[i]; break; }
      }
      return normalize(best || arr[0]);
    });
  }

  function fromTokenList(mint) {
    // Fallback: strict token list (very reliable for verified tokens)
    return getJSON('https://cdn.jsdelivr.net/gh/solana-labs/token-list@main/tokens/solana.tokenlist.json')
      .then(function (j) {
        var arr = (j && j.tokens) || [];
        for (var i = 0; i < arr.length; i++) {
          if (arr[i].address === mint) return normalize(Object.assign({}, arr[i], { id: mint }));
        }
        return null;
      });
  }

  J.fetchMeta = function (mint) {
    return searchOne(mint)
      .catch(function () { return null; })
      .then(function (m) { return m || fromTokenList(mint).catch(function () { return null; }); })
      .then(function (m) {
        if (!m) m = { mint: mint, name: mint.slice(0, 6), symbol: mint.slice(0, 6), decimals: 6, logoURI: '', tags: [], isVerified: false, ts: Date.now() };
        return m;
      });
  };

  var inflight = {};

  /** Ensure metadata exists in store for a list of mints. Returns map. */
  J.ensureMeta = function (mints) {
    var st = A.store.get();
    var missing = [];
    (mints || []).forEach(function (m) {
      var cur = st.tokens[m];
      if (!cur || (Date.now() - (cur.ts || 0) > 86400000)) missing.push(m);
    });
    if (!missing.length) return Promise.resolve();

    var uniq = missing.filter(function (m, i) { return missing.indexOf(m) === i; }).slice(0, 24);
    return Promise.all(uniq.map(function (m) {
      if (inflight[m]) return inflight[m];
      inflight[m] = J.fetchMeta(m).then(function (meta) {
        st.tokens[m] = meta;
        delete inflight[m];
        return meta;
      }).catch(function () { delete inflight[m]; });
      return inflight[m];
    }));
  };

  J.meta = function (mint) {
    try { return A.store.get().tokens[mint] || null; } catch (e) { return null; }
  };

  /* ------------------------------------------------------------ prices */
  J.fetchPrices = function (mints, force) {
    var st = A.store.get();
    var list = (mints || []).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
    if (!list.length) return Promise.resolve({});
    if (list.indexOf(R.WSOL) < 0) list.unshift(R.WSOL);

    var now = Date.now();
    if (!force) {
      var fresh = list.every(function (m) { return st.prices[m] && now - st.prices[m].ts < 25000; });
      if (fresh) return Promise.resolve(st.prices);
    }

    var ids = encodeURIComponent(list.join(','));
    return getJSON(BASE + '/price/v3?ids=' + ids)
      .catch(function () { return getJSON(BASE + '/price/v2?ids=' + ids); })
      .then(function (j) {
        var data = (j && j.data) || {};
        var updated = 0;
        Object.keys(data).forEach(function (k) {
          var row = data[k];
          var p = null;
          if (row == null) return;
          if (typeof row === 'number' || typeof row === 'string') p = parseFloat(row);
          else if (row.usdPrice != null) p = parseFloat(row.usdPrice);
          else if (row.price != null) p = parseFloat(row.price);
          if (isFinite(p) && p > 0) {
            st.prices[k] = { usd: p, ts: now };
            updated++;
          }
        });
        // make sure SOL always has a price
        if (!st.prices[R.WSOL]) st.prices[R.WSOL] = { usd: 0, ts: 0 };
        A.prices.lastUpdate = now;
        return st.prices;
      })
      .catch(function () { return st.prices; });
  };

  var R = (A.rpc = A.rpc || {});
})();
