/* Excel (.xlsx) import: converts the first worksheet to CSV text, which the app's existing, tested CSV parser
   then reads (same header detection, duplicate detection and validation as a CSV import).
   Pure JavaScript, no library, no network. Only .xlsx (not old .xls). Formulas are never evaluated:
   the cached value stored in the file is used. */
(function (g) {
  'use strict';
  var MAX_ENTRY = 60e6, MAX_ROWS = 200000, MAX_COLS = 200;

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  async function inflate(raw) {
    var ds = new DecompressionStream('deflate-raw');
    var w = ds.writable.getWriter(); w.write(raw); w.close();
    var rd = ds.readable.getReader(), parts = [], n = 0;
    for (;;) {
      var r = await rd.read(); if (r.done) break;
      n += r.value.length; if (n > MAX_ENTRY) throw new Error('The Excel file is too large to read safely.');
      parts.push(r.value);
    }
    var out = new Uint8Array(n), p = 0; parts.forEach(function (c) { out.set(c, p); p += c.length; });
    return out;
  }

  function zipIndex(b) {
    var e = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This is not a valid .xlsx file.');
    var n = u16(b, e + 10), o = u32(b, e + 16), map = {};
    if (n > 5000) throw new Error('This Excel file has an unusual structure.');
    for (var k = 0; k < n; k++) {
      if (u32(b, o) !== 0x02014b50) throw new Error('This is not a valid .xlsx file.');
      var meth = u16(b, o + 10), csz = u32(b, o + 20), usz = u32(b, o + 24), nl = u16(b, o + 28), xl = u16(b, o + 30), cl = u16(b, o + 32), lo = u32(b, o + 42);
      var name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + nl));
      map[name] = { meth: meth, csz: csz, usz: usz, lo: lo };
      o += 46 + nl + xl + cl;
    }
    return map;
  }

  async function entry(b, map, name) {
    var m = map[name]; if (!m) return null;
    if (m.usz > MAX_ENTRY) throw new Error('The Excel file is too large to read safely.');
    var lo = m.lo; if (u32(b, lo) !== 0x04034b50) throw new Error('This is not a valid .xlsx file.');
    var start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), raw = b.subarray(start, start + m.csz);
    var data = m.meth === 0 ? raw : m.meth === 8 ? await inflate(raw) : null;
    if (!data) throw new Error('Unsupported compression in this Excel file.');
    return new TextDecoder('utf-8').decode(data);
  }

  function unent(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (_, e) {
      if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'quot') return '"'; if (e === 'apos') return "'";
      var c = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : '';
    });
  }
  function textOf(x) { var o = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m; while ((m = re.exec(x))) o += m[1]; return unent(o); }

  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref); if (!m) return -1; var n = 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64; return n - 1; }

  var BUILTIN_DATE = {}; [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58].forEach(function (i) { BUILTIN_DATE[i] = 1; });

  function dateStyles(styles) {
    var set = {}; if (!styles) return set;
    var custom = {}, re = /<numFmt\s[^>]*?numFmtId="(\d+)"[^>]*?formatCode="([^"]*)"/g, m;
    while ((m = re.exec(styles))) {
      var f = unent(m[2]).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      if (/[dmyh]/i.test(f) && !/^[#0.,%\s]*$/.test(f)) custom[m[1]] = 1;
    }
    var xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles); if (!xfs) return set;
    var i = 0, xr = /<xf\s[^>]*?numFmtId="(\d+)"/g;
    var all = xfs[1].match(/<xf\b[^>]*>/g) || [];
    all.forEach(function (tag, idx) { var n = /numFmtId="(\d+)"/.exec(tag); if (n && (BUILTIN_DATE[n[1]] || custom[n[1]])) set[idx] = 1; });
    return set;
  }

  function serialToISO(v) {
    var d = Math.floor(v); if (!(d >= 1 && d < 2958466)) return null;
    var t = new Date(Date.UTC(1899, 11, 30) + d * 864e5);
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
  }

  function q(s) { return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  async function xlsxToCsv(buffer) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read Excel files. Save the sheet as CSV instead.');
    var b = new Uint8Array(buffer), map = zipIndex(b);
    if (map['xl/encryptedpackage'] || map['EncryptedPackage']) throw new Error('Password-protected Excel files are not supported. Remove the password or save as CSV.');
    var wb = await entry(b, map, 'xl/workbook.xml'); if (wb === null) throw new Error('This is not a valid .xlsx file.');
    var sheetPath = 'xl/worksheets/sheet1.xml', sm = /<sheet\b[^>]*?r:id="([^"]+)"/.exec(wb), rels = await entry(b, map, 'xl/_rels/workbook.xml.rels');
    if (sm && rels) {
      var rr = new RegExp('<Relationship\\b[^>]*?>', 'g'), t;
      while ((t = rr.exec(rels))) { if (t[0].indexOf('Id="' + sm[1] + '"') > -1) { var tg = /Target="([^"]+)"/.exec(t[0]); if (tg) sheetPath = tg[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'); } }
    }
    var sheet = await entry(b, map, sheetPath); if (sheet === null) throw new Error('Could not find a worksheet in this Excel file.');
    var sst = await entry(b, map, 'xl/sharedStrings.xml'), strings = [];
    if (sst) { var sr = /<si\b[^>]*>([\s\S]*?)<\/si>/g, s; while ((s = sr.exec(sst))) strings.push(textOf(s[1])); }
    var dst = dateStyles(await entry(b, map, 'xl/styles.xml')), rows = [], rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g, rm;
    while ((rm = rowRe.exec(sheet))) {
      if (rows.length >= MAX_ROWS) throw new Error('This sheet has too many rows. Split it into smaller files.');
      var cells = [], cr = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c, pos = 0;
      while ((c = cr.exec(rm[1]))) {
        var at = c[1], body = c[2] || '', ref = /\br="([A-Z]+\d+)"/.exec(at), ty = /\bt="(\w+)"/.exec(at), st = /\bs="(\d+)"/.exec(at);
        var ix = ref ? colIdx(ref[1]) : pos; if (ix < 0 || ix >= MAX_COLS) { pos++; continue; } pos = ix + 1;
        var v = /<v>([\s\S]*?)<\/v>/.exec(body), val = '';
        if (ty && ty[1] === 's') val = v ? (strings[+v[1]] || '') : '';
        else if (ty && ty[1] === 'inlineStr') val = textOf(body);
        else if (ty && (ty[1] === 'str' || ty[1] === 'e')) val = v ? unent(v[1]) : '';
        else if (ty && ty[1] === 'b') val = v && v[1] === '1' ? 'TRUE' : 'FALSE';
        else if (v) {
          var n = parseFloat(v[1]);
          if (isFinite(n)) val = st && dst[st[1]] ? (serialToISO(n) || String(n)) : String(+n.toFixed(2) === n ? n : +n.toFixed(4));
        }
        cells[ix] = val;
      }
      var out = []; for (var i = 0; i < cells.length; i++) out.push(q(cells[i] === undefined ? '' : cells[i]));
      rows.push(out.join(','));
    }
    if (!rows.length) throw new Error('The first worksheet of this Excel file is empty.');
    return rows.join('\n');
  }
  g.xlsxToCsv = xlsxToCsv;
})(typeof window !== 'undefined' ? window : globalThis);
