export const DEMO_MODE: boolean =
  (import.meta.env ? import.meta.env.VITE_DEMO_MODE : undefined) !== 'false';
