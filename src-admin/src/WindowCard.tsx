import React from 'react';
import { Box, ButtonBase, Collapse, Paper, Typography, useMediaQuery } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';

/** One window as a card for screens the table does not fit on: closed it says which blind it has, open it shows the fields. */
export default function WindowCard(props: {
    /** key of the window, for the test ids */
    id: string;
    title: string;
    /** where the window is and what kind it is */
    place: string;
    /** the state of its blind, or that it has none */
    blind: string;
    /** where the adapter writes its own states of this window */
    path: string;
    enabled: boolean;
    /** the switch that is in reach without opening the card */
    toggle: React.ReactNode;
    fields: { label: string; field: React.ReactNode }[];
}): React.JSX.Element {
    const [open, setOpen] = React.useState(false);
    const details = React.useId();
    return (
        <Paper
            variant="outlined"
            sx={{ minWidth: 0 }}
            data-testid={`window-card-${props.id}`}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', pr: 1 }}>
                <ButtonBase
                    onClick={() => setOpen(!open)}
                    aria-expanded={open}
                    aria-controls={details}
                    data-testid={`window-open-${props.id}`}
                    sx={{
                        flex: 1,
                        minWidth: 0,
                        p: 1.5,
                        gap: 1,
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        opacity: props.enabled ? 1 : 0.6,
                    }}
                >
                    <ExpandMore sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                    <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2">{props.title}</Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block' }}
                        >
                            {props.place}
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                            sx={{ display: 'block' }}
                        >
                            {props.blind}
                        </Typography>
                    </Box>
                </ButtonBase>
                {props.toggle}
            </Box>
            <Collapse
                in={open}
                unmountOnExit
                id={details}
            >
                <Box sx={{ px: 1.5, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    {props.fields.map(f => (
                        <Box key={f.label}>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ display: 'block' }}
                            >
                                {f.label}
                            </Typography>
                            {f.field}
                        </Box>
                    ))}
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                        data-testid={`window-states-${props.id}`}
                    >
                        {props.path}
                    </Typography>
                </Box>
            </Collapse>
        </Paper>
    );
}

/** Shows `narrow` on screens below the width `xl`, `wide` from there on. */
export function ByWidth(props: {
    /** the media query of the theme for the narrow screens */
    query: string;
    narrow: () => React.JSX.Element;
    wide: () => React.JSX.Element;
}): React.JSX.Element {
    const narrow = useMediaQuery(props.query, { noSsr: true });
    return narrow ? props.narrow() : props.wide();
}
