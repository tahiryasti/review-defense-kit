// Review Defense Kit - pure logic. Runs in the browser (classic script, works via file://) and in Node (tests).
// No network calls. Policy names below are the headings on Google's "Prohibited & restricted content" page
// (https://support.google.com/contributionpolicy/answer/7400114), checked on Dec 22, 2026.

const LINKS = {
  reportHelp: 'https://support.google.com/business/answer/4596773?hl=en',
  reviewsTool: 'https://support.google.com/business/workflow/9945796?hl=en',
  policy: 'https://support.google.com/contributionpolicy/answer/7400114?hl=en',
  extortionHelp: 'https://support.google.com/business/answer/16404809?hl=en',
  extortionForm: 'https://support.google.com/business/contact/merchant_extortion?hl=en',
  shareReviewLink: 'https://support.google.com/business/answer/3474050?hl=en#share_review'
};

// ---------- helpers ----------
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const short = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 3).trim() + '...' : s; };

// ---------- Mode 2: Extortion / Review Attack Wave (kept from v1, polished) ----------
const DEMAND = [
  ['Asks for money', /(\$\s?\d|\b\d+\s?(usd|usdt|dollars?)\b|\bpay(ment)?\b|\bfee\b|bitcoin|crypto|gift ?card|zelle|cash ?app|western union)/i],
  ['Offers removal of reviews', /\b(remove|delete|take down|clean up)\b/i],
  ['Threatens more reviews', /(more reviews|every (day|hour)|keep (posting|going)|will (post|continue|send)|or else|until you)/i],
  ['Moves you to private chat', /(whatsapp|telegram|signal app|wa\.me|t\.me)/i]
];
function signals(msg){ return DEMAND.filter(([, re]) => re.test(msg || '')).map(([n]) => n); }

// One review per line: YYYY-MM-DD | stars | reviewer | text | link
function parseReviews(raw){
  const ok = [], bad = [];
  (raw || '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [date, stars, name, text = '', link = ''] = line.split('|').map(s => s.trim());
    const s = Number(stars), t = Date.parse(date + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(t) || new Date(t).toISOString().slice(0,10) !== date || !Number.isInteger(s) || s < 1 || s > 5 || !name) bad.push(i + 1);
    else ok.push({ date, t, stars: s, name, text, link });
  });
  return { ok, bad };
}

// Spike = 3+ low (1-2 star) reviews inside any 48-hour window (3 calendar days, inclusive).
function spike(reviews){
  const low = reviews.filter(r => r.stars <= 2).sort((a, b) => a.t - b.t);
  let best = [];
  low.forEach((r, i) => {
    const win = low.slice(i).filter(x => x.t - r.t <= 2 * 864e5);
    if (win.length > best.length) best = win;
  });
  return { low, window: best, isSpike: best.length >= 3 };
}

function analyze({ business, mapsUrl, message, firstContact, raw }){
  const { ok, bad } = parseReviews(raw);
  const sp = spike(ok), sig = signals(message);
  const demand = sig.includes('Asks for money') && sig.length >= 2;
  const level = demand && sp.low.length ? 'LIKELY EXTORTION' : sp.isSpike ? 'SUSPICIOUS SPIKE' : demand ? 'DEMAND MESSAGE' : 'NO CLEAR PATTERN';
  const list = sp.low;
  let box = list.map(r => r.name + ' (' + r.date + '): ' + (r.text || '[no text]')).join('\n');
  if (box.length > 1000) box = list.map(r => r.name + ': ' + (r.link || r.date)).join('\n').slice(0, 1000);
  if (box.length > 1000) box = list.map(r => r.name + ' (' + r.date + ')').join('; ').slice(0, 1000);
  const missing = [];
  if (!business) missing.push('Business name');
  if (!mapsUrl) missing.push('Google Maps link of your business');
  if (!firstContact) missing.push('Date of first demand');
  if (list.some(r => !r.link)) missing.push('Direct link for every low review');
  if (!message) missing.push('Text of the demand (and screenshots)');
  return { level, sig, bad, low: list, spikeCount: sp.window.length, box, missing };
}

