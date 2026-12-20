// Where Rawfill lives. RAWFILL_API points the hosted calls somewhere else (for example a test deployment);
// the Cold storage list and the links follow it unless RAWFILL_SITE says otherwise.
const strip = s => String(s).trim().replace(/\/+$/, '');
const originOf = s => { try { return new URL(s).origin; } catch { return null; } };

export const API = strip(process.env.RAWFILL_API || 'https://rawfill.xyz/v1');
export const SITE = strip(process.env.RAWFILL_SITE || (process.env.RAWFILL_API && originOf(API)) || 'https://rawfill.xyz');
