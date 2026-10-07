// What other people may see: pure rules shared by the Hub (worker.js) and the plain-node unit test
// (test/invisivel-unit.js). No Cloudflare imports here, so Node can load this file as is.

// ---------- call reports: IP addresses never belong in one ----------
// The app strips them already; this is the server's own pass over the report's JSON text.
// IPv4, and IPv6 in any form, compressed ones included ("2804:14c::1", "fe80::1", "::ffff:"): a run of
// hex groups with 2+ colons and at least one hex digit.
export const stripIps = (s) => s.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, 'x.x.x.x')
  .replace(/(?<![\w:])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![\w:])/gi, (m) => (/[0-9a-f]/i.test(m) && m.split(':').length >= 3 ? 'x::x' : m));

// ---------- invisible mode ----------
// An invisible user (user.invisible true, set by 'presence:set') is online for themselves and offline
// for everybody else: presence events, the bootstrap's online list and anything that counts who is
// online. They keep using everything (chat, DMs, calls); joining a call shows them in that room's
// participant list, since the people in the call must see who is talking.
// shownOnline: does viewerId see subjectId as online? (online = subject has a live socket)
export const shownOnline = (online, subject, viewerId) => !!online && !!subject && (viewerId === subject.id || !subject.invisible);

// Bootstrap's online list for viewerId: who of their related people they may see online.
export const onlineFor = (onlineIds, users, viewerId, related) =>
  onlineIds.filter((id) => related.has(id) && shownOnline(true, users[id] || { id }, viewerId));

// Who gets a presence event about subject going online/offline: the viewers that may see it.
// Nobody else gets anything at all (not even an "offline"), so the timing of an invisible user's
// logins never reaches anyone. The subject's own sockets always get the real value.
export const presenceTargets = (viewerIds, subject) => [...viewerIds].filter((id) => id === subject.id || !subject.invisible);

// Typing indicator: never sent for an invisible user (it would show them active).
export const typingShown = (subject) => !subject?.invisible;