function report(input, a, files = []){
  return [
    'REVIEW INCIDENT FILE (draft - check every line before you send it)',
    'Business: ' + (input.business || '-'),
    ...(clean(input.address) ? ['Address: ' + clean(input.address)] : []),
    'Maps link: ' + (input.mapsUrl || '-'),
    'First demand: ' + (input.firstContact || '-'),
    'Low reviews: ' + a.low.length + (a.low.length ? ' (' + a.low[0].date + ' to ' + a.low[a.low.length-1].date + ')' : ''),
    'Pattern: ' + a.level + (a.sig.length ? ' | ' + a.sig.join(', ') : ''),
    '', '--- For the Google form review box (max 1000 characters) ---', a.box,
    '', '--- Review links ---', ...a.low.map(r => r.name + ': ' + (r.link || 'MISSING')),
    '', '--- Demand message (copied as received) ---', input.message || '-',
    '', '--- Evidence files (SHA-256 fingerprint) ---', ...(files.length ? files : ['none added']),
    '', '--- Still missing ---', ...(a.missing.length ? a.missing.map(m => '- ' + m) : ['nothing']),
    '', 'Report form: ' + LINKS.extortionForm,
    'Google help page: ' + LINKS.extortionHelp,
    'Do not pay. Do not reply to the sender. This file is not legal advice.'
  ].join('\n');
}

// ---------- Mode 1: Single Review Removal ----------
// flags: noRecord, suspiciousProfile, wrongPlace, conflict, abuse, personalInfo, extortion
const POLICIES = {
  fake: {
    name: 'Fake Engagement',
    rule: 'Google does not allow "Content that is not based on a real experience or does not accurately represent the location or product in question."',
    reportHint: 'Pick the closest reason in the report menu (Google\'s help page gives "Spam" as an example).',
    evidence: [
      'Screenshot of the full review: reviewer name, stars, date, and text.',
      'Screenshot of the reviewer\'s public profile (number of reviews, other places reviewed).',
      'A short note on how you searched your records (POS, orders, reservations, delivery apps) and found no matching customer.',
      'If the review names a product, place, or detail you do not have: a screenshot of your menu, product list, or store photos that shows this.'
    ],
    reply: 'Hi {name}, thank you for your feedback. We checked our records and could not find a visit or order that matches this review. Please contact us directly with the date of your visit so we can look into it.'
  },
  conflict: {
    name: 'Rating Manipulation',
    rule: 'Google does not allow "Content that is based on a conflict of interest", for example current or former employment, or industry competitors.',
    reportHint: 'Pick the closest reason in the report menu (Google\'s help page gives "Spam" as an example).',
    evidence: [
      'Screenshot of the full review and the reviewer\'s public profile.',
      'Proof of the connection: for example, a former employee\'s work dates, or the reviewer\'s link to a competing business.',
      'Any messages that show the reviewer\'s motive (only if you have them).'
    ],
    reply: 'Hi {name}, thank you for taking the time to leave a review. We take all feedback seriously and we are happy to talk about any concern directly. Please feel free to contact us.'
  },
  paidRemoval: {
    name: 'Fake Engagement',
    rule: 'Google does not allow offers of "payment, discounts, free goods and/or services - in exchange for ... removal of a negative review", and fake engagement includes reviews tied to this.',
    reportHint: 'If someone asked for money or favors to remove reviews, use Google\'s merchant extortion report form instead of (or in addition to) a normal flag.',
    evidence: [
      'Screenshot of the message offering to remove the review, with date, time, and sender details.',
      'Screenshot of the review itself.',
      'Do not pay and do not reply to the sender.'
    ],
    reply: 'Hi {name}, thank you for your feedback. We would like to understand your experience better. Please contact us directly so we can help.'
  },
  harassment: {
    name: 'Harassment',
    rule: 'Google does not allow content that harasses people or businesses, including "a specific threat of harm" and doxxing.',
    reportHint: 'Pick the closest reason in the report menu.',
    evidence: [
      'Screenshot of the full review, showing the threatening or harassing words.',
      'Any related messages from the same person.'
    ],
    reply: 'Hi {name}, we are sorry you feel this way. We want every guest to feel welcome, and we are always open to a respectful conversation. Please contact us directly if you would like to talk.'
  },
  hate: {
    name: 'Hate speech',
    rule: 'Google does not allow content that is "dehumanizing, belittling, or vilifies individuals or groups based on a protected characteristic".',
    reportHint: 'Pick the closest reason in the report menu.',
    evidence: ['Screenshot of the full review, showing the hateful words.', 'Any related messages from the same person.'],
    reply: 'Hi {name}, we welcome everyone at our business and treat all guests with respect. If you had a problem during your visit, please contact us directly so we can address it.'
  },
  offensive: {
    name: 'Offensive content',
    rule: 'Google does not allow content that attacks other individuals, and it does not allow "Unsubstantiated allegations of unethical behavior or criminal wrongdoing". Google does allow reviews that describe negative experiences in a respectful way.',
    reportHint: 'Pick the closest reason in the report menu.',
    evidence: [
      'Screenshot of the full review.',
      'If the review makes an accusation (for example theft or fraud): any record that shows what really happened, such as a receipt, camera log note, or staff report.'
    ],
    reply: 'Hi {name}, we are sorry to hear about your experience. We take concerns like this seriously. Please contact us directly so we can review what happened and help.'
  },
  personal: {
    name: 'Personal information',
    rule: 'Google says: "Do not distribute or post personal information without consent", for example a person\'s full or last name, phone number, or financial information.',
    reportHint: 'Pick the closest reason in the report menu.',
    evidence: [
      'Screenshot of the full review, showing the personal details.',
      'A note saying whose information it is and that they did not agree to share it.'
    ],
    reply: 'Hi {name}, thank you for your feedback. For everyone\'s privacy, we ask that personal details are not shared in public reviews. Please contact us directly so we can help you.'
  },
  profanity: {
    name: 'Obscenity & profanity',
    rule: 'Google says: "We will remove obscene and profane content", including "profanity or obscenity to offend other users or emphasize criticism".',
    reportHint: 'Pick the closest reason in the report menu (Google\'s help page gives "Profanity" as an example).',
    evidence: ['Screenshot of the full review, showing the profane words.'],
    reply: 'Hi {name}, we are sorry your visit did not meet your expectations. We would like to hear more about what happened. Please contact us directly so we can make it right.'
  },
  offtopic: {
    name: 'Off-topic',
    rule: 'Google says reviews should be "based on your experience ... at a specific location" and does not allow "general, political, or social commentary or personal rants".',
    reportHint: 'Pick the closest reason in the report menu.',
    evidence: [
      'Screenshot of the full review.',
      'If it is about another business or location: a screenshot showing the name or address it mentions.'
    ],
    reply: 'Hi {name}, thank you for your message. If you visited {business}, we would be happy to hear about your experience. Please contact us directly.'
  },
  ads: {
    name: 'Advertising & solicitation',
    rule: 'Google says: "don\'t post content for advertising or solicitation purposes", including posting "email addresses, phone numbers, social media links, or links to other websites" in reviews.',
    reportHint: 'Pick the closest reason in the report menu (Google\'s help page gives "Spam" as an example).',
    evidence: ['Screenshot of the full review, showing the phone number, email, link, or promotion.'],
    reply: 'Hi {name}, thank you for your message. If you have feedback about your visit, please contact us directly.'
  },
  unclear: {
    name: 'Unclear content',
    rule: 'Google does not allow "content that lacks meaning across languages, such as a random group of characters".',
    reportHint: 'Pick the closest reason in the report menu (Google\'s help page gives "Spam" as an example).',
    evidence: ['Screenshot of the full review.'],
    reply: 'Hi {name}, thank you for your review. If there is something you would like to share about your visit, please contact us directly.'
  }
};

