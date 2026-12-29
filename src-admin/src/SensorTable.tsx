import React from 'react';
import {
    Alert,
    Box,
    Button,
    IconButton,
    MenuItem,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    TextField,
    Typography,
} from '@mui/material';
import { Add, Delete } from '@mui/icons-material';
import { DialogSelectID } from '@iobroker/gui-components';
import { withObstacles } from '../../src/lib/obstacles';
import { newSensorPlace, sensorSays, sensorSun, type SensorPlace } from '../../src/lib/sensor-light';
import { readSensorPlace, rhythm } from '../../src/lib/settings';
import { formatNumber } from './look';
import NumberInput from './NumberInput';
import PlanComponent, { type PlanState } from './PlanComponent';
import {
    changeSensor,
    isInverted,
    COVERED_LUX,
    isLux,
    newSensor,
    readSaid,
    sensorRows,
    SUN_LUX,
    sunlightState,
    type SensorRow,
} from './sensor-rows';
import type { PlanSocket } from './plan-load';
import StateField from './StateField';
import WindowSelect from './WindowSelect';

/** An ordinary sensor, a light sensor outdoors with its place in the plan, or one behind a blind. */
type SensorKind = 'plain' | 'outdoor' | 'covered';

interface SensorTableState extends PlanState {
    /** row whose state is being chosen in the dialog */
    picking?: number;
    /** what the light sensors with a place report now, by the id of their state */
    values?: Record<string, number>;
    /** what the adapter made of the sensors last, by the id of their state */
    said?: Record<string, boolean>;
}

/** The sensors that decide whether anything is shaded at all: any state with a number, for all windows or some */
export default class SensorTable extends PlanComponent {
    declare state: SensorTableState;

    /** The rows as they are stored, also one that has no state yet. */
    private get rows(): SensorRow[] {
        return sensorRows((this.props.data as Record<string, unknown> | undefined)?.sensors);
    }

    private store(rows: SensorRow[]): void {
        void this.onChange('sensors', rows);
    }

    private poll?: ReturnType<typeof setInterval>;

    async componentDidMount(): Promise<void> {
        this.poll = setInterval(() => void this.readValues(), 15000);
        void this.readValues();
        await super.componentDidMount();
    }

    componentWillUnmount(): void {
        clearInterval(this.poll);
        super.componentWillUnmount();
    }

    private readValues = async (): Promise<void> => {
        const values: Record<string, number> = {};
        for (const row of this.rows) {
            if (row.id && (row.place || row.covered)) {
                const state = await (this.socket as unknown as PlanSocket).getState(row.id).catch(() => undefined);
                const val = typeof state?.val === 'string' && state.val.trim() ? Number(state.val) : state?.val;
                if (typeof val === 'number' && Number.isFinite(val)) {
                    values[row.id] = val;
                }
            }
        }
        const { adapterName, instance } = this.props.oContext;
        const said = await (this.socket as unknown as PlanSocket)
            .getState(`${adapterName}.${instance}.info.sensors`)
            .catch(() => undefined);
        this.setState({ values, said: readSaid(said?.val) } as SensorTableState);
    };

    /**
     * Whether the sun shines, as the sensor tells it: what the adapter would say with the limits that stand here.
     *
     * @param row the sensor
     * @param place where it is
     * @returns the answer, and what the value counts as while it can see the sun
     */
    private sunNow(row: SensorRow, place: SensorPlace): { text: string; detail?: string } {
        const { scene } = this.house;
        const { position, settings } = this;
        if (!scene || !position) {
            return { text: '' };
        }
        const seen = sensorSun(withObstacles(scene, settings.obstacles), place, Date.now(), position, {
            doorsOpen: settings.doorsOpen,
        });
        if (!seen) {
            return { text: this.tr('zoneFloorMissing') };
        }
        if (seen.sees === 'night') {
            return { text: this.tr('sensorNight') };
        }
        const word = (says: boolean | undefined): string =>
            this.tr(says === undefined ? 'sensorUnknown' : says ? 'sensorYes' : 'sensorNo');
        const said = this.state.said?.[row.id];
        const value = this.state.values?.[row.id];
        const counts = value === undefined ? undefined : value * seen.factor;
        if (seen.sees !== 'sun' && !(counts !== undefined && counts >= row.on)) {
            return { text: this.tr(seen.sees === 'shade' ? 'sensorInShade' : 'sensorGrazed', { answer: word(said) }) };
        }
        if (value === undefined || counts === undefined) {
            return { text: this.tr('sensorSunShines', { answer: word(undefined) }) };
        }
        return {
            text: this.tr('sensorSunShines', { answer: word(sensorSays(row, value, seen) ?? said) }),
            detail: this.tr('sensorCounts', {
                value: formatNumber(value, this.language, 0),
                counts: formatNumber(counts, this.language, 0),
            }),
        };
    }

