import { scaleColour } from '../../theme';

/** Colour for a 1-7 rating on the shared light-to-dark green ramp. */
export const getColorForValue = (value: number): string => scaleColour(value);
