// This file extends the AdapterConfig type from "@types/iobroker"

import type { Settings } from './settings';

// Augment the globally declared type ioBroker.AdapterConfig
declare global {
    namespace ioBroker {
        // what is stored may be older than this version or edited by hand: read it with readSettings
        interface AdapterConfig extends Partial<Settings> {}
    }
}

// this is required so the above AdapterConfig is found by TypeScript / type checking
export {};
