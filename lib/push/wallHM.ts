/** "HH:MM" of a wallClock() value. */
export const wallHM = (wall: number) => new Date(wall).toISOString().slice(11, 16);
