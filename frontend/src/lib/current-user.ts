/**
 * A stand-in for the signed-in teacher. There is no authentication yet: nothing is sent to the
 * server and no data is kept per user.
 */
export const CURRENT_USER = { name: "John Doe", initials: "JD" } as const;
