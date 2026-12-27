import config from '@iobroker/ox-config/oxfmt.config.mjs';

export default {
    ...config,
    ignorePatterns: [
        ...config.ignorePatterns,
        '.dev-server/',
        'admin/',
        'build/',
        'src-admin/build/',
        'test/',
        // taken over unchanged from home3d
        'src/lib/home3d/walls.ts',
        'src/lib/home3d/roof-sections.ts',
    ],
};
