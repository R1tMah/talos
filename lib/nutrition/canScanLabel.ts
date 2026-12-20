/**
 * Whether Add food offers Scan label. The scan reads the photo with Claude, so not once the
 * user's AI is known to be off. Everything else in Add food, the USDA catalog included, makes
 * no model call and stays.
 */
export const canScanLabel = (aiOff: boolean | null): boolean => aiOff !== true;
