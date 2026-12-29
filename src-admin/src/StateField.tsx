import React from 'react';
import { Box, IconButton, TextField } from '@mui/material';
import { MoreHoriz } from '@mui/icons-material';

/** A state id that is typed or chosen; typing is only stored when the field is left. */
export default function StateField(props: {
    value: string;
    placeholder?: string;
    testId: string;
    /** the least width in pixels */
    minWidth?: number;
    onChange: (value: string) => void;
    onPick: () => void;
}): React.JSX.Element {
    const [draft, setDraft] = React.useState<string | null>(null);
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', minWidth: props.minWidth ?? 260 }}>
            <TextField
                variant="standard"
                size="small"
                fullWidth
                value={draft ?? props.value}
                placeholder={props.placeholder}
                onChange={e => setDraft(e.target.value)}
                onBlur={() => {
                    if (draft !== null && draft.trim() !== props.value) {
                        props.onChange(draft.trim());
                    }
                    setDraft(null);
                }}
                onKeyDown={e => e.key === 'Enter' && (e.target as HTMLElement).blur()}
                slotProps={{
                    htmlInput: { 'data-testid': props.testId, title: props.value, style: { fontSize: '0.85rem' } },
                }}
            />
            <IconButton
                size="small"
                onClick={props.onPick}
                data-testid={`${props.testId}-pick`}
            >
                <MoreHoriz />
            </IconButton>
        </Box>
    );
}
