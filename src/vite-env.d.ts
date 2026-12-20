/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SCORECARD_SOURCE?: 'mock' | 'api';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
