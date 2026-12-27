import type React from 'react';
import { Checkbox, FormControl, InputLabel, ListItemText, MenuItem, Select } from '@mui/material';
import type { Scene } from '../../src/lib/scene';
import type { Translate } from './look';
import { windowTitle } from './window-rows';

/** Name of a window with where it is, for lists. */
export function windowLabel(scene: Scene, key: string, t: Translate): string {
    const w = scene.windows.find(x => x.key === key);
    if (!w) {
        return `${key} (${t('windowUnknown')})`;
    }
    const title = windowTitle(w, t('windowRoof'));
    // the floor only where there is more than one to choose from
    const floor = scene.floors.length > 1 && !w.roof ? scene.floors.find(f => f.id === w.floor)?.name : undefined;
    return floor ? `${title} (${floor})` : title;
}

/** Some windows of the plan, or none of them, which means all. */
export default function WindowSelect(props: {
    label?: string;
    value: string[];
    scene: Scene;
    t: Translate;
    testId: string;
    onChange: (keys: string[]) => void;
}): React.JSX.Element {
    const { scene, t, value } = props;
    // also what is stored but not in the plan any more, so that it can be taken out
    const keys = [...scene.windows.map(w => w.key), ...value.filter(k => !scene.windows.some(w => w.key === k))];
    return (
        <FormControl
            variant="standard"
            size="small"
            fullWidth
        >
            {props.label && <InputLabel shrink>{props.label}</InputLabel>}
            <Select
                multiple
                displayEmpty
                value={value}
                onChange={e => {
                    const chosen = e.target.value;
                    props.onChange(typeof chosen === 'string' ? chosen.split(',') : chosen);
                }}
                renderValue={chosen =>
                    chosen.length ? chosen.map(k => windowLabel(scene, k, t)).join(', ') : t('zoneAllWindows')
                }
                data-testid={props.testId}
            >
                {keys.map(key => (
                    <MenuItem
                        key={key}
                        value={key}
                        dense
                    >
                        <Checkbox
                            size="small"
                            checked={value.includes(key)}
                        />
                        <ListItemText primary={windowLabel(scene, key, t)} />
                    </MenuItem>
                ))}
            </Select>
        </FormControl>
    );
}
