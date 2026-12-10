const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres rejects anything else with an error, where the answer is simply "no such row". */
export const isUuid = (value: string): boolean => UUID.test(value);
