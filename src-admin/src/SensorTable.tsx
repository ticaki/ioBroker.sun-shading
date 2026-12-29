import type React from 'react';
import {
    Alert,
    Box,
    Button,
    IconButton,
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
import { rhythm } from '../../src/lib/settings';
import { formatNumber } from './look';
import NumberInput from './NumberInput';
import PlanComponent, { type PlanState } from './PlanComponent';
import { changeSensor, isInverted, newSensor, sensorRows, sunlightState, type SensorRow } from './sensor-rows';
import StateField from './StateField';
import WindowSelect from './WindowSelect';

interface SensorTableState extends PlanState {
    /** row whose state is being chosen in the dialog */
    picking?: number;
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
                                    <TableRow
                                        key={index}
                                        data-testid={`sensor-row-${index}`}
                                        sx={{ opacity: row.enabled ? 1 : 0.6, verticalAlign: 'top' }}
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
                                                    this.store(changeSensor(rows, index, { enabled: e.target.checked }))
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
