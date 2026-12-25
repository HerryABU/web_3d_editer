/** 应用菜单的纯描述结构（不直接依赖 electron，便于单测）。 */
export interface MenuSpec {
  label?: string;
  role?: string;
  type?: 'separator' | 'normal' | 'submenu';
  accelerator?: string;
  click?: () => void;
  submenu?: MenuSpec[];
}

export type MenuAction = 'about';

export interface MenuOptions {
  platform: string;
  appName?: string;
  onAction: (action: MenuAction) => void;
}

/** 生成中文桌面菜单：文件 / 编辑 / 视图 / 帮助（macOS 额外带应用菜单）。 */
export function buildMenuTemplate(options: MenuOptions): MenuSpec[] {
  const isMac = options.platform === 'darwin';
  const appName = options.appName || 'Web3D Studio';
  const template: MenuSpec[] = [];

  if (isMac) {
    template.push({
      label: appName,
      submenu: [
        { role: 'about', label: `关于 ${appName}` },
        { type: 'separator' },
        { role: 'hide', label: '隐藏' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '显示全部' },
        { type: 'separator' },
        { role: 'quit', label: `退出 ${appName}` },
      ],
    });
  }

  template.push(
    {
      label: '文件(&F)',
      submenu: [
        ...(isMac ? [] : [{ label: `关于 ${appName}`, click: () => options.onAction('about') }, { type: 'separator' as const }]),
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑(&E)',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图(&V)',
      submenu: [
        { role: 'reload', label: '重新加载编辑器' },
        { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
    {
      label: '帮助(&H)',
      submenu: [
        { label: '快捷键与说明', click: () => options.onAction('about') },
      ],
    },
  );

  return template;
}
