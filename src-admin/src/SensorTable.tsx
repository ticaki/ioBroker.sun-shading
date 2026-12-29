import React from 'react';
import {
    Alert,
    Box,
    Button,
    FormControlLabel,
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
import { sensorAgrees } from '../../src/lib/control';
import { withObstacles } from '../../src/lib/obstacles';
import { newSensorPlace, sensorSun, type SensorPlace } from '../../src/lib/sensor-light';
import { readSensorPlace, rhythm } from '../../src/lib/settings';
import { formatNumber } from './look';
import NumberInput from './NumberInput';
import PlanComponent, { type PlanState } from './PlanComponent';
import {
    changeSensor,
    isInverted,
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
            if (row.id && row.place) {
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
        if (seen.sees !== 'sun') {
            return { text: this.tr(seen.sees === 'shade' ? 'sensorInShade' : 'sensorGrazed', { answer: word(said) }) };
        }
        const value = this.state.values?.[row.id];
        if (value === undefined) {
            return { text: this.tr('sensorSunShines', { answer: word(undefined) }) };
        }
        const counts = value * seen.factor;
        return {
            text: this.tr('sensorSunShines', { answer: word(sensorAgrees(said ?? false, counts, row.on, row.off)) }),
            detail: this.tr('sensorCounts', {
                value: formatNumber(value, this.language, 0),
                counts: formatNumber(counts, this.language, 0),
            }),
        };
    }

    /** Limits the switch has replaced, by the id of the state: they come back when it is switched off again. */
    private replaced = new Map<string, { on: number; off: number }>();

    private async switchSun(index: number, on: boolean): Promise<void> {
        const { scene } = this.house;
        const row = this.rows[index];
        if (!on) {
            const old = row.on === SUN_LUX.on && row.off === SUN_LUX.off ? this.replaced.get(row.id) : undefined;
            this.store(changeSensor(this.rows, index, { place: undefined, ...old }));
            return;
        }
        if (!scene) {
            return;
        }
        const socket = this.socket as unknown as PlanSocket;
        const object = row.id ? await socket.getObject(row.id).catch(() => undefined) : undefined;
        const lux = isLux(object?.common?.unit);
        if (lux) {
            this.replaced.set(row.id, { on: row.on, off: row.off });
        }
        this.store(changeSensor(this.rows, index, { place: newSensorPlace(scene), ...(lux && SUN_LUX) }));
        setTimeout(() => void this.readValues(), 200);
    }

    /** The switch for a light sensor that tells whether the sun shines, and where it is. */
    private renderPlace(rows: SensorRow[], index: number): React.JSX.Element {
        const t = this.tr;
        const row = rows[index];
        const { scene } = this.house;
        const place = readSensorPlace(row.place);
        const now = place && this.sunNow(row, place);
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
                <FormControlLabel
                    control={
                        <Switch
                            size="small"
                            checked={!!place}
                            disabled={!place && !scene}
                            onChange={e => void this.switchSun(index, e.target.checked)}
                            slotProps={{ input: { 'data-testid': `sensor-outdoor-${index}` } as object }}
                        />
                    }
                    label={t('sensorOutdoor')}
                />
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
                                                <NumberInput
                                                    value={row.off}
                                                    width={84}
                                                    lang={this.language}
                                                    testId={`sensor-off-${index}`}
                                                    onCommit={off =>
                                                        off !== null && this.store(changeSensor(rows, index, { off }))
                                                    }
                                                />
                                                {isInverted(row) && (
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