const RX = {
  profanity: /\b(f+u+c+k\w*|sh[i1]t\w*|b[i1]tch\w*|assholes?|bastards?|damn|crap|motherf\w*|dickhead|wtf|bullshit)\b|f\W?u\W?c\W?k/i,
  threat: /\b(kill (you|them|him|her)|i will find you|burn (it|this place|you) down|watch your back|you will (pay|regret)|threat(en)?)\b/i,
  harass: /\b(harass\w*|stalk\w*|idiot|moron|stupid (owner|staff|manager)|loser)\b/i,
  hate: /\b(go back to your country|terrorists?|racist slur)\b/i,
  accusation: /\b(steal|stole|stolen|thie(f|ves)|scam(mer|med)?|fraud|criminal|illegal|launder\w*|poison(ed)?)\b/i,
  politics: /\b(politic\w*|election|vote for|boycott|government|president|war in|religion|protest)\b/i,
  wrongPlace: /\b(wrong (place|location|business|store|shop|restaurant)|meant for (another|a different)|different (location|store|restaurant)|never been here,? but)\b/i,
  // Reviewer admits the review is for a different location / store (e.g. "leaving my review for the ... location here").
  wrongLocation: new RegExp([
    "\\bleaving (my|this|a) (review|rating)\\b[^.!?]{0,120}\\bhere\\b",
    "\\b(posting|writing|leaving) (my|this) (review|rating) (here|on this page)\\b[^.!?]{0,80}\\b(for|about)\\b",
    "\\b(different|other|another) (location|store|branch|shop|restaurant|kiosk|franchise)\\b",
    "\\bwrong (location|store|branch|shop|restaurant|business|place|kiosk)\\b",
    "\\b(unable|not able) to (locate|find)\\b[^.!?]{0,80}\\b(location|store|branch|page|listing|profile)\\b",
    "\\b(couldn'?t|could not|can'?t|cannot) (locate|find)\\b[^.!?]{0,80}\\b(location|store|branch|page|listing|profile)\\b",
    "\\bmeant (to|for) (review|the other|another|a different)\\b",
    "\\bintended for (the |a |another )?(other|different)? ?(location|store|branch)\\b",
    "\\breview (is )?(for|about) (the|their|a) [^.!?]{0,60}\\b(location|store|branch) in\\b"
  ].join('|'), 'i'),
  neverVisited: /\b(never (been|visited|went|ordered|tried)|have not been|haven't been|did not visit|didn't visit)\b/i,
  ad: /(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b|\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\b(call|text|whatsapp|dm) (me|us)\b|\bfor (cheap|best) (price|deal)s?\b|\bvisit my\b|\bcheck out my\b)/i,
  extortion: /\b(pay|payment|\$\s?\d|refund|free|money|compensat\w*)\b.{0,60}\b(remove|delete|change|take down|update)\b.{0,30}\b(review|rating|star)|\b(remove|delete|change|take down)\b.{0,30}\b(review|rating)\b.{0,60}\b(pay|payment|\$\s?\d|refund|free|money)\b/i,
  personalPhone: /\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/,
  personalOther: /\b(\d{3}-\d{2}-\d{4}|\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}|home address|lives at|his address|her address)\b/i
};

