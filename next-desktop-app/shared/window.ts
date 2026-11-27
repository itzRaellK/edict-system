export type Theme = 'dark-gray' | 'dark-blue' | 'light';

export interface WindowState { maximized: boolean }

export interface WindowBridge {
  getState(): Promise<WindowState>;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  setTheme(theme: Theme): Promise<void>;
  onStateChanged(callback: (state: WindowState) => void): () => void;
}
