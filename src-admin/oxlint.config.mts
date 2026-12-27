import { reactConfig } from '@iobroker/ox-config';

export default {
    ...reactConfig,
    // options are only accepted in the config of the root directory
    options: undefined,
    ignorePatterns: ['.__mf__temp/', 'build/', '*.config.mjs', 'copy-to-admin.mjs'],
    rules: {
        'react/react-in-jsx-scope': 'off',
        // the views drive three.js, timers and observers from effects, which these rules do not allow
        'react/set-state-in-effect': 'off',
        'react/immutability': 'off',
        'react/refs': 'off',
        'jsdoc/require-param': 'off',
        'jsdoc/require-param-description': 'off',
        'jsdoc/require-returns-description': 'off',
    },
};
