/** Add ?all to the address to open jets, weapons, rules and modes that are not finished yet. For testing, nothing links to it. */
export const ALL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('all');
