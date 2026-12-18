/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STATIC_ONLINE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
