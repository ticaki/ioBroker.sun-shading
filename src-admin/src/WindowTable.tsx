import type React from 'react';
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import { DialogSelectID } from '@iobroker/gui-components';
import { readCovers } from '../../src/lib/plan-read';
import type { Scene } from '../../src/lib/scene';
import { safeId, type WindowSetting } from '../../src/lib/settings';
import NumberInput from './NumberInput';
import StateField from './StateField';
import WindowCard, { ByWidth } from './WindowCard';
import PlanComponent, { type PlanState } from './PlanComponent';
import {
    changeWindow,
    ignoreWithoutBlind,
    settingOf,
    strayKeys,
    takeOver,
    watchAll,
    windowTitle,
    withoutKeys,
} from './window-rows';

interface WindowTableState extends PlanState {
    /** the state that is being chosen in the dialog */
    picking?: { key: string; field: 'setId' | 'actualId' };
    /** what the last taking over from home3d did */
    taken?: number;
}

/** The windows of the plan and the blind of each: which state moves it and how far it goes down */
export default class WindowTable extends PlanComponent {
    declare state: WindowTableState;

    /** where the adapter writes its own states of the windows */
    private get statePrefix(): string {
        return `${this.props.oContext.adapterName}.${this.props.oContext.instance}.windows.`;
    }

    private change(key: string, patch: Partial<WindowSetting>): void {
        void this.onChange('windows', changeWindow(this.settings.windows, key, patch));
    }

    private renderPicker(): React.JSX.Element | null {
        const { picking } = this.state;
        if (!picking) {
            return null;
        }
        const { oContext } = this.props;
        const close = (): void =>
            this.setState({ picking: undefined } as Partial<WindowTableState> as WindowTableState);
        return (
            <DialogSelectID
                imagePrefix={oContext.imagePrefix ?? '../..'}
                title={this.tr(picking.field === 'setId' ? 'winSetId' : 'winActualId')}
                dialogName={`admin.${oContext.adapterName}`}
                themeType={oContext.themeType}
                theme={oContext.theme}
                socket={this.socket}
                types="state"
                selected={settingOf(this.settings.windows, picking.key)[picking.field]}
                onClose={close}
                onOk={value => {
                    const id = Array.isArray(value) ? value[0] : value;
                    if (id) {
                        this.change(picking.key, { [picking.field]: id });
                    }
                    close();
                }}
            />
        );
    }

    /** What is shown and set for a window, the same in the table and on the cards. */
    private partsOf(
        w: Scene['windows'][number],
        scene: Scene,
        fieldWidth: number,
        actualSame: (setId: string) => string,
    ): {
        s: WindowSetting;
        title: string;
        path: string;
        where: string;
        kind: string;
        setId: React.JSX.Element;
        actualId: React.JSX.Element;
        shade: React.JSX.Element;
        enabled: React.JSX.Element;
    } {
        const t = this.tr;
        const { windows, shadePosition } = this.settings;
        const s = settingOf(windows, w.key);
        const title = windowTitle(w, t('windowRoof'));
        const floor = scene.floors.find(f => f.id === w.floor)?.name;
        const pick = (field: 'setId' | 'actualId'): void =>
            this.setState({ picking: { key: w.key, field } } as Partial<WindowTableState> as WindowTableState);
        return {
            s,
            title,
            path: `${this.statePrefix}${safeId(w.key)}`,
            where: [w.roof ? t('windowRoof') : floor, w.roomName].filter(Boolean).join(' · ') || '–',
            kind: t(w.roof ? 'winRoof' : w.exterior ? 'winExterior' : 'winInterior'),
            setId: (
                <StateField
                    value={s.setId}
                    placeholder={t('winNoBlind')}
                    testId={`window-set-${w.key}`}
                    minWidth={fieldWidth}
                    onChange={setId => this.change(w.key, { setId })}
                    onPick={() => pick('setId')}
                />
            ),
            actualId: (
                <StateField
                    value={s.actualId}
                    placeholder={s.setId ? actualSame(s.setId) : undefined}
                    testId={`window-actual-${w.key}`}
                    minWidth={fieldWidth}
                    onChange={actualId => this.change(w.key, { actualId })}
                    onPick={() => pick('actualId')}
                />
            ),
            shade: (
                <NumberInput
                    value={s.shade}
                    empty
                    placeholder={String(shadePosition)}
                    width={72}
                    lang={this.language}
                    testId={`window-shade-${w.key}`}
                    onCommit={shade => this.change(w.key, { shade })}
                />
            ),
            enabled: (
                <Switch
                    size="small"
                    checked={s.enabled}
                    onChange={e => this.change(w.key, { enabled: e.target.checked })}
                    slotProps={{
                        input: {
                            'aria-label': `${title}: ${t('winEnabled')}`,
                            title: t('winEnabled'),
                        },
                    }}
                />
            ),
        };
    }

