import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      'presupuestoPage.bundle.js',
      'storefrontFirebase.bundle.js',
      'adminFirebase.bundle.js',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
