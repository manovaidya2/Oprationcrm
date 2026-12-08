// A fee paid out of a centre's advance is saved with this mode: it has no bank, UTR or account to show
export const ADVANCE_MODE = 'Adjusted from advance';
export const fromAdvance = tx => tx?.mode === ADVANCE_MODE;
export const viaMode = mode => (mode === ADVANCE_MODE ? mode : `via ${mode}`);
