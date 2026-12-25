import { useEffect, useRef } from 'react';
import type { ConsoleEntry } from '../app/editor-state.ts';

export interface PreviewPaneProps {
  html: string | null;
  onError: (entry: ConsoleEntry) => void;
}

export function PreviewPane({ html, onError }: PreviewPaneProps) {
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'preview-error') {
        onErrorRef.current({ level: 'error', text: `${data.message}\n${data.stack || ''}` });
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  return (
    <div className="preview-pane">
      {html ? (
        <iframe
          title="preview"
          srcDoc={html}
          sandbox="allow-scripts allow-same-origin"
          className="preview-iframe"
        />
      ) : (
        <div className="preview-placeholder">点击顶部「运行预览」编译并执行生成代码</div>
      )}
    </div>
  );
}
