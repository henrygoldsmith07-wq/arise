import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json';
import { REMOTE_DATA_BASE } from './src/lib/exercise3d/config.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// 3D exercise demos: stream from the pinned TalktoFit release unless a local
// subset was fetched (`npm run exercise3d:fetch` → public/exercise3d/data/),
// which is gitignored and self-hosted. VITE_ARISE_3D_DATA overrides both.
function exercise3dDataBase(){
  const override = process.env.VITE_ARISE_3D_DATA;
  if(override) return override.replace(/\/$/, '');
  if(fs.existsSync(path.join(ROOT, 'public', 'exercise3d', 'data', 'catalog.json'))) return './exercise3d/data';
  return REMOTE_DATA_BASE;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  esbuild: { legalComments: 'none' },
  // Injected for export metadata (exportPolicy.js getAppVersion) and the 3D
  // data location (src/lib/exercise3d/config.js).
  define: { __ARISE_APP_VERSION__: JSON.stringify(pkg.version), __ARISE_3D_DATA__: JSON.stringify(exercise3dDataBase()) },
  base: './',
  build: {
    // Arise already depends on modern browser primitives (IndexedDB/PWA APIs).
    // Pinning the syntax output to ES2020 avoids Vite's more conservative
    // browser-specific down-transforms without narrowing the app to a bleeding-
    // edge target. Keep bundle budgets fixed; new runtime code must fit them.
    target: 'es2020',
    // Boot keeps its <link rel="modulepreload"> tags (hostType 'html'), but
    // dynamic imports no longer carry per-chunk dependency preload lists
    // (__vite__mapDeps). Every lazy route is precached by the service worker
    // (scripts/gen-sw.cjs), so those lists only bought a cold first-visit
    // overlap while costing ~2 kB gz of file-name strings across 20+ chunks.
    modulePreload: { resolveDependencies: (_file, deps, { hostType }) => (hostType === 'html' ? deps : []) },
    minify: 'terser',
    terserOptions: { format: { comments: false }, compress: { passes: 2, pure_getters: true } },
    rollupOptions: {
      output: {
        // data.js is shared by most feature routes. Without an explicit chunk
        // Rollup hoists it into index.js, making a rarely edited 200 kB source
        // catalogue part of first paint. Keep it as a shared dependency while
        // preserving React's existing vendor grouping/compression behavior.
        //
        // `engine` groups the evidence/progression modules that only lazy
        // routes and post-boot services reach (since integrity.js stopped
        // importing export.js). One shared chunk compresses better than five
        // small ones, each repeating its own import/export headers.
        manualChunks(id){
          if(/node_modules\/(react|react-dom)\//.test(id)) return 'vendor';
          // three.js is reached only through the lazy 3D exercise player
          // (Exercise3D → player/player.ts). Its own chunk keeps the vendored
          // player code small and separately cacheable; boot never loads it.
          if(/node_modules\/three\//.test(id)) return 'three';
          if(id.endsWith('/src/lib/data.js')) return 'catalogue';
          // Tiny dependency-free helpers shared only by lazy routes that
          // already load the catalogue. As their own chunks each paid gzip
          // + import/export overhead; folding them into the catalogue saves
          // ~0.9 kB total gz JS. Boot is unchanged and every importer already
          // imports the catalogue (routes that load it early, e.g. Today, pick
          // up ~1.5 kB gz of helpers they did not need before).
          if(/\/src\/lib\/(units\.ts|experienceMode\.js|voiceCoach\.js|trainSurface\.js)$/.test(id)) return 'catalogue';
          if(/\/src\/lib\/(longitudinal|longitudinalCore|evaluation|trainingExperiments|export|exportPolicy)\.js$/.test(id)) return 'evidence';
          if(/\/src\/lib\/(progression|progressionModel|substitutions)\.js$/.test(id)) return 'engine';
          if(/\/src\/lib\/(priors|study)\.js$/.test(id)) return 'evidence-core';
          // Dependency-free leaves each reached only from lazy routes/services.
          // As ten separate chunks every one paid its own gzip warm-up and
          // import/export headers; one shared chunk is several kB smaller in
          // total. Boot is unchanged (no boot module imports them statically).
          // programmeEditor.js is NOT a leaf any more: it grew with supersets +
          // save-as-template and rides with programmeService (Train) instead,
          // keeping this shared chunk well under the largest-lazy budget.
          if(/\/src\/lib\/(storageQuota|backupState|quotaGuard|cryptoBackup|crossTabStore|xp|exercisePicker|rideAwareSchedule|readinessLog|stallDeload|demoData|historyEditor|liftGoals|calendarExport|superset|programmeName|mesocycle|schedule|snapshots)\.js$/.test(id)) return 'leaves';
          // Small settings leaves that always open together from More: one chunk
          // instead of four, each repeating gzip + import/export overhead.
          if(/\/src\/components\/(settings\/(FeedbackSettings|GuidedSettings|AppearanceAccessibilitySettings)|InstallCard)\.jsx$/.test(id)) return 'settings-lite';
          // Small lazy sheets/panels: one chunk instead of eight, each of which
          // repeated its own gzip warm-up and import/export headers.
          if(/\/src\/components\/(SetupNote|LiftGoalsCard|LiftGoalNudge|RecordsWall|NewPrCard|QuickWorkoutSheet|StorageDiagnostics|BodyweightCard|CalendarExportCard|ExerciseHistorySheet|settings\/TrainingPolicySettings|HistoryEditSheet|JargonHelp|ExerciseBrowser|NotesJournalSheet)\.jsx$/.test(id)) return 'sheets';
          // Weekly-volume view (Progress card, Today nudge) shares its set counting with the Block plan: one chunk.
          if(/\/src\/(lib\/(blockPlan|muscleVolumeHistory)\.js|components\/(BlockPlan|WeeklyVolumeCard|VolumeNudge|RecoveryMap)\.jsx)$/.test(id)) return 'volume';
          // Small lazy modules that each paid their own chunk header: one shared chunk.
          if(/\/src\/(lib\/(trainRecommendation|performance|workoutQualityReport|programmeGenerator)\.js|components\/(WhatChangedPanel|TeachingPanel)\.jsx)$/.test(id)) return 'minor';
          // Rarely-opened exports and the background sync trigger: one chunk instead of three.
          if(/\/src\/lib\/(printReport|studyExport|autoSync)\.js$/.test(id)) return 'rare';
          // CSV in/out (generic + Hevy import, Hevy export and its sheet) open together from More → Data.
          if(/\/src\/(lib\/(appCsvImport|hevyCsvImport|hevyCsvExport)\.js|components\/HevyExportSheet\.jsx)$/.test(id)) return 'csv-tools';
          return undefined;
        },
      },
    },
  },
});