    /** Limits the switch has replaced, by the id of the state: they come back when it is switched off again. */
    private replaced = new Map<string, { on: number; off: number }>();

    /**
     * Makes a row another kind of sensor. Limits in lux are set to fit it; those of an ordinary sensor come back.
     *
     * @param index the row
     * @param kind what it becomes
     */
    private async switchKind(index: number, kind: SensorKind): Promise<void> {
        const { scene } = this.house;
        const row = this.rows[index];
        const plain = !row.place && !row.covered;
        if (kind === 'outdoor' && !scene) {
            return;
        }
        const none = { place: undefined, covered: undefined };
        if (kind === 'plain') {
            const set = row.covered ? COVERED_LUX : SUN_LUX;
            const old = row.on === set.on && row.off === set.off ? this.replaced.get(row.id) : undefined;
            this.store(changeSensor(this.rows, index, { ...none, ...old }));
            return;
        }
        const socket = this.socket as unknown as PlanSocket;
        const object = row.id ? await socket.getObject(row.id).catch(() => undefined) : undefined;
        const lux = isLux(object?.common?.unit);
        if (lux && plain) {
            this.replaced.set(row.id, { on: row.on, off: row.off });
        }
        this.store(
            changeSensor(this.rows, index, {
                ...none,
                ...(kind === 'covered' ? { covered: true } : { place: scene && newSensorPlace(scene) }),
                ...(lux && (kind === 'covered' ? COVERED_LUX : SUN_LUX)),
            }),
        );
        setTimeout(() => void this.readValues(), 200);
    }

