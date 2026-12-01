import js from '@eslint/js';
import ts from 'typescript-eslint';
export default ts.config(
  { ignores: ['**/*.js', 'cloudfunctions/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: [
      'shared/**/*.ts',
      'server/domain/**/*.ts',
      'server/application/**/*.ts',
      'miniprogram/view-models/**/*.ts',
    ],
    rules: { 'no-restricted-globals': ['error', 'wx', 'Page', 'App', 'Component'] },
  },
);
