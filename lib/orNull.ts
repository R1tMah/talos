/**
 * Blank (empty or only spaces) becomes null, for the write functions' optional arguments. The
 * cast is because the generated arg types say string, though every one of them takes null.
 */
export const orNull = (v: string | null | undefined) => (v?.trim() ? v : null) as string;
