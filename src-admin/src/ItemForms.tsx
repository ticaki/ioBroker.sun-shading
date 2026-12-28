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
} from '@mui/material';
import { ContentCopy, Delete } from '@mui/icons-material';
import type { Obstacle } from '../../src/lib/obstacles';
import type { OwnPlan, OwnSlab, OwnWall, OwnWindow } from '../../src/lib/own-plan';
import type { Scene } from '../../src/lib/scene';
import type { MirrorSetting } from '../../src/lib/settings';
import { formatNumber, type Translate } from './look';
import NumberInput from './NumberInput';

/** A name that is only stored when the field is left, and never empty. */
export function NameField(props: {
    label: string;
    value: string;
    helper?: string;
    onCommit: (name: string) => void;
}): React.JSX.Element {
    const [draft, setDraft] = React.useState<string | null>(null);
    return (
        <TextField
            variant="standard"
            size="small"
            label={props.label}
            value={draft ?? props.value}
            helperText={props.helper}
            onChange={e => setDraft(e.target.value)}
            onBlur={() => {
                if (draft !== null && draft.trim() && draft.trim() !== props.value) {
                    props.onCommit(draft.trim());
                }
                setDraft(null);
            }}
            onKeyDown={e => e.key === 'Enter' && (e.target as HTMLElement).blur()}
            sx={{ width: 200 }}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'item-name' } }}
        />
    );
}

const ROW = { display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end' } as const;

function Buttons(props: { t: Translate; onDelete: () => void; onDuplicate?: () => void }): React.JSX.Element {
    return (
        <Box sx={{ display: 'flex', gap: 1 }}>
            {props.onDuplicate && (
                <Button
                    size="small"
                    startIcon={<ContentCopy />}
                    onClick={props.onDuplicate}
                    data-testid="item-duplicate"
                >
                    {props.t('zoneDuplicate')}
                </Button>
            )}
            <Button
                size="small"
                color="error"
                startIcon={<Delete />}
                onClick={props.onDelete}
                data-testid="item-delete"
            >
                {props.t('zoneDelete')}
            </Button>
        </Box>
    );
}

/** A mirror the user put in: where it hangs, how large it is and where it looks. */
export function MirrorForm(props: {
    mirror: MirrorSetting;
    scene: Scene;
    t: Translate;
    lang: string;
    /** name of a floor that has none of its own */
    floorName: (id: string) => string;
    onChange: (patch: Partial<MirrorSetting>) => void;
    onDelete: () => void;
    onDuplicate: () => void;
}): React.JSX.Element {
    const { mirror, scene, t, lang } = props;
    const number = (
        key: 'x' | 'z' | 'w' | 'h' | 'bottom' | 'rotation' | 'tilt',
        unit: string,
        min?: number,
        max?: number,
    ): React.JSX.Element => (
        <NumberInput
            label={t(`mirror_${key}`)}
            value={mirror[key]}
            unit={unit}
            min={min}
            max={max}
            lang={lang}
            testId={`mirror-${key}`}
            onCommit={v => v !== null && props.onChange({ [key]: v })}
        />
    );
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="mirror-form"
        >
            <Box sx={ROW}>
                <NameField
                    label={t('zone_name')}
                    value={mirror.name}
                    helper={`ID: ${mirror.id}`}
                    onCommit={name => props.onChange({ name })}
                />
                {scene.floors.length > 1 && (
                    <FormControl
                        variant="standard"
                        size="small"
                        sx={{ minWidth: 140, mb: '22px' }}
                    >
                        <InputLabel shrink>{t('zone_floor')}</InputLabel>
                        <Select
                            value={scene.floors.some(f => f.id === mirror.floor) ? mirror.floor : ''}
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
                            checked={mirror.enabled}
                            onChange={e => props.onChange({ enabled: e.target.checked })}
                        />
                    }
                    label={t('mirror_enabled')}
                />
            </Box>
            <Box sx={ROW}>
                {number('x', 'm')}
                {number('z', 'm')}
                {number('w', 'm', 0.01, 50)}
                {number('h', 'm', 0.01, 50)}
            </Box>
            <Box sx={ROW}>
                {number('bottom', 'm', -50, 100)}
                {number('rotation', '°', -360, 360)}
                {number('tilt', '°', -90, 90)}
            </Box>
            <Box sx={{ typography: 'caption', color: 'text.secondary' }}>{t('mirrorFormHelp')}</Box>
            <Buttons
                t={t}
                onDelete={props.onDelete}
                onDuplicate={props.onDuplicate}
            />
        </Box>
    );
}

/** An obstacle: a box that lets no sun through. */
export function ObstacleForm(props: {
    obstacle: Obstacle;
    scene: Scene;
    t: Translate;
    lang: string;
    /** name of a floor that has none of its own */
    floorName: (id: string) => string;
    onChange: (patch: Partial<Obstacle>) => void;
    onDelete: () => void;
    onDuplicate: () => void;
}): React.JSX.Element {
    const { obstacle, scene, t, lang } = props;
    const number = (
        key: 'x' | 'z' | 'w' | 'd' | 'rotation' | 'bottom' | 'top',
        unit: string,
        min?: number,
        max?: number,
    ): React.JSX.Element => (
        <NumberInput
            label={t(`zone_${key}`)}
            value={obstacle[key]}
            unit={unit}
            min={min}
            max={max}
            lang={lang}
            testId={`obstacle-${key}`}
            onCommit={v => v !== null && props.onChange({ [key]: v })}
        />
    );
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="obstacle-form"
        >
            <Box sx={ROW}>
                <NameField
                    label={t('zone_name')}
                    value={obstacle.name}
                    helper={`ID: ${obstacle.id}`}
                    onCommit={name => props.onChange({ name })}
                />
                {scene.floors.length > 1 && (
                    <FormControl
                        variant="standard"
                        size="small"
                        sx={{ minWidth: 140, mb: '22px' }}
                    >
                        <InputLabel shrink>{t('zone_floor')}</InputLabel>
                        <Select
                            value={scene.floors.some(f => f.id === obstacle.floor) ? obstacle.floor : ''}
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
                            checked={obstacle.enabled}
                            onChange={e => props.onChange({ enabled: e.target.checked })}
                            slotProps={{ input: { 'data-testid': 'obstacle-enabled' } as object }}
                        />
                    }
                    label={t('obstacle_enabled')}
                />
            </Box>
            <Box sx={ROW}>
                {number('x', 'm')}
                {number('z', 'm')}
                {number('w', 'm', 0.01, 100)}
                {number('d', 'm', 0.01, 100)}
                {number('rotation', '°', -360, 360)}
            </Box>
            <Box sx={ROW}>
                {number('bottom', 'm', -50, obstacle.top - 0.01)}
                {number('top', 'm', obstacle.bottom + 0.01, 100)}
            </Box>
            <Box sx={{ typography: 'caption', color: 'text.secondary' }}>{t('obstacleFormHelp')}</Box>
            <Buttons
                t={t}
                onDelete={props.onDelete}
                onDuplicate={props.onDuplicate}
            />
        </Box>
    );
}

/** A wall of the own plan. */
export function WallForm(props: {
    wall: OwnWall;
    plan: OwnPlan;
    t: Translate;
    lang: string;
    onChange: (patch: Partial<OwnWall>) => void;
    onDelete: () => void;
}): React.JSX.Element {
    const { wall, t, lang } = props;
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="wall-form"
        >
            <Box sx={ROW}>
                <NumberInput
                    label={t('wall_thickness')}
                    value={wall.thickness}
                    unit="m"
                    min={0.01}
                    max={5}
                    lang={lang}
                    testId="wall-thickness"
                    onCommit={v => v !== null && props.onChange({ thickness: v })}
                />
                <NumberInput
                    label={t('wall_height')}
                    value={wall.height}
                    empty
                    placeholder={formatNumber(props.plan.height, lang)}
                    unit="m"
                    min={0}
                    max={100}
                    lang={lang}
                    testId="wall-height"
                    onCommit={height => props.onChange({ height })}
                />
            </Box>
            <Box sx={{ typography: 'caption', color: 'text.secondary' }}>
                {t('wallFormHelp', { length: formatNumber(length, lang) })}
            </Box>
            <Buttons
                t={t}
                onDelete={props.onDelete}
            />
        </Box>
    );
}

