/** A persona's sign-in. Every one is `9i-<name>@talos.app`, so none can be the owner's or the demo's. */
export const personaEmail = (name) => `9i-${name}@talos.app`;
