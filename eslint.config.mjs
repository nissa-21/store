import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      'githubQuotes.js',
      'public/githubQuotes.js',
      'presupuestoPage.bundle.js',
      'public/presupuestoPage.bundle.js',
      'storefrontFirebase.bundle.js',
      'public/storefrontFirebase.bundle.js',
      'adminFirebase.bundle.js',
      'public/adminFirebase.bundle.js',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
