import React from 'react';
import { TextField } from '@mui/material';
import { formatNumber } from './look';

/** Number input that only commits on blur/Enter, so typing is not disturbed by live updates. */
export default function NumberInput(props: {
    label?: string;
    value: number | null | undefined;
    /** null is only handed over if `empty` is set */
    onCommit: (v: number | null) => void;
    /** the field may be left empty */
    empty?: boolean;
    placeholder?: string;
    unit?: string;
    min?: number;
    max?: number;
    width?: number | string;
    disabled?: boolean;
    testId?: string;
    /** language of the page, decides between comma and point */
    lang?: string;
}): React.JSX.Element {
    const [draft, setDraft] = React.useState<string | null>(null);
    const stored =
        props.value === undefined || props.value === null ? '' : formatNumber(props.value, props.lang ?? 'en', 3);
    const commit = (): void => {
        if (draft === null) {
            return;
        }
        const text = draft.trim();
        if (!text) {
            if (props.empty && props.value !== null && props.value !== undefined) {
                props.onCommit(null);
            }
        } else {
            const n = Number(text.replace(',', '.'));
            if (Number.isFinite(n)) {
                const v = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, n));
                if (v !== props.value) {
                    props.onCommit(v);
                }
            }
        }
        setDraft(null);
    };
    return (
        <TextField
            variant="standard"
            size="small"
            label={props.label}
            placeholder={props.placeholder}
            disabled={props.disabled}
            value={draft ?? stored}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
                if (e.key === 'Enter') {
                    commit();
                } else if (e.key === 'Escape') {
                    setDraft(null);
                }
            }}
            sx={{ width: props.width ?? 96 }}
            slotProps={{
                inputLabel: { shrink: true },
                input: {
                    endAdornment: props.unit ? (
                        <span style={{ opacity: 0.6, marginLeft: 4 }}>{props.unit}</span>
                    ) : undefined,
                },
                htmlInput: { inputMode: 'decimal', 'data-testid': props.testId },
            }}
        />
    );
}
