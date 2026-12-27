/** Chat's EOD button: the owner's alone, from their start hour, and not mid-interview or with AI off. */
export const eodButtonShown = ({ owner, eodTime, interviewing, aiOff }: { owner: boolean | null; eodTime: boolean; interviewing: boolean; aiOff: boolean }) =>
  owner === true && eodTime && !interviewing && !aiOff;
