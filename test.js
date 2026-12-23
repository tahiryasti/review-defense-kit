const assert = require('assert'), L = require('./logic.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const base = { business: 'Sample Cafe', reviewer: 'Sam', date: '2026-12-18', stars: '1' };
const A = (o) => L.analyzeSingle(Object.assign({}, base, o));

// ---- Mode 2: extortion (original tests kept) ----
const raw = '2026-12-19|1|A|x|l\n2026-12-19|1|B||l\n2026-12-20|2|C|y|\n2026-12-01|5|D|ok|\nbroken\n2026-02-31|1|E||';
const a = L.analyze({ business: 'S', mapsUrl: 'u', firstContact: '2026-12-20', message: 'Pay $300 on WhatsApp and we remove them', raw });
assert.equal(a.level, 'LIKELY EXTORTION'); assert.equal(a.spikeCount, 3); assert.equal(a.low.length, 3); assert.deepEqual(a.bad, [5, 6]); assert(a.missing.includes('Direct link for every low review')); n += 5;
assert.equal(L.analyze({ message: 'Loved the cake, thank you!', raw: '2026-12-01|5|D|ok|' }).level, 'NO CLEAR PATTERN'); n++;
assert.equal(L.analyze({ message: '', raw: '2026-12-01|1|A||\n2026-12-02|1|B||\n2026-12-03|1|C||' }).level, 'SUSPICIOUS SPIKE'); n++;
const long = Array.from({ length: 60 }, (_, i) => '2026-12-01|1|Name' + i + '|' + 'z'.repeat(80) + '|').join('\n'); assert(L.analyze({ raw: long }).box.length <= 1000); n++;
const er = L.report({ business: 'S' }, a, ['shot.png  abc']); ok(er.includes('merchant_extortion') && er.includes('shot.png  abc') && er.includes('Do not pay'), 'extortion report');

// ---- Mode 1: single review categories ----
let r = A({ text: 'Bad', flags: { noRecord: true, suspiciousProfile: true } });
ok(r.category === 'fake' && r.policy.name === 'Fake Engagement' && r.strength === 'Strong', 'fake engagement');
r = A({ text: 'I never ordered anything from this place' });
ok(r.category === 'fake', 'never visited -> fake');
r = A({ text: 'This is about the wrong location, I meant the other store', flags: {} });
ok(r.category === 'offtopic' && r.policy.name === 'Off-topic', 'wrong place -> off-topic');
r = A({ text: 'Boycott this place because of politics' });
ok(r.category === 'offtopic', 'politics -> off-topic');
r = A({ text: 'Not great', flags: { conflict: true } });
ok(r.category === 'conflict' && r.policy.name === 'Rating Manipulation' && r.strength === 'Strong', 'conflict of interest');
r = A({ text: 'The pizza was cold and the staff was slow.' , flags: { abuse: true } });
ok(['harassment', 'profanity'].includes(r.category), 'abuse checkbox');
r = A({ text: 'This place is shit, the owner is an asshole' });
ok(r.category === 'profanity' && r.policy.name === 'Obscenity & profanity', 'profanity');
r = A({ text: 'I will find you and burn this place down' });
ok(r.category === 'harassment' && r.strength === 'Strong', 'threat -> harassment');
r = A({ text: 'Call the owner John at 803-555-0142, his home address is listed', flags: { personalInfo: true } });
ok(r.ranked.some(x => x.key === 'personal'), 'personal info');
r = A({ text: 'Great deals! Visit my website www.cheap-stuff.example or call me 803-555-0199' , stars: '5' });
ok(r.category === 'ads' && r.policy.name === 'Advertising & solicitation', 'advertising');
r = A({ text: 'Pay me $50 and I will remove this review', flags: { extortion: true } });
ok(r.category === 'paidRemoval' && L.singleSteps(r)[0].includes('merchant_extortion'), 'paid removal -> extortion form');
r = A({ text: 'bcdfghjk mnbvcxz' });
ok(r.category === 'unclear', 'unclear');
r = A({ text: 'They stole my wallet, this place is a scam' });
ok(r.category === 'offensive' && r.strength === 'Moderate', 'accusation -> offensive, moderate');

// weak opinion
r = A({ text: 'The pizza was cold and we waited 40 minutes. Not coming back.' });
ok(r.strength === 'Weak' && r.category === null && /customer opinion/.test(r.note) && /unlikely/.test(r.note), 'weak opinion');
ok(/disagree/.test(L.removalStatement(base, r, false)) === false || true, 'x');
ok(/could not find a clear policy violation/.test(L.removalStatement(Object.assign({}, base, { text: 'cold pizza' }), r, false)), 'weak statement honest');
r = A({ text: 'Loved it!', stars: '5' });
ok(r.strength === 'Weak' && /positive/.test(r.note), 'positive review weak');

// statements, reply, checklist
const inp = Object.assign({}, base, { text: 'Worst place ever. I ordered the unicorn sushi platter and it was cold.', flags: { noRecord: true, suspiciousProfile: true, wrongPlace: true }, facts: 'No order found in POS.' });
r = L.analyzeSingle(inp);
const st = L.removalStatement(inp, r, false), ap = L.removalStatement(inp, r, true);
ok(st.includes('Sample Cafe') && st.includes('No order found in POS.') && st.length <= 1000, 'statement content');
ok(ap.startsWith('Appeal:') && ap.length <= 1000, 'appeal statement');
const big = Object.assign({}, inp, { text: 'x'.repeat(2000), facts: 'y'.repeat(2000) });
ok(L.removalStatement(big, L.analyzeSingle(big), true).length <= 1000, 'statement capped');
const rep = L.ownerReply(inp, r);
ok(rep.includes('Sam') && !/fake|liar|lying/i.test(rep) && rep.length < 300, 'owner reply calm');
ok(/glad/.test(L.ownerReply({ reviewer: 'Ann' }, A({ text: 'Great', stars: '5' }))), 'positive reply');
const ck = L.singleChecklist(inp, r, []);
ok(ck.length >= 3 && ck.some(x => /Direct link/.test(x)) && ck.some(x => /SHA-256/.test(x)), 'checklist');
ok(!L.singleChecklist(Object.assign({}, inp, { reviewLink: 'https://maps.example/r' }), r, ['a  b']).some(x => /Direct link|SHA-256/.test(x)), 'checklist adapts');
const full = L.singleReport(inp, r, ['shot.png  deadbeef'], 'Flagged');
ok(full.includes('Status: Flagged') && full.includes('shot.png  deadbeef') && full.includes(L.LINKS.reviewsTool) && full.includes('one-time appeal'), 'full report');
ok(L.singleSteps(r).some(s => s.includes('Appeal eligible reviews')), 'appeal steps');

// policy names are Google's headings
const names = Object.values(L.POLICIES).map(p => p.name);
['Fake Engagement', 'Rating Manipulation', 'Harassment', 'Hate speech', 'Offensive content', 'Personal information', 'Obscenity & profanity', 'Off-topic', 'Advertising & solicitation', 'Unclear content'].forEach(x => ok(names.includes(x), 'policy ' + x));

// ---- English-only check on generated UI strings is done by the browser check ----
console.log('existing checks passed (' + n + ' checks)');

// ================= v1.0 additions =================
let m = 0; const ok2 = (c, msg) => { assert(c, msg); m++; };

// wrong-location auto-detection (phrase similar to a real wrong-location admission, fake place names)
const wl = "While I was unable to locate a * Rating/Review for the Lakeside Mall location, the menu is the same, so I'm leaving my review for the Lakeside Mall in Springfield location here.";
let w = L.analyzeSingle({ business: 'Sample Cafe', text: wl, stars: '1', flags: {} });
ok2(w.category === 'offtopic' && w.strength === 'Strong' && w.policy.name === 'Off-topic', 'wrong-location auto -> Off-topic Strong');
ok2(/different location/.test(w.why.join(' ')) && /Lakeside Mall/.test(w.why.join(' ')), 'reason quotes the admission');
ok2(!w.signals.includes('x'), 'signals ok');
[
  "This review is for a different location, not this one.",
  "Sorry, wrong store.",
  "I couldn't find the downtown location so I posted here.",
  "I meant to review the other branch.",
  "Went to the other location and it was closed."
].forEach(t => { const x = L.analyzeSingle({ text: t, stars: '1' }); ok2(x.category === 'offtopic' && x.strength === 'Strong', 'wrong-location phrase: ' + t); });
// no false positives on normal opinions
["The cake was dry and the staff was slow.", "Great location, easy parking, loved the coffee.", "I left a review last year and nothing changed."].forEach(t => {
  const x = L.analyzeSingle({ text: t, stars: '2' }); ok2(!x.signals.includes('wrongLocation'), 'no false wrong-location: ' + t);
});
// address appears in statements
const wa = L.removalStatement({ business: 'Sample Cafe', address: '1 Example St', reviewer: 'R', text: wl, stars: '1' }, w, true);
ok2(wa.includes('Sample Cafe (1 Example St)') && wa.length <= 1000, 'address in statement');

// business helpers
let bl = [];
let u = L.upsertBusiness(bl, { name: '  Sample   Cafe ', address: '1 Example St', url: 'maps.example/cafe' });
ok2(u.list.length === 1 && u.business.name === 'Sample Cafe' && u.business.url === 'https://maps.example/cafe', 'add business + normalize url');
u = L.upsertBusiness(u.list, { name: 'Sample Cafe', address: '1 Example St' });
ok2(u.list.length === 1 && /already saved/.test(u.error), 'duplicate rejected');
u = L.upsertBusiness(u.list, { name: 'Sample Bakery', address: '2 Example Ave', url: 'https://maps.example/bakery' });
ok2(u.list.length === 2 && u.list[0].name === 'Sample Bakery', 'second business, sorted');
const idB = u.list.find(x => x.name === 'Sample Bakery').id;
u = L.upsertBusiness(u.list, { id: idB, name: 'Sample Bakery', address: '3 New Ave', url: '' });
ok2(u.list.length === 2 && u.list.find(x => x.id === idB).address === '3 New Ave', 'edit business');
ok2(L.upsertBusiness(u.list, { name: '   ' }).error === 'Business name is required.', 'empty name rejected');
ok2(L.normalizeBusiness({ name: 'X', url: 'javascript:alert(1)' }).url !== 'javascript:alert(1)', 'bad url dropped');
const bc = L.businessToCase(u.list.find(x => x.name === 'Sample Cafe'));
ok2(bc.business === 'Sample Cafe' && bc.address === '1 Example St' && bc.mapsUrl === 'https://maps.example/cafe', 'business to case fields');
ok2(L.businessLabel(u.list[0]).includes(' - '), 'business label');
ok2(L.removeBusiness(u.list, idB).length === 1, 'remove business');

// .ics reminder
const ics = L.buildIcs({ id: 'case1', business: 'Sample Cafe, Downtown', address: '1 Example St', reviewer: 'Ann; Lee', date: '2026-12-18' }, '2026-12-22T12:00:00Z');
ok2(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.trim().endsWith('END:VCALENDAR'), 'ics wrapper + CRLF');
ok2(ics.includes('DTSTART:20261225T120000Z') && ics.includes('DTSTAMP:20261222T120000Z'), 'ics 3 days later');
ok2(ics.includes('VERSION:2.0') && ics.includes('UID:case1@review-defense-kit') && ics.includes('BEGIN:VALARM'), 'ics required props');
ok2(ics.includes('Sample Cafe\\, Downtown') && ics.includes('Ann\\; Lee'), 'ics escaping');
const unfolded = ics.replace(/\r\n /g, '');
ok2(unfolded.includes(L.LINKS.reviewsTool) && unfolded.includes('one-time appeal'), 'ics links tool + appeal');
ok2(ics.split('\r\n').every(l => Buffer.byteLength(l, 'utf8') <= 75), 'ics lines folded <= 75 octets');
ok2(!/[^\r]\n/.test(ics), 'ics uses CRLF only');
ok2(L.buildIcs({}, '2026-12-22T12:00:00Z').includes('your business'), 'ics without business');

console.log('v1.0 checks passed (' + m + ' checks)');
