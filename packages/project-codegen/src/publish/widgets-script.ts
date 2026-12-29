/**
 * 发布 HTML 中内置组件的原生 JS 交互层（无依赖）：
 * 对话框开关、标签页切换、单选/多行输入变量同步、进度条随变量变化。
 */
export const WIDGETS_SCRIPT = `(function () {
  function toNumber(value) {
    if (typeof value === 'boolean') return value ? 1 : 0;
    var n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  function syncProgress(name, value) {
    document.querySelectorAll('[data-widget-progress="' + name + '"]').forEach(function (bar) {
      var n = Math.max(0, Math.min(100, Number(value) || 0));
      bar.setAttribute('value', String(n));
      var out = bar.parentElement && bar.parentElement.querySelector('output');
      if (out) out.textContent = String(n) + '%';
    });
  }
  document.addEventListener('click', function (event) {
    var el = event.target;
    if (!el || !el.closest) return;
    var action = el.getAttribute('data-widget-action');
    if (action === 'dialog-open') {
      var box = el.closest('[data-widget="dialog"]');
      var backdrop = box && box.querySelector('.blk-dialog-backdrop');
      if (backdrop) backdrop.hidden = false;
      return;
    }
    if (action === 'dialog-close') {
      var backdrop = el.closest('.blk-dialog-backdrop');
      if (backdrop) backdrop.hidden = true;
      return;
    }
    if (action === 'dialog-backdrop' && el.classList.contains('blk-dialog-backdrop')) {
      el.hidden = true;
      return;
    }
    var tabBtn = el.closest('[data-tab-index]');
    if (tabBtn) {
      var tabs = tabBtn.closest('[data-widget="tabs"]');
      if (!tabs) return;
      var index = tabBtn.getAttribute('data-tab-index');
      tabs.querySelectorAll('[data-tab-index]').forEach(function (btn) {
        btn.classList.toggle('active', btn === tabBtn);
      });
      tabs.querySelectorAll('[data-tab-panel]').forEach(function (panel) {
        panel.hidden = panel.getAttribute('data-tab-panel') !== index;
      });
    }
  });
  document.addEventListener('change', function (event) {
    var el = event.target;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-control-var')) return;
    var key = el.getAttribute('data-control-var');
    if (!key) return;
    var value = el.type === 'radio' ? el.value : el.value;
    window.web3dVariables = window.web3dVariables || {};
    window.web3dVariables[key] = toNumber(value);
    syncProgress(key, value);
    document.dispatchEvent(new CustomEvent('web3d:variable-change', { detail: { name: key, value: window.web3dVariables[key] } }));
  });
  document.addEventListener('web3d:variable-change', function (event) {
    var detail = event.detail || {};
    if (detail.name) syncProgress(detail.name, detail.value);
  });
})();`;
