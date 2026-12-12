// The app's CSP (script-src 'self') blocks Playwright's string-eval predicate in waitForFunction; poll with evaluate instead.
module.exports = w => { w.waitForFunction = async (fn, arg, opts = {}) => { const end = Date.now() + (opts.timeout || 30000);
  for (;;) { const v = await w.evaluate(fn, arg); if (v) return v; if (Date.now() > end) throw new Error('waitForFunction timed out: ' + fn); await new Promise(r => setTimeout(r, 100)); } }; return w; };
