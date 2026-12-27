// Only for looking at the components without a running admin: `npm run preview`, then open /preview.html.
// The plan comes from a file outside the repository, named in SUN_SHADING_PLAN; it is served, never copied.
import react from '@vitejs/plugin-react';
import { createReadStream, existsSync } from 'node:fs';
import type { Plugin } from 'vite';

const planFile = process.env.SUN_SHADING_PLAN ?? '';

const servePlan: Plugin = {
    name: 'sun-shading-preview-plan',
    configureServer(server) {
        server.middlewares.use('/__plan/data.json', (_req, res) => {
            if (!planFile || !existsSync(planFile)) {
                res.statusCode = 404;
                res.end('set SUN_SHADING_PLAN to a data.json of home3d');
                return;
            }
            res.setHeader('Content-Type', 'application/json');
            createReadStream(planFile).pipe(res);
        });
    },
};

export default {
    plugins: [react(), servePlan],
    server: { host: '127.0.0.1', port: 5199, fs: { allow: ['..'] } },
};
