/**
 * Development only: shows the components without a running admin, with a socket that is made up. Started with
 * `npm run preview` (see vite.preview.config.ts); not part of what the admin loads.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Box, CssBaseline, Tab, Tabs, ThemeProvider } from '@mui/material';
import { I18n, Theme } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import de from '../../admin/i18n/de.json';
import en from '../../admin/i18n/en.json';
import SensorTable from './SensorTable';
import ShadingEditor from './ShadingEditor';
import WindowTable from './WindowTable';

const query = new URLSearchParams(window.location.search);
const lang = query.get('lang') === 'en' ? 'en' : 'de';
const themeType = query.get('theme') === 'dark' ? 'dark' : 'light';
const theme = Theme(themeType);
const STORE = 'sun-shading-preview-native';

I18n.setLanguage(lang);
I18n.extendTranslations(lang === 'de' ? de : en, lang);

/** Answers what the components ask the admin for, from one project file. */
const socket = {
    getAdapterInstances: (): Promise<{ _id: string }[]> => Promise.resolve([{ _id: 'system.adapter.home3d.0' }]),
    readDir: (): Promise<{ file: string; isDir: boolean }[]> => Promise.resolve([{ file: 'default', isDir: true }]),
    fileExists: (): Promise<boolean> => Promise.resolve(true),
    getObject: (): Promise<unknown> => Promise.resolve({ common: { unit: 'lx' } }),
    getState: (_id: string): Promise<{ val: unknown }> =>
        Promise.resolve({
            val: _id.endsWith('.info.timezone')
                ? query.get('zone')
                : _id.endsWith('.info.sensors')
                  ? '{"a.0.lux":true}'
                  : 14000,
        }),
    readFile: async (): Promise<{ file: string; mimeType: string }> => {
        const answer = await fetch('/__plan/data.json');
        if (!answer.ok) {
            throw new Error(await answer.text());
        }
        return { file: await answer.text(), mimeType: 'application/json' };
    },
};

function Preview(): React.JSX.Element {
    const [tab, setTab] = React.useState(0);
    const [native, setNative] = React.useState<Record<string, unknown>>(() => {
        try {
            return JSON.parse(window.localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
        } catch {
            return {};
        }
    });
    const [saved] = React.useState(native);
    const props = {
        oContext: {
            adapterName: 'sun-shading',
            instance: 0,
            socket,
            theme,
            themeType,
            _themeName: themeType,
            isFloatComma: lang === 'de',
            dateFormat: 'DD.MM.YYYY',
            forceUpdate: () => undefined,
            systemConfig: {
                language: lang,
                latitude: Number(query.get('lat') ?? 50.9),
                longitude: Number(query.get('lon') ?? 6.9),
            },
        },
        alive: true,
        common: {},
        data: native,
        originalData: saved,
        schema: { type: 'custom', xs: 12 },
        attr: '_preview',
        onChange: (data: Record<string, unknown>) => {
            setNative(data);
            window.localStorage.setItem(STORE, JSON.stringify(data));
        },
        onError: () => undefined,
        changed: false,
    } as unknown as ConfigGenericProps;
    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <Tabs
                value={tab}
                onChange={(_e, v: number) => setTab(v)}
            >
                <Tab
                    label="ShadingEditor"
                    data-testid="preview-tab-editor"
                />
                <Tab
                    label="WindowTable"
                    data-testid="preview-tab-windows"
                />
                <Tab
                    label="SensorTable"
                    data-testid="preview-tab-sensors"
                />
            </Tabs>
            <Box sx={{ p: 2 }}>
                {tab === 0 ? (
                    <ShadingEditor {...props} />
                ) : tab === 1 ? (
                    <WindowTable {...props} />
                ) : (
                    <SensorTable {...props} />
                )}
            </Box>
        </ThemeProvider>
    );
}

createRoot(document.getElementById('root')!).render(<Preview />);
