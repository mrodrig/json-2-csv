const js = require('@eslint/js');
const { FlatCompat } = require('@eslint/eslintrc');

const compat = new FlatCompat({
    baseDirectory: __dirname,
    recommendedConfig: js.configs.recommended,
});

module.exports = [
    {
        ignores: ['lib/**/*'],
    },
    ...compat.config({
        env: {
            es2022: true,
            node: true,
            mocha: true,
        },
        parserOptions: {
            ecmaVersion: 13,
            sourceType: 'module',
            tsconfigRootDir: __dirname,
        },
        extends: [
            'eslint:recommended',
            'plugin:import-x/errors',
            'plugin:import-x/warnings',
            'plugin:import-x/typescript',
            'plugin:@typescript-eslint/recommended',
        ],
        parser: '@typescript-eslint/parser',
        plugins: [
            '@typescript-eslint',
            'import-x',
        ],
        rules: {
            indent: [
                'error', 4, {
                    SwitchCase: 1,
                },
            ],
            'linebreak-style': 0,
            quotes: ['error', 'single'],
            semi: ['error', 'always'],
            'no-var': 'error',
            'no-useless-assignment': 'off',
            'no-shadow-restricted-names': 'off',
            'no-console': 0,
            'arrow-body-style': [0, 'always'],
            'max-len': 0,
            camelcase: 1,
            'import-x/no-unresolved': [
                'error', {
                    ignore: ['^firebase-admin/.+'],
                },
            ],
            '@typescript-eslint/consistent-type-definitions': 'warn',
            '@typescript-eslint/no-require-imports': 'off',
            '@typescript-eslint/no-unused-vars': [
                'error', {
                    caughtErrors: 'none',
                },
            ],
        },
    }),
];
