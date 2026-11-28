import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

// The desktop shell draws its own caption buttons (titleBarOverlay). Mark the
// document so CSS can turn the top bar into a window drag region, then ask the
// shell exactly how wide the native buttons are and reserve that corner — so
// the close/minimise/maximise buttons never sit on top of our own UI.
// The browser build is untouched.
type CaptionInset = { width: number; height: number; side: 'right' | 'left' };

function applyCaptionInset(inset: CaptionInset | null): void {
  if (!inset || !inset.width) return;
  const root = document.documentElement;
  root.dataset.shell = 'desktop';
  root.style.setProperty('--caption-inset', `${Math.round(inset.width)}px`);
  root.style.setProperty('--caption-height', `${Math.round(inset.height)}px`);
  root.dataset.captionSide = inset.side;
}

if (typeof navigator !== 'undefined' && /\bElectron\//.test(navigator.userAgent)) {
  document.documentElement.dataset.shell = 'desktop';
  const bridge = (window as { daming?: { captionInset?: () => Promise<CaptionInset> } }).daming;
  if (bridge?.captionInset) {
    void bridge.captionInset().then(applyCaptionInset).catch(() => undefined);
    window.addEventListener('resize', () => {
      void bridge.captionInset?.().then(applyCaptionInset).catch(() => undefined);
    });
  }
}

async function boot(): Promise<void> {
  // Qoder Sites 的设计预览会以生产模式从源码直接构建，并带上 __design 令牌；
  // 公开站与桌面版分别由 .env.demo 和 Host 登录控制，不应受影响。
  const designPreview = !/\bElectron\//.test(navigator.userAgent)
    && new URLSearchParams(location.search).has('__design');
  if (import.meta.env.VITE_DAMING_DEMO === '1' || designPreview) {
    const { installDemoApi } = await import('./demo/install.ts');
    installDemoApi();
  }
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing root element');
  createRoot(root).render(<App />);
}

void boot();