/* ==========================================================================
   AURUM — charts.js
   Dependency-free SVG charts
   ========================================================================== */
(function () {
  'use strict';

  var A = (window.AURUM = window.AURUM || {});
  var C = (A.charts = {});

  function scale(points, w, h, pad) {
    var vs = points.map(function (p) { return p.v; });
    var min = Math.min.apply(null, vs);
    var max = Math.max.apply(null, vs);
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { min -= Math.abs(min) * 0.05 || 1; max += Math.abs(max) * 0.05 || 1; }
    var span = max - min;
    return {
      x: function (i) { return pad + (i / Math.max(1, points.length - 1)) * (w - pad * 2); },
      y: function (v) { return pad + (1 - (v - min) / span) * (h - pad * 2); },
      min: min,
      max: max
    };
  }

  C.area = function (points, opts) {
    opts = opts || {};
    if (!points || points.length < 2) {
      return '<div class="empty"><b>بانتظار البيانات</b>سيظهر منحنى الحقوق بعد أول مزامنة</div>';
    }
    var w = opts.w || 900, h = opts.h || 220, pad = 10;
    var s = scale(points, w, h, pad);
    var line = '';
    points.forEach(function (p, i) {
      line += (i === 0 ? 'M' : 'L') + s.x(i).toFixed(2) + ' ' + s.y(p.v).toFixed(2) + ' ';
    });
    var area = line + 'L' + s.x(points.length - 1).toFixed(2) + ' ' + h + ' L' + s.x(0).toFixed(2) + ' ' + h + ' Z';
    var up = points[points.length - 1].v >= points[0].v;
    var col = up ? '#2FD79B' : '#FF5C7A';
    var id = 'ga' + Math.random().toString(36).slice(2, 8);

    var last = points[points.length - 1];
    var dot = '<circle cx="' + s.x(points.length - 1).toFixed(2) + '" cy="' + s.y(last.v).toFixed(2) +
      '" r="3.5" fill="' + col + '" stroke="#0A0E16" stroke-width="2"/>';

    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + col + '" stop-opacity="0.30"/>' +
      '<stop offset="70%" stop-color="' + col + '" stop-opacity="0.05"/>' +
      '<stop offset="100%" stop-color="' + col + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      dot +
      '</svg>';
  };

  C.spark = function (values, opts) {
    opts = opts || {};
    if (!values || values.length < 2) return '';
    var w = opts.w || 120, h = opts.h || 34, pad = 3;
    var pts = values.map(function (v) { return { v: v }; });
    var s = scale(pts, w, h, pad);
    var line = '';
    pts.forEach(function (p, i) {
      line += (i === 0 ? 'M' : 'L') + s.x(i).toFixed(2) + ' ' + s.y(p.v).toFixed(2) + ' ';
    });
    var up = pts[pts.length - 1].v >= pts[pts.length - 1].v;
    var col = opts.color || (values[values.length - 1] >= values[0] ? '#2FD79B' : '#FF5C7A');
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      '</svg>';
  };

  C.donut = function (segments, opts) {
    opts = opts || {};
    var size = opts.size || 132;
    var stroke = opts.stroke || 16;
    var r = (size - stroke) / 2;
    var circ = 2 * Math.PI * r;
    var total = segments.reduce(function (a, b) { return a + b.value; }, 0) || 1;
    var off = 0;
    var inner = '';
    segments.forEach(function (seg) {
      var len = (seg.value / total) * circ;
      inner += '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="none" stroke="' + seg.color + '" stroke-width="' + stroke + '" stroke-dasharray="' + Math.max(0, len - 3) + ' ' + (circ - Math.max(0, len - 3)) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')" stroke-linecap="butt"/>';
      off += len;
    });
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">' + inner + '</svg>';
  };

  C.bars = function (values, opts) {
    opts = opts || {};
    if (!values || !values.length) return '';
    var w = opts.w || 200, h = opts.h || 40;
    var max = Math.max.apply(null, values.map(Math.abs)) || 1;
    var bw = w / values.length;
    var out = '';
    values.forEach(function (v, i) {
      var bh = Math.max(1, (Math.abs(v) / max) * h);
      var col = v >= 0 ? '#2FD79B' : '#FF5C7A';
      out += '<rect x="' + (i * bw + 0.5).toFixed(2) + '" y="' + (h - bh).toFixed(2) + '" width="' + Math.max(1, bw - 1).toFixed(2) + '" height="' + bh.toFixed(2) + '" rx="1" fill="' + col + '" opacity="0.8"/>';
    });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="width:100%;height:' + h + 'px;display:block">' + out + '</svg>';
  };
})();
