export const normalizeChannelName = (value) => value.trim().toLowerCase().replace(/^#+/, "").replace(/\s+/g, "-");
