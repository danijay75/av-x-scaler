/// <reference types="vite/client" />
import type { AvXscalerApi } from '../preload/index';

declare global {
  interface Window {
    avXscaler: AvXscalerApi;
  }
}

export {};