    private renderCards(scene: Scene): React.JSX.Element {
        const t = this.tr;
        return (
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 380px), 1fr))',
                    gap: 1,
                    alignItems: 'start',
                }}
                data-testid="window-cards"
            >
                {scene.windows.map(w => {
                    // there is no "left" on a card: the field shows the state that is read instead
                    const p = this.partsOf(w, scene, 0, setId => setId);
                    return (
                        <WindowCard
                            key={w.key}
                            id={w.key}
                            title={p.title}
                            place={`${p.where} · ${p.kind}`}
                            blind={p.s.setId || t('winNoBlind')}
                            path={p.path}
                            enabled={p.s.enabled}
                            toggle={p.enabled}
                            fields={[
                                { label: t('winSetId'), field: p.setId },
                                { label: t('winActualId'), field: p.actualId },
                                { label: t('winShade'), field: p.shade },
                            ]}
                        />
                    );
                })}
            </Box>
        );
    }

    private renderTable(scene: Scene): React.JSX.Element {
        const t = this.tr;
        return (
            <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell>{t('winName')}</TableCell>
                            <TableCell>{t('winWhere')}</TableCell>
                            <TableCell>{t('winKind')}</TableCell>
                            <TableCell>{t('winSetId')}</TableCell>
                            <TableCell>{t('winActualId')}</TableCell>
                            <TableCell>{t('winShade')}</TableCell>
                            <TableCell>{t('winEnabled')}</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {scene.windows.map(w => {
                            const p = this.partsOf(w, scene, 210, () => t('winActualSame'));
                            return (
                                <TableRow
                                    key={w.key}
                                    data-testid={`window-row-${w.key}`}
                                    sx={{ opacity: p.s.enabled ? 1 : 0.6 }}
                                >
                                    <TableCell>
                                        {p.title}
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                            sx={{ display: 'block', fontFamily: 'monospace' }}
                                            data-testid={`window-states-${w.key}`}
                                        >
                                            {p.path}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>{p.where}</TableCell>
                                    <TableCell>{p.kind}</TableCell>
                                    <TableCell>{p.setId}</TableCell>
                                    <TableCell>{p.actualId}</TableCell>
                                    <TableCell>{p.shade}</TableCell>
                                    <TableCell>{p.enabled}</TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </Box>
        );
    }

    renderItem(): React.JSX.Element {
        const t = this.tr;
        const { scene } = this.house;
        const { windows } = this.settings;
        const problem = this.problem;
        const prefix = this.statePrefix;
        if (!scene) {
            return this.state.loading && !this.own ? (
                <CircularProgress size={22} />
            ) : (
                <Alert
                    severity={problem ? 'error' : 'info'}
                    data-testid="windows-hint"
                >
                    {problem ?? t('winNoPlan')}
                </Alert>
            );
        }
        const covers = readCovers(this.state.planData);
        const stray = strayKeys(windows, scene.windows);
        const offered = scene.windows.filter(w => w.cover && covers.some(c => c.entity === w.cover)).length;
        const set = (next: Partial<WindowTableState>): void => this.setState(next as WindowTableState);
        return (
            <Box
                sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1.5 }}
                data-testid="shading-windows"
            >
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {t('winHelp')}
                </Typography>
                <Alert
                    severity="info"
                    data-testid="windows-own-states"
                >
                    {t('winOwnStates', { prefix })}
                </Alert>
                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Button
                        variant="outlined"
                        size="small"
                        disabled={!offered}
                        onClick={() => {
                            const taken = takeOver(windows, scene.windows, covers);
                            if (taken.filled) {
                                void this.onChange('windows', taken.windows);
                            }
                            set({ taken: taken.filled });
                        }}
                        data-testid="windows-take-over"
                    >
                        {t('winTakeOver')}
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => {
                            const ignored = ignoreWithoutBlind(windows, scene.windows);
                            if (ignored.changed) {
                                void this.onChange('windows', ignored.windows);
                            }
                        }}
                        data-testid="windows-ignore-without"
                    >
                        {t('winIgnoreWithout')}
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => void this.onChange('windows', watchAll(windows, scene.windows))}
                        data-testid="windows-watch-all"
                    >
                        {t('winWatchAll')}
                    </Button>
                    <Typography
                        variant="body2"
                        color="text.secondary"
                        data-testid="windows-taken"
                    >
                        {this.state.taken !== undefined
                            ? t('winTaken', { n: this.state.taken })
                            : t(offered ? 'winOffered' : 'winNotOffered', { n: offered })}
                    </Typography>
                </Box>
                {!scene.windows.length ? (
                    <Alert severity="info">{t('winNone')}</Alert>
                ) : (
                    <ByWidth
                        query={this.props.oContext.theme.breakpoints.down('xl')}
                        narrow={() => this.renderCards(scene)}
                        wide={() => this.renderTable(scene)}
                    />
                )}
                {stray.length > 0 && (
                    <Alert
                        severity="warning"
                        action={
                            <Button
                                color="inherit"
                                size="small"
                                onClick={() => void this.onChange('windows', withoutKeys(windows, stray))}
                                data-testid="windows-stray-remove"
                            >
                                {t('winStrayRemove')}
                            </Button>
                        }
                    >
                        {t('winStray', { n: stray.length, keys: stray.join(', ') })}
                    </Alert>
                )}
                {this.renderPicker()}
            </Box>
        );
    }
}
