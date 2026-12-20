/** Whether this user can have Watch at all: the owner, or everyone once FLAGS.betaWatch is on. */
export const canHaveWatch = (owner: boolean | null, betaWatch: boolean) => owner === true || betaWatch;
