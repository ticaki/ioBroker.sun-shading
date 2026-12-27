import React from 'react';
import {
    Box,
    Button,
    FormControl,
    FormControlLabel,
    InputLabel,
    MenuItem,
    Select,
    Switch,
    TextField,
    Typography,
} from '@mui/material';
import { ContentCopy, Delete } from '@mui/icons-material';
import type { Scene } from '../../src/lib/scene';
import type { Zone } from '../../src/lib/zones';
import type { Translate } from './look';
import NumberInput from './NumberInput';
import WindowSelect from './WindowSelect';

/** Everything about one zone: where it is, how large, and which windows count for it. */
export default function ZoneForm(props: {
    zone: Zone;
    scene: Scene;
    t: Translate;
    lang: string;
    /** name of a floor, also of one that has none of its own */
    floorName: (id: string) => string;
    onChange: (patch: Partial<Zone>) => void;
    onDelete: () => void;
    onDuplicate: () => void;
}): React.JSX.Element {
    const { zone, scene, t, lang } = props;
    const [name, setName] = React.useState<string | null>(null);
    const number = (
        key: 'x' | 'z' | 'w' | 'd' | 'rotation' | 'bottom' | 'top' | 'minShare',
        unit: string,
        min?: number,
        max?: number,
    ): React.JSX.Element => (
        <NumberInput
            label={t(`zone_${key}`)}
            value={zone[key]}
            unit={unit}
            min={min}
            max={max}
            lang={lang}
            testId={`zone-${key}`}
            onCommit={v => v !== null && props.onChange({ [key]: v })}
        />
    );
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="zone-form"
        >
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <TextField
                    variant="standard"
                    size="small"
                    label={t('zone_name')}
                    value={name ?? zone.name}
                    helperText={`ID: ${zone.id}`}
                    onChange={e => setName(e.target.value)}
                    onBlur={() => {
                        if (name !== null && name.trim() && name.trim() !== zone.name) {
                            props.onChange({ name: name.trim() });
                        }
                        setName(null);
                    }}
                    onKeyDown={e => e.key === 'Enter' && (e.target as HTMLElement).blur()}
                    sx={{ width: 200 }}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'zone-name' } }}
                />
                {scene.floors.length > 1 && (
                    <FormControl
                        variant="standard"
                        size="small"
                        sx={{ minWidth: 140, mb: '22px' }}
                    >
                        <InputLabel shrink>{t('zone_floor')}</InputLabel>
                        <Select
                            value={scene.floors.some(f => f.id === zone.floor) ? zone.floor : ''}
                            onChange={e => props.onChange({ floor: e.target.value })}
                        >
                            {scene.floors.map(f => (
                                <MenuItem
                                    key={f.id}
                                    value={f.id}
                                >
                                    {props.floorName(f.id)}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                )}
                <FormControlLabel
                    sx={{ mb: '18px' }}
                    control={
                        <Switch
                            checked={zone.enabled}
                            onChange={e => props.onChange({ enabled: e.target.checked })}
                        />
                    }
                    label={t('zone_enabled')}
                />
            </Box>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                {number('x', 'm')}
                {number('z', 'm')}
                {number('w', 'm', 0, 100)}
                {number('d', 'm', 0, 100)}
                {number('rotation', '°', -360, 360)}
            </Box>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                {number('bottom', 'm', -50, 100)}
                {number('top', 'm', -50, 100)}
                {number('minShare', '%', 0, 100)}
            </Box>
            <Typography
                variant="caption"
                color="text.secondary"
            >
                {t('zoneHeightsHelp')}
            </Typography>
            <WindowSelect
                label={t('zone_windows')}
                value={zone.windows}
                scene={scene}
                t={t}
                testId="zone-windows"
                onChange={windows => props.onChange({ windows })}
            />
            <Box sx={{ display: 'flex', gap: 1 }}>
                <Button
                    size="small"
                    startIcon={<ContentCopy />}
                    onClick={props.onDuplicate}
                    data-testid="zone-duplicate"
                >
                    {t('zoneDuplicate')}
                </Button>
                <Button
                    size="small"
                    color="error"
                    startIcon={<Delete />}
                    onClick={props.onDelete}
                    data-testid="zone-delete"
                >
                    {t('zoneDelete')}
                </Button>
            </Box>
        </Box>
    );
}