function quoteWrongLocation(text){
  const m = RX.wrongLocation.exec(text || '');
  if (!m) return '';
  // include the rest of the sentence so the quote shows the other location's name
  const start = m.index; let end = start + m[0].length;
  const tail = (text || '').slice(end); const stop = tail.search(/[.!?\n]/);
  end += stop >= 0 ? stop : Math.min(tail.length, 60);
  return ': "' + short((text || '').slice(start, end), 160) + '"';
}

function textSignals(text){
  const t = text || '', s = [];
  if (RX.profanity.test(t)) s.push('profanity');
  if (RX.threat.test(t)) s.push('threat');
  if (RX.harass.test(t)) s.push('harassment');
  if (RX.hate.test(t)) s.push('hate');
  if (RX.accusation.test(t)) s.push('accusation');
  if (RX.politics.test(t)) s.push('politics');
  if (RX.wrongPlace.test(t)) s.push('wrongPlace');
  if (RX.wrongLocation.test(t)) s.push('wrongLocation');
  if (RX.neverVisited.test(t)) s.push('neverVisited');
  if (RX.ad.test(t)) s.push('ad');
  if (RX.extortion.test(t)) s.push('extortion');
  if (RX.personalOther.test(t)) s.push('personal');
  const letters = t.replace(/[^a-z]/gi, '');
  if (t.trim() && (letters.length < 2 || (t.trim().split(/\s+/).some(w => /^[^aeiouy]{6,}$/i.test(w))))) s.push('unclear');
  return s;
}

