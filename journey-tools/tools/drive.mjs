// Uses every tool the way a person would. node drive.mjs FIXTURES OUT  (TOOLS_URL, default http://localhost:3000)
import { createRequire } from 'module'; import { mkdirSync, writeFileSync, readFileSync } from 'fs'; import path from 'path';
const { chromium } = createRequire('/')('playwright');
const [IN, OUT] = process.argv.slice(2), URL_ = process.env.TOOLS_URL ?? 'http://localhost:3000', PHONE = !!process.env.PHONE; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--auto-accept-this-tab-capture', '--auto-select-desktop-capture-source=Entire screen'] });
const say = {}, bad = [], ok = (is, what) => { if (!is) bad.push(what); }, f = (...n) => n.map((x) => path.join(IN, x));
const tests = {
  async 'merge-split-pdf'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('alpha.pdf', 'beta.pdf', 'turned.jpg'));
    await p.getByAltText(/of turned.pdf/).waitFor(); ok(await p.locator('ol li').count() === 6, 'merge: 6 sheets');
    await get('merged.pdf', p.getByText('Save as one PDF'));
    await p.getByLabel('Move page 5 earlier').click(); await p.getByLabel('Turn page 1', { exact: true }).click(); await p.getByLabel('Remove page 2', { exact: true }).click();
    await get('moved.pdf', p.getByText('Save as one PDF'));
    await p.getByText('Undo', { exact: true }).click(); ok(await p.locator('ol li').count() === 6, 'merge: undo');
    await p.getByLabel(/Only some pages/).fill('3-2'); await get('some.pdf', p.getByText('Save as one PDF')); await get('split.zip', p.getByRole('button', { name: 'Save each page on its own' }));
    await p.getByLabel(/Only some pages/).fill('9'); await p.getByText('Save as one PDF').click(); await p.getByText('This file has 6 pages.').waitFor();
  },
  async 'merge-split-pdf#wrong'(p) {
    await p.locator('input[type=file]').setInputFiles(f('locked.pdf', 'broken.pdf')); await p.waitForFunction(() => /broken/.test(document.querySelector('[role=status]').textContent) && !/Reading/.test(document.querySelector('[role=status]').textContent)); say.wrongPdf = await p.locator('[role=status]').innerText(); ok(/locked with a password/.test(say.wrongPdf) && /broken.pdf. It may be damaged/.test(say.wrongPdf), 'wrong files: ' + say.wrongPdf);
  },
  async 'sign-pdf'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('alpha.pdf')); await p.getByAltText('Page 3').waitFor(); await p.getByText('Opening', { exact: false }).waitFor({ state: 'hidden' }).catch(() => {});
    await p.getByRole('button', { name: 'Signature', exact: true }).click(); const c = p.getByLabel('Draw your signature here'), r = await c.boundingBox();
    await p.mouse.move(r.x + 40, r.y + 60); await p.mouse.down(); for (let i = 1; i < 20; i++) await p.mouse.move(r.x + 40 + i * 9, r.y + 60 + Math.sin(i) * 25); await p.mouse.up();
    await p.getByText('Use this signature').click(); const m = p.getByRole('group', { name: /^Signature/ }), page = await p.getByAltText('Page 1').boundingBox(); let q = await m.boundingBox();
    await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await p.mouse.down(); await p.mouse.move(page.x + page.width * .7, page.y + page.height * .3, { steps: 4 }); await p.mouse.up(); q = await m.boundingBox();
    say.sign = [(q.x + q.width / 2 - page.x) / page.width, (q.y + q.height / 2 - page.y) / page.height]; ok(Math.abs(say.sign[0] - .7) < .02 && Math.abs(say.sign[1] - .3) < .02, 'sign: drag ' + say.sign);
    // the second page is turned: a word has to come out upright, where it was put
    await p.getByAltText('Page 2').evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.getByRole('button', { name: 'Text', exact: true }).click(); ok(await p.getByLabel('What should it say?').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }), 'sign: the text box is in view');
    await p.getByLabel('What should it say?').fill('Zürich 東京 HELLO'); await p.getByText('Add it').click();
    const t = await p.getByRole('group', { name: /HELLO/ }).boundingBox(), top = (await p.getByText('Save PDF').boundingBox()).y + 46, g = await p.getByAltText('Page 2').boundingBox(); say.word = [(t.x - g.x) / g.width, (t.y - g.y) / g.height, t.width / g.width, t.height / g.height]; ok(t.y >= top && t.y + t.height <= p.viewportSize().height, 'sign: a new word is out of sight');
    await p.screenshot({ path: path.join(OUT, 'sign.png') }); await get('signed.pdf', p.getByText('Save PDF'));
  },
  async 'compress-pdf'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('heavy.pdf')); await get('small.pdf', p.getByRole('button', { name: 'Save', exact: true }));
    await p.getByText('Turn pages into pictures').click(); await p.getByText('Still too big?').waitFor({ state: 'hidden' }); await get('flat.pdf', p.getByRole('button', { name: 'Save', exact: true }));
  },
  async 'pdf-to-images'(p, get) { await p.locator('input[type=file]').setInputFiles(f('alpha.pdf')); await get('pages.zip', p.getByText('Save all 3 as a zip')); await p.getByLabel('PNG', { exact: true }).check(); await p.getByText('alpha-3.png').waitFor(); },
  async 'images-to-pdf'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('turned.jpg', 'iphone.heic', 'clear.png')); await p.getByLabel('Move iphone.heic up').click(); await p.getByText('Make the PDF').click(); await get('photos.pdf', p.getByRole('button', { name: 'Save', exact: true }));
    await p.getByLabel('Same shape as each picture').check(); await p.getByText('Make the PDF').click(); await get('photos-shape.pdf', p.getByRole('button', { name: 'Save', exact: true }));
  },
  async 'convert-images'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('iphone.heic', 'turned.jpg', 'clear.png', 'broken.jpg')); await get('jpgs.zip', p.getByText('Save all 3 as a zip')); say.wrongPicture = await p.locator('[role=status]').innerText();
    await p.getByLabel('PNG', { exact: true }).check(); await p.getByText('iphone.png').waitFor(); await get('pngs.zip', p.getByText('Save all 3 as a zip'));
  },
  async 'compress-images'(p, get) {
    await p.getByLabel('100 KB').check(); await p.locator('input[type=file]').setInputFiles(f('big.jpg', 'turned.jpg')); await get('under100.zip', p.getByText('Save all 2 as a zip'));
    await p.getByLabel('600 px').check(); await p.waitForTimeout(300); await get('under600.zip', p.getByText('Save all 2 as a zip'));
  },
  async 'passport-photo'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('turned.jpg')); await get('passport.jpg', p.getByText('Save the photo')); await get('print.jpg', p.getByRole('button', { name: /sheet to print/ }));
    await p.getByLabel('Zoom').fill('3'); const r = await p.locator('canvas').boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width * 4, r.y + r.height * 4, { steps: 5 }); await p.mouse.up();
    await p.screenshot({ path: path.join(OUT, 'passport.png') }); await get('corner.jpg', p.getByText('Save the photo')); await p.getByLabel('Size').selectOption('eu'); await get('eu.jpg', p.getByText('Save the photo'));
  },
  async 'hide-private-info'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('turned.jpg')); const c = p.locator('canvas'); await c.waitFor(); await c.scrollIntoViewIfNeeded(); const r = await c.boundingBox();
    await p.mouse.move(r.x + r.width * .1, r.y + r.height * .1); await p.mouse.down(); await p.mouse.move(r.x + r.width * .4, r.y + r.height * .3, { steps: 4 }); await p.mouse.up(); await get('hidden.png', p.getByText('Save picture'));
  },
  async 'qr-code'(p, get) {
    const svg = p.getByRole('img', { name: 'Your QR code' }); await p.getByLabel('Web address').fill('example.com/menu?a=1&b=2'); await svg.waitFor(); await get('qr-link.png', p.getByText('Save PNG')); await get('qr-link.svg', p.getByText('Save SVG for print'));
    await p.getByLabel('Wi-Fi', { exact: true }).check(); await p.getByLabel('Network name').fill('Café; "home"'); await p.getByLabel('Password', { exact: true }).last().fill('a:b\\c,d'); await p.waitForTimeout(300); await get('qr-wifi.png', p.getByText('Save PNG'));
    await p.getByLabel('Contact', { exact: true }).check(); await p.getByLabel('Name').fill('Ada King Lovelace'); await p.getByLabel('Phone').fill('+1 555 0100'); await p.waitForTimeout(300); await get('qr-contact.png', p.getByText('Save PNG'));
    await p.getByRole('radio', { name: 'Text' }).check(); await p.getByRole('textbox', { name: 'Text' }).fill('x'.repeat(3000)); await p.getByText(/too much for one code/).waitFor();
  },
  async invoice(p, get) {
    await p.getByLabel('From').fill('Zoë’s Studio\n1 Main St'); await p.getByLabel('Bill to').fill('Client & Co'); await p.getByLabel('Invoice number').fill('INV-0099'); await p.getByLabel('Item 1', { exact: true }).fill('Design work'); await p.getByLabel('Quantity of item 1').fill('3'); await p.getByLabel('Price of item 1').fill('1,150.35');
    for (let i = 2; i <= 40; i++) { await p.getByText('Add a line').click(); await p.getByLabel(`Item ${i}`, { exact: true }).fill(`Line ${i}`); await p.getByLabel(`Price of item ${i}`).fill('10'); }
    await p.getByLabel('Discount').fill('100'); await p.getByLabel('Tax %').fill('8.25'); await p.getByLabel('Notes').fill('Pay within 30 days.\nThank you!'); await p.locator('input[type=file]').setInputFiles(f('clear.png')); await p.getByText('Remove logo').waitFor();
    await get('invoice.pdf', p.getByText('Save PDF')); await p.waitForTimeout(200); await p.reload(); await p.getByLabel('Invoice number').waitFor(); await p.waitForTimeout(300); ok(await p.getByLabel('Invoice number').inputValue() === 'INV-0099', 'invoice: remembered');
    await p.getByText('Start the next one').click(); ok(await p.getByLabel('Invoice number').inputValue() === 'INV-0100', 'invoice: next number'); await p.getByLabel('Item 1', { exact: true }).fill('東京'); await p.getByText('Save PDF').click(); await p.getByText(/font doesn’t have/).waitFor();
    await p.getByLabel('Item 1', { exact: true }).fill('Work'); await p.getByLabel('Price of item 1').fill('5000'); await p.getByLabel('Currency').selectOption('JPY'); await get('invoice-yen.pdf', p.getByText('Save PDF')); await p.getByLabel('Currency').selectOption('PLN'); await get('invoice-zloty.pdf', p.getByText('Save PDF'));
  },
  async 'word-counter'(p) {
    const t = p.getByLabel('Your text'), n = () => p.locator('dd').allInnerTexts(), press = async (from, name, to) => { await t.fill(from); await p.getByRole('button', { name, exact: true }).click(); const v = await t.inputValue(); ok(v === to, `words: ${name} gave ${JSON.stringify(v)}`); };
    await t.fill('Hello there, world. It’s 3.5 miles!\n\nSecond paragraph?'); const c = await n(); ok(c[0] === '8' && c[4] === '2' && c[1] === '54', 'words: counts ' + c);
    await press('  a   b \n\n\n\nc ', 'Tidy spaces', 'a b\n\nc'); await press('one bro-\nken line\nhere\n\nnext', 'Join broken lines', 'one broken line here\n\nnext'); await press('b\na\nb\na', 'Remove repeated lines', 'b\na'); await press('item 10\nitem 9', 'Sort lines', 'item 9\nitem 10');
    await press('the lord OF the rings', 'Title Case', 'The Lord of the Rings'); await press('HELLO. i am HERE! ok', 'Sentence case', 'Hello. I am here! Ok'); await press('“Hi” – it’s…', 'Plain quotes', '"Hi" - it\'s...'); await press('ok 👍🏽 yes 5', 'Remove emoji', 'ok yes 5');
    await p.getByText('Undo', { exact: true }).click(); ok(await t.inputValue() === 'ok 👍🏽 yes 5', 'words: undo'); await p.getByText('Copy text').click(); ok(await p.evaluate(() => navigator.clipboard.readText()) === 'ok 👍🏽 yes 5', 'words: copy');
  },
  async 'password-generator'(p) {
    const o = p.locator('output'), seen = new Set(); for (let i = 0; i < 60; i++) { const v = await o.innerText(); seen.add(v); ok(v.length === 20 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && /[^\w]|_/.test(v) && !/[Il1O0o]/.test(v), 'password: ' + v); await p.getByText('Make another').click(); } ok(seen.size > 58, 'password: repeats');
    await p.getByLabel(/^Length/).fill('8'); await p.getByText('Symbols').click(); await p.getByText('Numbers').click(); await p.getByText('Weak. Make it longer.').waitFor(); await p.waitForTimeout(100); ok(/^[a-zA-Z]{8}$/.test(await o.innerText()), 'password: letters only ' + await o.innerText());
  },
  async 'split-the-bill'(p) {
    await p.getByText('Add a person').click(); await p.getByLabel('Name of person 1').fill('Ana'); await p.getByLabel('Cost of dish 1').fill('10'); let d = await p.locator('dd').allInnerTexts(); ok(d.join() === '4.00,4.00,4.00,12.00', 'bill: even ' + d);
    await p.getByText('Add a dish').click(); await p.getByLabel('Cost of dish 2').fill('$33.33'); await p.locator('li:has(input)').nth(1).getByRole('button', { name: 'Ana' }).click(); await p.getByLabel('Tax on the bill').fill('3.47'); await p.getByLabel('18%').check();
    d = (await p.locator('dd').allInnerTexts()).map((x) => Math.round(+x * 100)); ok(d[0] + d[1] + d[2] === d[3] && d[3] === 4333 + 347 + 780 && d[0] === 4620, 'bill: split ' + d);
    await p.getByText('Copy for the group chat').click(); say.bill = await p.evaluate(() => navigator.clipboard.readText());
  },
  async 'meeting-times'(p) {
    await p.getByLabel('Date').fill('2027-01-15'); await p.getByLabel('Add a city').selectOption('Asia/Kolkata'); await p.getByLabel(/Slide to a time/).fill('30'); const t = async () => Object.fromEntries((await p.locator('li:has(time)').evaluateAll((l) => l.map((e) => [e.querySelector('strong').textContent, e.querySelector('time').textContent.replace(/\s/g, ' ')]))));
    let v = await t(); ok(v['Los Angeles'] === 'Fri 3:00 PM' && v['New York'] === 'Fri 6:00 PM' && v.London === 'Fri 11:00 PM' && v.Tokyo === 'Sat 8:00 AM' && v.Kolkata === 'Sat 4:30 AM', 'times: winter ' + JSON.stringify(v));
    await p.getByLabel('Date').fill('2027-03-20'); v = await t(); ok(v.London === 'Sat 10:00 PM', 'times: the weeks when the clocks disagree ' + JSON.stringify(v)); await p.reload(); await p.getByText('Kolkata').first().waitFor();
  },
  async 'screen-recorder'(p, get) { if (PHONE) return; await p.getByText('Start recording').click(); await p.getByRole('timer').waitFor({ timeout: 8000 }); await p.waitForTimeout(3300); await p.getByText('Pause').click(); await p.waitForTimeout(500); await p.getByText('Carry on').click(); await p.waitForTimeout(1000); await p.getByText('Stop', { exact: true }).click(); await get('recording.webm', p.getByText(/^Save video/)); },
};
Object.assign(tests, {
  async 'lock-file'(p, get) {
    const pick = p.locator('input[type=file]'), pass = p.getByLabel(/password/i).first(); await pick.setInputFiles(f('told.png')); await pass.fill('correct horse é'); await get('private.locked', p.getByRole('button', { name: 'Lock it' })); await p.getByText('Locked and saved.', { exact: false }).waitFor();
    await pick.setInputFiles(path.join(OUT, 'private.locked')); await p.getByLabel('Its password').fill('wrong'); await p.getByRole('button', { name: 'Unlock it' }).click(); await p.getByText('That password doesn’t open it.').waitFor();
    await p.getByLabel('Its password').fill('correct horse é'); await get('opened.png', p.getByRole('button', { name: 'Unlock it' })); ok(say['opened.png'] === 'told.png', 'lock: name ' + say['opened.png']); ok(readFileSync(path.join(OUT, 'opened.png')).equals(readFileSync(f('told.png')[0])), 'lock: the same file comes back');
    const bent = readFileSync(path.join(OUT, 'private.locked')); bent[bent.length - 40] ^= 1; await pick.setInputFiles({ name: 'bent.locked', mimeType: '', buffer: bent }); await p.getByLabel('Its password').fill('correct horse é'); await p.getByRole('button', { name: 'Unlock it' }).click(); await p.getByText('That password doesn’t open it.').waitFor();
  },
  async 'lock-pdf'(p, get) {
    const pick = p.locator('input[type=file]'); await pick.setInputFiles(f('heavy.pdf')); await p.getByLabel('Choose a password').fill('Pa55 wörd'); await get('locked-new.pdf', p.getByRole('button', { name: 'Lock it' }));
    await pick.setInputFiles(path.join(OUT, 'locked-new.pdf')); await p.getByText('is locked.', { exact: false }).waitFor(); await p.getByLabel('Its password').fill('nope'); await p.getByRole('button', { name: 'Unlock it' }).click(); await p.getByText('That password doesn’t open it.').waitFor();
    await p.getByLabel('Its password').fill('Pa55 wörd'); await get('unlocked-new.pdf', p.getByRole('button', { name: 'Unlock it' })); await pick.setInputFiles(f('locked.pdf')); await p.getByText('locked.pdf', { exact: true }).waitFor(); await p.getByLabel('Its password').fill('secret'); await get('unlocked-other.pdf', p.getByRole('button', { name: 'Unlock it' }));
    await pick.setInputFiles(f('broken.pdf')); await p.getByText(/couldn’t open broken.pdf/).waitFor();
  },
  async 'secret-message'(p) {
    const words = 'The spare key is under the 3rd pot 🌵\nDon’t tell Bob.'; await p.getByLabel('Your message').fill(words); await p.getByLabel('Choose a password').fill('blue-door-42'); await p.getByRole('button', { name: 'Make the link' }).click(); const link = await p.getByLabel('Your link').innerText({ timeout: 10000 }); ok(!link.includes('spare') && link.includes('/tools/secret-message#m='), 'message: link ' + link.slice(0, 80));
    await p.goto('about:blank'); await p.goto(link); await p.getByLabel('Password', { exact: true }).fill('red'); await p.getByRole('button', { name: 'Read it' }).click(); await p.getByText('That password doesn’t open it.').waitFor(); await p.getByLabel('Password', { exact: true }).fill('blue-door-42'); await p.getByRole('button', { name: 'Read it' }).click(); const got = await p.getByLabel('The message').innerText(); ok(got === words, 'message: read ' + got);
    await p.goto('about:blank'); await p.goto(link.slice(0, -9)); await p.getByLabel('Password', { exact: true }).fill('blue-door-42'); await p.getByRole('button', { name: 'Read it' }).click(); await p.locator('[role=status]').filter({ hasText: /doesn’t open|missing/ }).waitFor();
  },
  async 'photo-info'(p, get) {
    await p.locator('input[type=file]').setInputFiles(f('live.jpg', 'told.png', 'told.webp', 'told.heic', 'clear.png')); await p.getByText('Save all 5 as a zip').waitFor(); const all = await p.locator('main').innerText(); say.info = all.slice(all.indexOf('live.jpg'), all.indexOf('told.png'));
    ok((all.match(/46\.01917, 7\.73583/g) ?? []).length === 3 && all.includes('SecretCamera was here'), 'info: places ' + all.slice(200)); ok((all.match(/SecretCamera/g) ?? []).length >= 3, 'info: camera'); ok((all.match(/nothing hidden/g) ?? []).length === 1, 'info: a clean one'); await get('clean.zip', p.getByText('Save all 5 as a zip'));
  },
  async 'leaked-password'(p) {
    let asked = ''; await p.route('https://api.pwnedpasswords.com/**', (r) => { asked = r.request().url(); return r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '1D2DA4053E34E76F6576ED1DA63134B5E2A:2\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:1234567\r\n011053FD0102E94D6AE2F8B83D76FAF94F6:0' }); });
    const box = p.getByLabel('Password to check'), go = p.getByRole('button', { name: 'Check it' }); await box.fill('password'); await go.click(); await p.getByText('Leaked 1,234,567 times').waitFor(); ok(asked === 'https://api.pwnedpasswords.com/range/5BAA6', 'leak: sent ' + asked); await box.fill('a much better one'); await go.click(); await p.getByText('Not in any known leak').waitFor(); await p.unroute('https://api.pwnedpasswords.com/**'); await p.route('https://api.pwnedpasswords.com/**', (r) => r.abort()); await go.click(); await p.getByText(/couldn’t reach the list/).waitFor();
  },
  async 'check-link'(p) {
    const see = async (url, site, ...said) => { await p.getByLabel('Paste the link').fill(url); const t = await p.locator('main').innerText(); ok(t.includes(`It goes to\n\n${site}\n`) || t.includes(`It goes to\n${site}\n`), `link: ${url} should go to ${site}: ${t.slice(-300)}`); for (const w of said) ok(w[0] === '!' ? !t.includes(w.slice(1)) : t.includes(w), `link: ${url} should ${w}: ${t.slice(-400)}`); };
    await see('https://www.paypal.com/signin?utm_source=x&id=5', 'paypal.com', '!wouldn’t', 'Nothing looks odd', 'https://www.paypal.com/signin?id=5'); await see('http://paypal.com.secure-login.ru/a', 'secure-login.ru', 'mentions paypal', 'isn’t encrypted', 'wouldn’t open'); await see('https://paypa1.com', 'paypa1.com', 'spelled to look like paypal'); await see('https://rnicrosoft.com/x', 'rnicrosoft.com', 'spelled to look like microsoft');
    await see('https://google.com@evil.example.com/', 'example.com', 'decoy'); await see('https://аpple.com', 'xn--pple-43d.com', 'another alphabet'); await see('bit.ly/3abc', 'bit.ly', 'short link'); await see('http://192.168.4.9/login', '192.168.4.9', 'bare number'); await see('https://www.amazon.co.uk/dp/1', 'amazon.co.uk', '!mentions'); await see('https://pineapple.com/purchase', 'pineapple.com', 'Nothing looks odd'); await see('https://mail.google.com/x?continue=https://evil.net/a', 'google.com', 'pass you on to evil.net');
    await p.getByLabel('Paste the link').fill('hello there'); await p.getByText('That doesn’t look like a link.').waitFor(); await p.getByLabel('Paste the link').fill('javascript:alert(1)'); await p.getByText(/don’t open it/).waitFor();
  },
});
const jobs = Object.entries(tests).filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY)), outside = new Set();
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let j; (j = jobs.shift());) {
    const [name, test] = j, t0 = Date.now(), ctx = await b.newContext({ viewport: PHONE ? { width: 390, height: 780 } : { width: 1280, height: 800 }, isMobile: PHONE, hasTouch: PHONE, permissions: ['clipboard-read', 'clipboard-write'], timezoneId: 'America/Los_Angeles', locale: 'en-US' }), p = await ctx.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`)); p.on('request', (r) => { const u = r.url(); if ((!u.startsWith(URL_) && !/^(blob|data|about):/.test(u) && !u.startsWith('https://api.pwnedpasswords.com/range/')) || r.method() !== 'GET') outside.add(`${name}: ${r.method()} ${u.slice(0, 90)}`); });
    await p.addInitScript(() => { if (!navigator.clipboard) return; let kept = ''; navigator.clipboard.writeText = async (t) => { kept = t; }; navigator.clipboard.readText = async () => kept; }); // the real one is shared by every page
    if (PHONE) await p.addInitScript(() => { navigator.canShare = () => false; });
    const get = async (as, button) => { const [d] = await Promise.all([p.waitForEvent('download'), button.click()]); await d.saveAs(path.join(OUT, as)); say[as] = d.suggestedFilename(); };
    try { await p.goto(`${URL_}/tools/${name.split('#')[0]}`, { waitUntil: 'networkidle' }); const slug = name.split('#')[0]; await p.waitForFunction((s) => document.documentElement.dataset.ready === s, slug);
      if (process.env.OFFLINE && !['leaked-password', 'secret-message', 'invoice', 'meeting-times'].includes(slug)) await ctx.setOffline(true); // (those reload the page, or need the list)
      await test(p, get); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: wider than the screen`); console.log('done', name, Date.now() - t0); }
    catch (e) { bad.push(`${name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`); await p.screenshot({ path: path.join(OUT, `FAILED-${name.replace('#', '-')}.png`) }).catch(() => {}); }
    await p.screenshot({ path: path.join(OUT, `end-${name.replace('#', '-')}.png`), fullPage: true }).catch(() => {}); await ctx.close();
  }
}));
await b.close();
if (!process.env.OFFLINE && !process.env.ONLY) { const c = await chromium.launch(), p = await c.newPage(); for (const [at, pwned] of [['/', true], ['/tools/sign-pdf', false], ['/tools/leaked-password', true]]) { await p.goto(URL_ + at); const to = (u) => p.evaluate((u) => new Promise((r) => { document.addEventListener('securitypolicyviolation', () => r('blocked'), { once: true }); fetch(u, { mode: 'no-cors' }).catch(() => {}); setTimeout(() => r('let through'), 1500); }), u); ok(await to('https://example.com/') === 'blocked', `${at} can send to another site`); ok(await to('https://api.pwnedpasswords.com/range/00000') === (pwned ? 'let through' : 'blocked'), `${at} and the leak list`); } await c.close(); }
ok(!outside.size, 'something left the device: ' + [...outside].join(', ')); writeFileSync(path.join(OUT, 'say.json'), JSON.stringify(say, null, 1));
console.log(JSON.stringify(say)); console.log(bad.length ? 'WRONG\n' + bad.join('\n') : 'every tool did its job'); process.exit(bad.length ? 1 : 0);
