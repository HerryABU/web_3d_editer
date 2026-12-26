/**
 * 发布 HTML 中交互控件的轻量绑定脚本（原生 JS，无依赖）：
 * 下拉 / 输入 / 复选 / 滑块变化后写入 window.web3dVariables、同步 ggbApplet 变量与动态公式显示，
 * 并派发 web3d:variable-change 事件供宿主脚本联动。
 */
export const CONTROLS_SCRIPT = `(function () {
  function toNumber(value) {
    if (typeof value === 'boolean') return value ? 1 : 0;
    var n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  function syncDynamic() {
    document.querySelectorAll('[data-dynamic-text]').forEach(function (el) {
      var tpl = el.getAttribute('data-dynamic-text') || '';
      el.textContent = tpl.replace(/\\{([\\p{L}_][\\p{L}\\p{N}_]*)\\}/gu, function (whole, key) {
        var v = window.web3dVariables[key];
        return v === undefined ? whole : String(v);
      });
    });
  }
  document.addEventListener('input', function (event) {
    var el = event.target;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-control-var')) return;
    var key = el.getAttribute('data-control-var');
    if (!key) return;
    var value = el.type === 'checkbox' ? (el.checked ? 1 : 0)
      : el.type === 'range' ? Number(el.value)
      : el.value;
    var out = el.parentElement && el.parentElement.querySelector('output');
    if (out) out.textContent = String(value);
    window.web3dVariables[key] = toNumber(value);
    if (window.ggbApplet && typeof window.ggbApplet.setValue === 'function') {
      try { window.ggbApplet.setValue(key, toNumber(value)); } catch (error) { /* ignore */ }
    }
    syncDynamic();
    document.dispatchEvent(new CustomEvent('web3d:variable-change', { detail: { name: key, value: window.web3dVariables[key] } }));
  });
  window.web3dVariables = window.web3dVariables || {};
})();`;