/** A window of the own plan. */
export function OwnWindowForm(props: {
    window: OwnWindow;
    t: Translate;
    lang: string;
    onChange: (patch: Partial<OwnWindow>) => void;
    onDelete: () => void;
}): React.JSX.Element {
    const { window: w, t, lang } = props;
    const number = (key: 'offset' | 'width' | 'sill' | 'height', min: number): React.JSX.Element => (
        <NumberInput
            label={t(`window_${key}`)}
            value={w[key]}
            unit="m"
            min={min}
            max={100}
            lang={lang}
            testId={`window-${key}`}
            onCommit={v => v !== null && props.onChange({ [key]: v })}
        />
    );
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="window-form"
        >
            <NameField
                label={t('zone_name')}
                value={w.name}
                helper={`ID: ${w.id}`}
                onCommit={name => props.onChange({ name })}
            />
            <Box sx={ROW}>
                {number('offset', 0)}
                {number('width', 0.05)}
                {number('sill', 0)}
                {number('height', 0.05)}
            </Box>
            <Box sx={{ typography: 'caption', color: 'text.secondary' }}>{t('windowFormHelp')}</Box>
            <Buttons
                t={t}
                onDelete={props.onDelete}
            />
        </Box>
    );
}

/** A slab of the own plan: a ceiling, a canopy, a balcony, the house next door. */
export function SlabForm(props: {
    slab: OwnSlab;
    t: Translate;
    lang: string;
    onChange: (patch: Partial<OwnSlab>) => void;
    onDelete: () => void;
}): React.JSX.Element {
    const { slab, t, lang } = props;
    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            data-testid="slab-form"
        >
            <NameField
                label={t('zone_name')}
                value={slab.name}
                helper={`ID: ${slab.id}`}
                onCommit={name => props.onChange({ name })}
            />
            <Box sx={ROW}>
                <NumberInput
                    label={t('zone_bottom')}
                    value={slab.bottom}
                    unit="m"
                    min={-100}
                    max={slab.top - 0.01}
                    lang={lang}
                    testId="slab-bottom"
                    onCommit={v => v !== null && props.onChange({ bottom: v })}
                />
                <NumberInput
                    label={t('zone_top')}
                    value={slab.top}
                    unit="m"
                    min={slab.bottom + 0.01}
                    max={100}
                    lang={lang}
                    testId="slab-top"
                    onCommit={v => v !== null && props.onChange({ top: v })}
                />
            </Box>
            <Box sx={{ typography: 'caption', color: 'text.secondary' }}>{t('slabFormHelp')}</Box>
            <Buttons
                t={t}
                onDelete={props.onDelete}
            />
        </Box>
    );
}
