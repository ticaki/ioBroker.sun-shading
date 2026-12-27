import config from '@iobroker/ox-config';

export default {
    ...config,
    ignorePatterns: [
        '.dev-server/',
        '.claude/',
        'admin/',
        'build/',
        '.vscode/',
        'test/',
        '*.config.mjs',
        '**/adapter-config.d.ts',
    ],
    rules: {
        'require-await': 'off',
        'typescript/require-await': 'error',
    },
};
