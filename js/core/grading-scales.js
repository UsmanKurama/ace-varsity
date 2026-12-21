/* Grading policies + pure CGPA maths. Add an institution by adding an entry to SCALES. */
(function (root) {
  function g(a) { return a.map(function (x) { return { letter: x[0], min: x[1], point: x[2] }; }); }
  function c(a) { return a.map(function (x) { return { key: x[0], min: x[1], label: x[2], range: x[3], icon: x[4] }; }); }
  var SCALES = {
    '5': { max: 5, name: '5.0 scale', repeatPolicy: 'all', targets: ['first', 'upper'],
      grades: g([['A',70,5],['B',60,4],['C',50,3],['D',45,2],['E',40,1],['F',0,0]]),
      classes: c([['first',4.5,'First Class','4.50 – 5.00','fa-trophy'],['upper',3.5,'Second Class Upper','3.50 – 4.49','fa-medal'],['lower',2.4,'Second Class Lower','2.40 – 3.49','fa-award'],['third',1.5,'Third Class','1.50 – 2.39','fa-book'],['pass',1,'Pass','1.00 – 1.49','fa-circle-check'],['fail',0,'Fail','Below 1.00','fa-circle-xmark']]) },
    '4': { max: 4, name: '4.0 scale', repeatPolicy: 'all', targets: ['first', 'upper'],
      grades: g([['A',75,4],['AB',70,3.5],['B',65,3.25],['BC',60,3],['C',55,2.75],['CD',50,2.5],['D',45,2.25],['E',40,2],['F',0,0]]),
      classes: c([['first',3.5,'Distinction','3.50 – 4.00','fa-trophy'],['upper',3,'Upper Credit','3.00 – 3.49','fa-medal'],['lower',2.5,'Lower Credit','2.50 – 2.99','fa-award'],['pass',2,'Pass','2.00 – 2.49','fa-circle-check'],['fail',0,'Fail','0.00 – 1.99','fa-circle-xmark']]) }
  };
  function r2(n) { return Math.round(n * 100 + 1e-7) / 100; }
  function classify(s, v) { v = r2(v); return s.classes.filter(function (k) { return v >= k.min; })[0] || s.classes[s.classes.length - 1]; }
  /* Required GPA over `rem` units so the final CGPA reaches `target`. */
  function need(s, cgpa, done, rem, target) {
    if (![cgpa, done, rem, target].every(isFinite) || cgpa < 0 || cgpa > s.max || done < 0 || rem <= 0) return null;
    var raw = (target * (done + rem) - cgpa * done) / rem;
    return { gpa: Math.max(0, Math.ceil(raw * 100 - 1e-7) / 100), possible: raw <= s.max + 1e-9, secured: raw <= 0, best: (cgpa * done + s.max * rem) / (done + rem) };
  }
  /* policy: 'all' counts every attempt; 'latest' / 'best' keep one attempt per course name. */
  function applyRepeats(list, policy) {
    if (policy === 'all') return list;
    var seen = {}, out = [];
    list.forEach(function (x) {
      var k = String(x.title || '').replace(/\s+/g, '').toUpperCase();
      if (!k) return out.push(x);
      if (!(k in seen)) { seen[k] = out.length; out.push(x); }
      else if (policy === 'latest' || x.point > out[seen[k]].point) out[seen[k]] = x;
    });
    return out;
  }
  var api = { SCALES: SCALES, classify: classify, need: need, applyRepeats: applyRepeats };
  if (typeof module !== 'undefined') module.exports = api; else root.AVGrading = api;
})(this);