    /** What kind of sensor a row is, and for a light sensor outdoors where it is. */
    private renderPlace(rows: SensorRow[], index: number): React.JSX.Element {
        const t = this.tr;
        const row = rows[index];
        const { scene } = this.house;
        const place = readSensorPlace(row.place);
        const kind: SensorKind = place ? 'outdoor' : row.covered ? 'covered' : 'plain';
        const now = place && this.sunNow(row, place);
        const value = this.state.values?.[row.id];
        const bright = value === undefined ? undefined : value >= row.on;
        const change = (patch: Partial<SensorPlace>): void =>
            place && this.store(changeSensor(rows, index, { place: { ...place, ...patch } }));
        const field = (name: 'height' | 'tilt' | 'direction', max: number): React.JSX.Element => (
            <NumberInput
                label={t(`sensor_${name}`)}
                value={place?.[name]}
                width={190}
                min={name === 'height' ? -max : 0}
                max={max}
                lang={this.language}
                testId={`sensor-${name}-${index}`}
                onCommit={v => v !== null && change({ [name]: v })}
            />
        );
        return (
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
                <TextField
                    select
                    variant="standard"
                    size="small"
                    label={t('sensorKind')}
                    value={kind}
                    onChange={e => void this.switchKind(index, e.target.value as SensorKind)}
                    sx={{ minWidth: 330 }}
                    slotProps={{ htmlInput: { 'data-testid': `sensor-kind-${index}` } }}
                >
                    {(['plain', 'outdoor', 'covered'] as const).map(k => (
                        <MenuItem
                            key={k}
                            value={k}
                            disabled={k === 'outdoor' && !scene && kind !== k}
                            data-testid={`sensor-kind-${k}`}
                        >
                            {t(`sensorKind_${k}`)}
                        </MenuItem>
                    ))}
                </TextField>
                {!place && row.covered && (
                    <>
                        <Typography
                            variant="body2"
                            data-testid={`sensor-now-${index}`}
                        >
                            {bright === undefined
                                ? t('sensorSunShines', { answer: t('sensorUnknown') })
                                : bright
                                  ? t('sensorSunShines', { answer: t('sensorYes') })
                                  : t('sensorDark')}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ flexBasis: '100%' }}
                        >
                            {t('sensorCoveredHelp')}
                        </Typography>
                    </>
                )}
                {place && (
                    <>
                        <TextField
                            select
                            variant="standard"
                            size="small"
                            label={t('zone_floor')}
                            value={scene?.floors.some(f => f.id === place.floor) ? place.floor : ''}
                            onChange={e => change({ floor: e.target.value })}
                            sx={{ minWidth: 120 }}
                        >
                            {(scene?.floors ?? []).map(f => (
                                <MenuItem
                                    key={f.id}
                                    value={f.id}
                                >
                                    {f.name || (this.own ? t('ownFloor') : f.id)}
                                </MenuItem>
                            ))}
                        </TextField>
                        {field('height', 100)}
                        {field('tilt', 90)}
                        {place.tilt > 0 && field('direction', 360)}
                        <Typography
                            variant="body2"
                            title={now?.detail}
                            data-testid={`sensor-now-${index}`}
                        >
                            {now?.text}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ flexBasis: '100%' }}
                        >
                            {t('sensorOutdoorHelp')}
                        </Typography>
                    </>
                )}
            </Box>
        );
    }

    private renderPicker(): React.JSX.Element | null {
        const { picking } = this.state;
        if (picking === undefined) {
            return null;
        }
        const { oContext } = this.props;
        const close = (): void =>
            this.setState({ picking: undefined } as Partial<SensorTableState> as SensorTableState);
        return (
            <DialogSelectID
                imagePrefix={oContext.imagePrefix ?? '../..'}
                title={this.tr('sensorState')}
                dialogName={`admin.${oContext.adapterName}`}
                themeType={oContext.themeType}
                theme={oContext.theme}
                socket={this.socket}
                types="state"
                selected={this.rows[picking]?.id}
                onClose={close}
                onOk={value => {
                    const id = Array.isArray(value) ? value[0] : value;
                    if (id) {
                        this.store(changeSensor(this.rows, picking, { id }));
                    }
                    close();
                }}
            />
        );
    }

    renderItem(): React.JSX.Element {
        const t = this.tr;
        const { rows, language: lang } = this;
        const { interval } = this.settings;
        const { scene } = this.house;
        const offered = this.own ? undefined : sunlightState(this.state.planData, this.settings.source.plan);
        const known = !!offered && rows.some(r => r.id === offered.id);
        return (
            <Box
                sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1.5 }}
                data-testid="shading-sensors"
            >
                {/* the field for the interval stands right above */}
                <Typography
                    variant="body2"
                    data-testid="sensor-pace"
                >
                    {t('sensorPace', {
                        sun: formatNumber(interval, lang, 0),
                        sensors: formatNumber(rhythm(interval).step, lang, 1),
                    })}
                </Typography>
                <Typography variant="h6">{t('headerSensors')}</Typography>
                <Typography
                    variant="body2"
                    color="text.secondary"
                >
                    {t('sensorsHelp')}
                </Typography>
                {rows.length > 0 && (
                    <Box sx={{ overflowX: 'auto' }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>{t('sensorName')}</TableCell>
                                    <TableCell>{t('sensorState')}</TableCell>
                                    <TableCell>{t('sensorOn')}</TableCell>
                                    <TableCell>{t('sensorOff')}</TableCell>
                                    <TableCell>{t('sensorWindows')}</TableCell>
                                    <TableCell>{t('sensorEnabled')}</TableCell>
                                    <TableCell />
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {rows.map((row, index) => (
                                    <React.Fragment key={index}>
                                        <TableRow
                                            data-testid={`sensor-row-${index}`}
                                            sx={{
                                                opacity: row.enabled ? 1 : 0.6,
                                                verticalAlign: 'top',
                                                '& > td': { borderBottom: 0 },
                                            }}
                                        >
                                            <TableCell>
                                                <TextField
                                                    variant="standard"
                                                    size="small"
                                                    value={row.name}
                                                    onChange={e =>
                                                        this.store(changeSensor(rows, index, { name: e.target.value }))
                                                    }
                                                    sx={{ minWidth: 130 }}
                                                    slotProps={{ htmlInput: { 'data-testid': `sensor-name-${index}` } }}
                                                />
                                            </TableCell>
                                            <TableCell>
                                                <StateField
                                                    value={row.id}
                                                    testId={`sensor-id-${index}`}
                                                    onChange={id => this.store(changeSensor(rows, index, { id }))}
                                                    onPick={() => this.setState({ picking: index } as SensorTableState)}
                                                />
                                                {!row.id && (
                                                    <Typography
                                                        variant="caption"
                                                        color="error"
                                                    >
                                                        {t('sensorNoState')}
                                                    </Typography>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <NumberInput
                                                    value={row.on}
                                                    width={84}
                                                    lang={this.language}
                                                    testId={`sensor-on-${index}`}
                                                    onCommit={on =>
                                                        on !== null && this.store(changeSensor(rows, index, { on }))
                                                    }
                                                />
                                            </TableCell>
                                            <TableCell>
                                                {!row.covered && (
                                                    <NumberInput
                                                        value={row.off}
                                                        width={84}
                                                        lang={this.language}
                                                        testId={`sensor-off-${index}`}
                                                        onCommit={off =>
                                                            off !== null &&
                                                            this.store(changeSensor(rows, index, { off }))
                                                        }
                                                    />
                                                )}
                                                {!row.covered && isInverted(row) && (
                                                    <Typography
                                                        variant="caption"
                                                        color="text.secondary"
                                                        sx={{ display: 'block' }}
                                                        data-testid={`sensor-inverted-${index}`}
                                                    >
                                                        {t('sensorInverted')}
                                                    </Typography>
                                                )}
                                            </TableCell>
                                            <TableCell sx={{ minWidth: 200, maxWidth: 320 }}>
                                                {scene ? (
                                                    <WindowSelect
                                                        value={row.windows}
                                                        scene={scene}
                                                        t={t}
                                                        testId={`sensor-windows-${index}`}
                                                        onChange={windows =>
                                                            this.store(changeSensor(rows, index, { windows }))
                                                        }
                                                    />
                                                ) : (
                                                    t(row.windows.length ? 'sensorWindowsNoPlan' : 'zoneAllWindows')
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Switch
                                                    size="small"
                                                    checked={row.enabled}
                                                    onChange={e =>
                                                        this.store(
                                                            changeSensor(rows, index, { enabled: e.target.checked }),
                                                        )
                                                    }
                                                />
                                            </TableCell>
                                            <TableCell>
                                                <IconButton
                                                    size="small"
                                                    onClick={() => this.store(rows.filter((_r, i) => i !== index))}
                                                    data-testid={`sensor-delete-${index}`}
                                                >
                                                    <Delete fontSize="small" />
                                                </IconButton>
                                            </TableCell>
                                        </TableRow>
                                        <TableRow sx={{ opacity: row.enabled ? 1 : 0.6 }}>
                                            <TableCell
                                                colSpan={7}
                                                sx={{ pt: 0 }}
                                            >
                                                {this.renderPlace(rows, index)}
                                            </TableCell>
                                        </TableRow>
                                    </React.Fragment>
                                ))}
                            </TableBody>
                        </Table>
                    </Box>
                )}
                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Add />}
                        onClick={() => this.store([...rows, newSensor()])}
                        data-testid="sensor-add"
                    >
                        {t('sensorAdd')}
                    </Button>
                    {offered && !known && (
                        <Button
                            variant="outlined"
                            size="small"
                            onClick={() => this.store([...rows, newSensor(offered.id, offered.name)])}
                            data-testid="sensor-take-over"
                        >
                            {t('winTakeOver')}
                        </Button>
                    )}
                    {offered && !known && (
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t('sensorOffered', { name: offered.name, id: offered.id })}
                        </Typography>
                    )}
                </Box>
                {rows.some(r => r.id && r.enabled && r.on === 0 && r.off === 0) && (
                    <Alert
                        severity="warning"
                        data-testid="sensor-no-limits"
                    >
                        {t('sensorNoLimits')}
                    </Alert>
                )}
                {this.renderPicker()}
            </Box>
        );
    }
}
