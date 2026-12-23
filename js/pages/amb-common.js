window.Amb = {
  chart: function (title, pairs) {
    var box = document.createElement('figure'), top = Math.max.apply(null, pairs.map(function (p) { return p[1]; }).concat(1));
    box.append(Object.assign(document.createElement('figcaption'), { textContent: title }));
    pairs.forEach(function (p) {
      var row = document.createElement('div'), m = Object.assign(document.createElement('meter'), { max: top, value: p[1] });
      row.append(p[0] + ' ', m, ' ' + p[1]); box.append(row);
    });
    return box;
  },
  upload: async function (sb, folder, file) {
    var path = folder + '/' + Date.now() + '-' + file.name.replace(/[^\w.]+/g, '_');
    var r = await sb.storage.from('ambassador-files').upload(path, file); if (r.error) throw r.error; return 'file:' + path;
  },
  link: function (sb, url, text) {
    if (url.indexOf('file:') !== 0) return Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener', textContent: text });
    return Object.assign(document.createElement('button'), { type: 'button', className: 'rw-btn', textContent: text, onclick: async function () {
      var r = await sb.storage.from('ambassador-files').createSignedUrl(url.slice(5), 120, { download: true }); if (r.data) location.href = r.data.signedUrl; } });
  },
  csv: function (name, rows) {
    var text = rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name }).click();
  }
};
