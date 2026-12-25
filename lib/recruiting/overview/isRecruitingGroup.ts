// No "use client": pure, so it's unit tested.

/** A group holding the Applications card is a recruiting workspace, whatever it's named: its page opens on the overview. */
export const isRecruitingGroup = (memberIds: readonly string[]) => memberIds.includes("applications");
