import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { withLightTheme } from './scripts/lightTheme';

/** 어두운 화면 CSS에 밝은 화면 짝을 자동으로 붙인다 (scripts/lightTheme.ts) */
function lightTheme(): Plugin {
  const target = /src[\\/]ui[\\/](styles|hud[\\/]hud|term[\\/]term|brief[\\/]brief|macro[\\/]macro|chiral[\\/]chiral)\.css$/;
  return {
    name: 'nacsq-light-theme',
    enforce: 'pre',
    transform(code, id) {
      if (!target.test(id.split('?')[0])) return null;
      return { code: withLightTheme(code), map: null };
    },
  };
}

export default defineConfig({
  plugins: [lightTheme(), react()],
  base: './',
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 120_000,
  },
});
