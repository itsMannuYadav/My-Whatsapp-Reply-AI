// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-e2e/**',
      'release/**',
      'reports/**',
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      // The website is a separate Next.js app with its own lint/typecheck.
      'website/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, ...globals.serviceworker, chrome: 'readonly' },
    },
    rules: {
      // Security: no dynamic code execution, no HTML string injection. Everything that renders
      // WhatsApp messages or model output builds DOM nodes and sets textContent.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        { object: 'document', property: 'write', message: 'document.write is forbidden.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "AssignmentExpression[left.property.name='innerHTML']",
          message: 'Assigning innerHTML is forbidden; build DOM nodes instead.',
        },
        {
          selector: "AssignmentExpression[left.property.name='outerHTML']",
          message: 'Assigning outerHTML is forbidden; build DOM nodes instead.',
        },
        {
          selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
          message: 'insertAdjacentHTML is forbidden; build DOM nodes instead.',
        },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