function analyzeSingle(input){
  const f = input.flags || {};
  const text = input.text || '';
  const sig = textSignals(text);
  const stars = Number(input.stars) || 0;
  const c = {}; // candidate -> {score, reasons[]}
  const add = (k, pts, why) => { c[k] = c[k] || { score: 0, reasons: [] }; c[k].score += pts; if (why && !c[k].reasons.includes(why)) c[k].reasons.push(why); };

  if (f.extortion || sig.includes('extortion')) add('paidRemoval', 6, f.extortion ? 'You marked: someone offered to remove the review for money or freebies.' : 'The text seems to link removing or changing the review to money or a freebie.');
  if (sig.includes('hate')) add('hate', 6, 'The text contains words that may target a protected group.');
  if (f.abuse) add(sig.includes('profanity') && !sig.includes('threat') && !sig.includes('harassment') ? 'profanity' : 'harassment', 5, 'You marked: the review contains profanity, harassment, or threats.');
  if (sig.includes('threat')) add('harassment', 6, 'The text contains a threat.');
  if (sig.includes('harassment')) add('harassment', 4, 'The text contains harassing or insulting words about people.');
  if (sig.includes('profanity')) add('profanity', 5, 'The text contains profanity.');
  if (f.personalInfo || sig.includes('personal')) add('personal', 5, f.personalInfo ? 'You marked: the review exposes personal information.' : 'The text seems to contain personal details.');
  if (f.conflict) add('conflict', 6, 'You marked: the reviewer is a competitor or a current/former employee.');
  if (f.wrongPlace || sig.includes('wrongPlace') || sig.includes('wrongLocation')) {
    const auto = sig.includes('wrongLocation') ? 'The reviewer says the review is for a different location or store' + quoteWrongLocation(text) + '.' : 'The text suggests the review is about a different place.';
    add('offtopic', 5, f.wrongPlace && !(sig.includes('wrongLocation') || sig.includes('wrongPlace')) ? 'You marked: the review mentions the wrong business, product, or location.' : auto);
  }
  if (sig.includes('politics')) add('offtopic', 4, 'The text contains political, social, or religious commentary.');
  if (sig.includes('ad')) add('ads', 4, 'The text contains a link, phone number, email, or promotion.');
  if (sig.includes('unclear')) add('unclear', 4, 'The text looks like random characters.');
  if (f.noRecord) add('fake', 4, 'You marked: no matching customer, order, or POS record.');
  if (f.suspiciousProfile) add('fake', 2, 'You marked: the reviewer has only 1 review or a suspicious profile.');
  if (sig.includes('neverVisited')) add('fake', 4, 'The reviewer says they never visited or ordered.');
  if (sig.includes('accusation') && !c.harassment) add('offensive', 3, 'The text makes an accusation (for example theft, scam, or fraud). It only helps if the claim is clearly untrue and you can show it.');

  const ranked = Object.entries(c).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  let strength, category, why, note = '';
  if (!best || best.score < 3) {
    strength = 'Weak'; category = null;
    why = best ? best.reasons : [];
    note = 'This review looks like a customer opinion. Google says it does not remove reviews just because a business disagrees with them, so removal is unlikely. A calm public reply is usually the best response.';
    if (stars >= 4) note = 'This is a positive or neutral review. Removal is very unlikely unless it breaks a clear rule.';
  } else {
    category = best.key;
    strength = best.score >= 5 ? 'Strong' : 'Moderate';
    why = best.reasons;
    if (strength === 'Moderate') note = 'There is a possible policy issue, but the evidence is limited. Add proof (for example records or profile screenshots) before you report.';
    else note = 'There is a clear policy issue to point to. Google still decides, and removal is never guaranteed.';
    if (category === 'offensive' && strength !== 'Strong') note = 'An accusation is only removable if it is unsubstantiated. If it describes a real bad experience, Google will likely keep it.';
  }
  return { strength, category, policy: category ? POLICIES[category] : null, why, note, signals: sig, ranked, stars };
}

function ownerReply(input, a){
  const name = clean(input.reviewer) || 'there';
  const business = clean(input.business) || 'our business';
  const tpl = a.policy ? a.policy.reply : (a.stars >= 4
    ? 'Thank you for your kind review, {name}! We are glad you enjoyed your visit and hope to see you again soon.'
    : 'Hi {name}, thank you for your feedback. We are sorry your experience was not what you expected. We would like to learn more and make it right. Please contact us directly.');
  return tpl.replace(/\{name\}/g, name).replace(/\{business\}/g, business);
}

