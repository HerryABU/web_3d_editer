import type { ProjectDocument, ProjectScript } from '@web3d/project-model';

/** 项目是否带有需要随 HTML 输出的 GeoGebra / 自定义脚本。 */
export function hasGgbScripts(project: ProjectDocument): number {
  return (project.scripts || []).filter((script) => script.code.trim()).length;
}

/** 防止内联脚本中的 `</script>` 提前闭合 HTML 标签。 */
function safeInlineScript(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script');
}

function jsLiteral(value: string): string {
  return JSON.stringify(value);
}

/**
 * 生成自包含的 GeoGebra `ggbApplet` 兼容运行时脚本：
 * 提供 getValue / setValue / setCoords / setColor / setVisible / evalCommand 等常用 API，
 * 并按 origin 与 trigger 注册全局 JS、对象点击 / 更新脚本；错误写入 `window.web3dGgb.errors` 而不中断页面。
 */
export function buildGgbRuntimeScript(project: ProjectDocument, scripts: readonly ProjectScript[]): string {
  const seed = {
    variables: project.variables || {},
    entities: Object.values(project.scene.entities)
      .filter((entity) => entity.components.mesh || entity.components.transform)
      .map((entity) => ({
        name: entity.name,
        position: entity.components.transform?.position ?? [0, 0, 0],
      })),
  };
  const runtime = `(function () {
  if (window.__WEB3D_GGB_RUNTIME__) return window.web3dGgb;
  window.__WEB3D_GGB_RUNTIME__ = true;
  var seed = ${JSON.stringify(seed).replace(/</g, '\\u003c')};
  var objects = Object.create(null);
  var listeners = { load: [], click: Object.create(null), update: Object.create(null) };
  var errors = [];

  function ensure(label) {
    var key = String(label);
    if (!objects[key]) objects[key] = { value: 0, coords: [0, 0, 0], visible: true, color: [0, 0, 0], caption: '', labelMode: 0 };
    return objects[key];
  }
  function num(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function dispatch(list, label) {
    for (var i = 0; i < list.length; i += 1) {
      try { list[i](label); } catch (error) { errors.push(String(error)); }
    }
  }
  function fire(list, label) { dispatch(list || [], label); }
  function run(code, name) {
    try {
      // eslint-disable-next-line no-new-func
      new Function('ggbApplet', 'ggb', code + '\\n;if (typeof ggbOnInit === "function") window.ggbOnInit = ggbOnInit;')(ggbApplet, ggbApplet);
    } catch (error) {
      errors.push((name ? name + ': ' : '') + String(error));
    }
  }
  function on(event, label, fn) {
    if (event === 'load') listeners.load.push(fn);
    else {
      var bucket = event === 'update' ? listeners.update : listeners.click;
      var key = String(label);
      if (!bucket[key]) bucket[key] = [];
      bucket[key].push(fn);
    }
  }

  var ggbApplet = {
    getValue: function (label) { return ensure(label).value; },
    setValue: function (label, value) {
      ensure(label).value = num(value);
      fire(listeners.update[String(label)], label);
      return true;
    },
    getCoords: function (label) { return ensure(label).coords.slice(); },
    setCoords: function (label, x, y, z) {
      ensure(label).coords = [num(x), num(y), num(z)];
      fire(listeners.update[String(label)], label);
      return true;
    },
    setColor: function (label, r, g, b) { ensure(label).color = [num(r), num(g), num(b)]; return true; },
    setVisible: function (label, visible) { ensure(label).visible = Boolean(visible); return true; },
    hideObject: function (label) { ensure(label).visible = false; return true; },
    setCaption: function (label, caption) { ensure(label).caption = String(caption); return true; },
    setLabelMode: function (label, mode) { ensure(label).labelMode = num(mode); return true; },
    showLabel: function (label, show) { ensure(label).labelMode = show ? 0 : 2; return true; },
    setPointSize: function () { return true; },
    setLineThickness: function () { return true; },
    setSliderMin: function (label, min) { var o = ensure(label); o.min = num(min); return true; },
    setSliderMax: function (label, max) { var o = ensure(label); o.max = num(max); return true; },
    setFixed: function () { return true; },
    startAnimation: function () { return true; },
    setAnimationOn: function () { return true; },
    setAnimationOff: function () { return true; },
    updateConstruction: function () {
      Object.keys(objects).forEach(function (key) { fire(listeners.update[key], key); });
      return true;
    },
    evalCommand: function (cmd) {
      var text = String(cmd || '').trim();
      var assign = /^([\\p{L}_][\\p{L}\\p{N}_]*)\\s*=\\s*(.+)$/u.exec(text);
      if (assign) {
        var value = num(eval(String(assign[2])), 0);
        return ggbApplet.setValue(assign[1], value);
      }
      var call = /^([A-Za-z_][A-Za-z0-9_]*)\\s*\\[(.*)\\]$/.exec(text);
      if (call && call[1] === 'SetValue') {
        var parts = String(call[2]).split(',');
        if (parts.length >= 2) return ggbApplet.setValue(parts[0].trim(), num(eval(parts.slice(1).join(',')), 0));
      }
      return false;
    },
    deleteObject: function (label) { delete objects[String(label)]; return true; },
    exists: function (label) { return Object.prototype.hasOwnProperty.call(objects, String(label)); },
    getAllObjectNames: function () { return Object.keys(objects); },
    getObjectType: function (label) { return ensure(label).type || 'numeric'; },
    getObjectValue: function (label) { return ensure(label).value; },
    registerObjectUpdateListener: function (label, fn) { on('update', label, fn); },
    unregisterObjectUpdateListener: function () {},
    getOption: function () { return ''; },
    setOption: function () { return true; }
  };

  Object.keys(seed.variables).forEach(function (key) { ensure(key).value = num(seed.variables[key]); });
  seed.entities.forEach(function (entity) {
    if (entity.name) ensure(entity.name).coords = entity.position.slice();
  });

  window.ggbApplet = ggbApplet;
  window.ggb = ggbApplet;
  window.web3dGgb = { state: objects, errors: errors, run: run, on: on, runClick: function (label) { fire(listeners.click[String(label)], label); } };

  window.addEventListener('DOMContentLoaded', function () {
    dispatch(listeners.load, '');
    if (typeof window.ggbOnInit === 'function') {
      try { window.ggbOnInit(); } catch (error) { errors.push('ggbOnInit: ' + String(error)); }
    }
    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('[data-ggb-label]') : null;
      if (target) window.web3dGgb.runClick(target.getAttribute('data-ggb-label'));
    });
  });
  return window.web3dGgb;
})();`;

  const registrations = scripts
    .filter((script) => script.executable.trim())
    .map((script) => {
      const code = safeInlineScript(script.executable.trim());
      if (script.event === 'load') {
        return `window.web3dGgb.run(${jsLiteral(code)}, ${jsLiteral(script.name)});`;
      }
      return `window.web3dGgb.on(${jsLiteral(script.event)}, ${jsLiteral(script.label ?? '')}, function () {\n  window.web3dGgb.run(${jsLiteral(code)}, ${jsLiteral(script.name)});\n});`;
    })
    .join('\n');

  return `${runtime}\n${registrations}\n`;
}