function removalStatement(input, a, appeal){
  const b = (clean(input.business) || '[business name]') + (clean(input.address) ? ' (' + clean(input.address) + ')' : '');
  const who = clean(input.reviewer) || '[reviewer name]';
  const date = clean(input.date) || '[date]';
  const stars = input.stars ? input.stars + '-star' : '[stars]';
  const head = appeal ? 'Appeal: request to re-review a reported Google review.' : 'Request to review a Google review for removal.';
  const lines = [head, 'Business: ' + b + '.', 'Review: by ' + who + ', posted ' + date + ', ' + stars + '.'];
  if (input.reviewLink) lines.push('Review link: ' + clean(input.reviewLink));
  if (a.policy) {
    lines.push('Policy: ' + a.policy.name + ' (Google Maps user contributed content policy). ' + a.policy.rule);
    lines.push('Why this review matches:');
    a.why.forEach(w => lines.push('- ' + w.replace(/^You marked: /, '')));
  } else {
    lines.push('We could not find a clear policy violation in this review. Google does not remove reviews only because a business disagrees with them.');
  }
  if (clean(input.facts)) lines.push('Additional facts: ' + clean(input.facts));
  if (clean(text0(input.text))) lines.push('Review text: "' + short(input.text, 300) + '"');
  if (a.policy) lines.push('We ask Google to check this review against the ' + a.policy.name + ' policy.');
  let out = lines.join('\n');
  if (out.length > 1000) out = out.slice(0, 997) + '...';
  return out;
}
function text0(s){ return s == null ? '' : String(s); }

function singleChecklist(input, a, files = []){
  const items = [];
  const ev = a.policy ? a.policy.evidence : [
    'Screenshot of the full review (keep it for your records).',
    'Notes about what happened, in case the customer contacts you.'
  ];
  items.push(...ev);
  if (!clean(input.reviewLink)) items.push('Direct link to the review (open the review on Google Maps, use Share, copy the link).');
  if (!files.length) items.push('Add screenshots above so their SHA-256 fingerprints are saved with this case.');
  items.push('Save the date you reported the review, so you can check the status later.');
  return items;
}

function singleSteps(a){
  const steps = [
    'Save evidence first: take screenshots of the review and the reviewer\'s profile.',
    'Option A - from your Business Profile: open your Business Profile, select "Read reviews", select "Report" next to the review, choose the reason, and select "Send report".',
    'Option B - Reviews Management Tool (' + LINKS.reviewsTool + '): confirm the account email, select your business, choose "Report a new review for removal", select "Report" next to the review, choose the reason, and select "Submit".',
    a.policy ? 'Reason to choose: ' + a.policy.reportHint + ' The menu names can change, so pick the closest one and name the full policy "' + a.policy.name + '" in your appeal.' : 'If you still want to report it, choose the closest reason. A review that is only negative is usually not removed.',
    'Wait: Google says evaluation "typically takes several days". Check the status in the Reviews Management Tool: "Decision pending", "Report reviewed - no policy violation", or "Escalated - check your email for updates".',
    'If the status is "Report reviewed - no policy violation", you can submit a one-time appeal: in the Reviews Management Tool choose "Check the status of a review I reported previously and appeal options", select "Appeal eligible reviews", select the review (up to 10), select "Submit an appeal", fill out the form, and select "Submit". Paste the appeal statement below.',
    'While you wait, you can post the calm public reply below. Do not argue with the reviewer in public.'
  ];
  if (a.category === 'paidRemoval') steps.unshift('Someone offered to remove this review for money or freebies. Do not pay and do not reply. Report it with the merchant extortion form: ' + LINKS.extortionForm);
  return steps;
}

function singleReport(input, a, files = [], status = 'Draft'){
  return [
    'SINGLE REVIEW REMOVAL CASE (draft - check every line before you use it)',
    'Status: ' + status,
    'Business: ' + (clean(input.business) || '-'),
    ...(clean(input.address) ? ['Address: ' + clean(input.address)] : []),
    'Profile / Maps link: ' + (clean(input.mapsUrl) || '-'),
    'Reviewer: ' + (clean(input.reviewer) || '-'),
    'Review date: ' + (clean(input.date) || '-'),
    'Stars: ' + (input.stars || '-'),
    'Review link: ' + (clean(input.reviewLink) || '-'),
    'Review text: ' + (clean(input.text) || '-'),
    '', '--- Policy check ---',
    'Strength: ' + a.strength,
    'Suggested policy: ' + (a.policy ? a.policy.name : 'No clear policy violation (customer opinion)'),
    ...a.why.map(w => '- ' + w),
    a.note,
    '', '--- Steps ---', ...singleSteps(a).map((s, i) => (i + 1) + '. ' + s),
    '', '--- Removal statement ---', removalStatement(input, a, false),
    '', '--- Appeal statement (if the first report is rejected) ---', removalStatement(input, a, true),
    '', '--- Evidence checklist ---', ...singleChecklist(input, a, files).map(x => '- ' + x),
    '', '--- Evidence files (SHA-256 fingerprint) ---', ...(files.length ? files : ['none added']),
    '', '--- Calm public owner reply ---', ownerReply(input, a),
    '', 'Google help: ' + LINKS.reportHelp,
    'Google policy: ' + LINKS.policy,
    'This file is not legal advice and does not guarantee removal. Nothing was sent to Google.'
  ].join('\n');
}

const SingleReview = { analyzeSingle, ownerReply, removalStatement, singleChecklist, singleSteps, singleReport, textSignals, POLICIES };
const api = { signals, parseReviews, spike, analyze, report, LINKS, ...SingleReview };

// ---------- v1.0: My Businesses helpers ----------
// A business: { id, name, address, url }
function normalizeBusiness(b, id){
  b = b || {};
  const name = clean(b.name).slice(0, 120);
  if (!name) return null;
  let url = clean(b.url).slice(0, 500);
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  if (url && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)) url = '';
  return { id: clean(b.id) || id || ('b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), name, address: clean(b.address).slice(0, 200), url };
}
function upsertBusiness(list, b){
  const n = normalizeBusiness(b);
  list = Array.isArray(list) ? list.slice() : [];
  if (!n) return { list, business: null, error: 'Business name is required.' };
  const k = list.findIndex(x => x.id === n.id);
  const dup = list.findIndex(x => x.id !== n.id && x.name.toLowerCase() === n.name.toLowerCase() && (x.address || '').toLowerCase() === n.address.toLowerCase());
  if (dup >= 0) return { list, business: list[dup], error: 'This business location is already saved.' };
  if (k >= 0) list[k] = n; else list.push(n);
  list.sort((x, y) => x.name.localeCompare(y.name) || x.address.localeCompare(y.address));
  return { list, business: n, error: '' };
}
function removeBusiness(list, id){ return (Array.isArray(list) ? list : []).filter(x => x.id !== id); }
function businessLabel(b){ return b ? b.name + (b.address ? ' - ' + b.address : '') : ''; }
// Fields to copy into a case when a saved business is picked.
function businessToCase(b){ return b ? { business: b.name || '', address: b.address || '', mapsUrl: b.url || '' } : { business: '', address: '', mapsUrl: '' }; }

// ---------- v1.0: 3-day Google status check reminder (.ics) ----------
const pad = n => String(n).padStart(2, '0');
function icsDate(d){ return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'; }
function icsEscape(s){ return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
// Fold lines longer than 75 octets (RFC 5545).
function icsFold(line){
  const enc = new TextEncoder(); const out = []; let cur = '', len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}
function buildIcs(c, now){
  c = c || {}; now = now ? new Date(now) : new Date();
  const days = Number(c.days) > 0 ? Number(c.days) : 3;
  const start = new Date(now.getTime() + days * 864e5);
  const end = new Date(start.getTime() + 15 * 6e4);
  const biz = clean(c.business) || 'your business';
  const who = clean(c.reviewer);
  const summary = 'Check Google review report status - ' + biz + (who ? ' (' + who + ')' : '');
  const desc = [
    'Check the status of your review report in the Google Reviews Management Tool: ' + LINKS.reviewsTool,
    'If the status is "Report reviewed - no policy violation", you can submit a one-time appeal there: choose "Check the status of a review I reported previously and appeal options", then "Appeal eligible reviews".',
    'Business: ' + biz + (clean(c.address) ? ' (' + clean(c.address) + ')' : ''),
    who ? 'Reviewer: ' + who : '',
    clean(c.date) ? 'Review date: ' + clean(c.date) : '',
    'Created by Review Defense Kit. Nothing was sent to Google.'
  ].filter(Boolean).join('\n');
  const uid = (clean(c.id) || ('rdk-' + now.getTime().toString(36))) + '@review-defense-kit';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Review Defense Kit//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTAMP:' + icsDate(now),
    'DTSTART:' + icsDate(start),
    'DTEND:' + icsDate(end),
    'SUMMARY:' + icsEscape(summary),
    'DESCRIPTION:' + icsEscape(desc),
    'URL:' + LINKS.reviewsTool,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(summary), 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

Object.assign(api, { normalizeBusiness, upsertBusiness, removeBusiness, businessLabel, businessToCase, buildIcs, icsEscape });
if (typeof module !== 'undefined') module.exports = api;
if (typeof window !== 'undefined') window.RDK = api;
