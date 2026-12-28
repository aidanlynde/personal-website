// Every tool, in the order they're shown. The Privacy ones are the ones the Tools stop puts forward.
export type Tool = { slug: string; name: string; line: string; title: string; about: string; words: string; /** in place of the usual promise that nothing leaves the device */ keeps?: string; group: 'Privacy' | 'PDFs' | 'Pictures' | 'Work' | 'Everyday'; art: string };

/* Icons are 12 by 12: # is ink, o is slate. */
export const TOOLS: Tool[] = [
  {
    slug: 'password-generator', name: 'Strong passwords', group: 'Privacy', line: 'Long, random and made on your device.', title: 'Free strong password generator',
    about: 'Make a strong random password as long as you like. It’s made on your device and never sent or saved.', words: 'password generator random secure strong passphrase',
    art: '....####.......##..##......#....#......#....#....##########..#........#..#...oo...#..#...oo...#..#...oo...#..#........#..##########.............',
  },
  {
    slug: 'hide-private-info', name: 'Hide private info', group: 'Privacy', line: 'Black out part of a screenshot.', title: 'Black out part of a picture for free',
    about: 'Cover names, numbers or faces in a screenshot before you share it. What’s underneath is really gone from the saved picture.', words: 'redact censor blur black out screenshot cover anonymize',
    art: '#############..........##.ooooo....##..........##.########.##.########.##..........##.ooo......##..........##.#####.oo.##..........#############',
  },
  {
    slug: 'photo-info', name: 'Hidden photo info', group: 'Privacy', line: 'See what a photo gives away.', title: 'See and remove hidden photo location data for free',
    about: 'Photos can carry the place, date and camera they came from. See what yours give away, and save a copy without it.', words: 'exif metadata gps location remove strip privacy camera geotag',
    art: '#############..........##.##....oo.##.##...o..o##......o..o##...#...oo.##..###..oo.##.#####....##.######...##..........#############............',
  },
  {
    slug: 'lock-pdf', name: 'Lock a PDF', group: 'Privacy', line: 'Add a password, or take one off.', title: 'Password protect or unlock a PDF for free',
    about: 'Put a password on a PDF so that only the right people can open it. If you know the password, you can take it off too.', words: 'password protect encrypt decrypt unlock remove secure pdf',
    art: '########....#......#....#.####.#....#......#....#.####.#....#....ooo....#...o...o...#...o...o...#..#######..#..###.###..####.#.###.....#######..',
  },
  {
    slug: 'leaked-password', name: 'Leaked passwords', group: 'Privacy', line: 'Find out if yours is already out there.', title: 'Check if your password has been leaked',
    about: 'See if a password has turned up in a known data leak, without giving it away.', words: 'breach pwned hacked compromised check password security',
    keeps: 'It’s free, and your password never leaves your device.',
    art: '.....oo.........o..o.......o....o......o....o.....########....########....###..###....###..###....####.###....########.......o..........o..o.o..',
  },
  {
    slug: 'lock-file', name: 'Lock a file', group: 'Privacy', line: 'Any file, behind a password.', title: 'Encrypt any file with a password for free',
    about: 'Lock any file with a password before you email it or put it in the cloud. Open it again on this page.', words: 'encrypt decrypt aes secure password file vault private',
    art: '...oooooo.....oo....oo....o......o....o......o..#############..........##....##....##....##....##.....#....##....##....##..........#############',
  },
  {
    slug: 'secret-message', name: 'Secret message', group: 'Privacy', line: 'A link only the right person can read.', title: 'Send a secret message with a password for free',
    about: 'Lock a message inside a link. Only someone with the password can read it, and it’s never stored anywhere.', words: 'encrypted note private password share link privnote one time secret',
    art: '##############........###.#......#.##..#....#..##...#..#...##....##....##...oooo...##...o..o...##..oooooo..##..oooooo..##..........#############',
  },
  {
    slug: 'check-link', name: 'Check a link', group: 'Privacy', line: 'See where it really goes before you tap.', title: 'Check if a link is suspicious for free',
    about: 'Paste a link from a text or email to see which site it really belongs to, and any tricks it’s using.', words: 'phishing scam suspicious url safe fake website tracking utm clean link',
    art: '.....####.......#....#...oo.#.##.#..o..o#....#..o...##..#...o.....##.....o..oo..##....oo..o..##.......o...##...o..o...##....oo..................',
  },
  {
    slug: 'sign-pdf', name: 'Sign a PDF', group: 'PDFs', line: 'Add your signature, text, dates and ticks.', title: 'Sign a PDF for free',
    about: 'Draw or type your signature, drag it into place and save. You can fill in forms with text, dates and ticks too.', words: 'fill form signature esign docusign write on contract initials',
    art: '########....#......#....#.####.#....#......#..oo#.####.#.ooo#......#ooo.#......ooo..#.....ooo...#.....oo....#...........#.##.###....########....',
  },
  {
    slug: 'merge-split-pdf', name: 'Merge or split PDFs', group: 'PDFs', line: 'Reorder, turn, remove or pull out pages.', title: 'Merge, split and reorder PDFs for free',
    about: 'Put several PDFs and photos into one file. Move, turn or remove pages, or save each page on its own.', words: 'combine join organize rearrange rotate delete extract pages separate',
    art: '#######.....#.....#.....#.....#.....#..#######..#..#..o..#..#..#..o..#..####ooooo#.....#..o..#.....#..o..#.....#.....#.....#.....#.....#######..',
  },
  {
    slug: 'convert-images', name: 'HEIC to JPG or PNG', group: 'Pictures', line: 'Convert iPhone photos and other pictures.', title: 'Convert HEIC to JPG or PNG for free',
    about: 'Turn iPhone HEIC photos into JPG, PNG or WebP, as many as you like at once. It reads most other picture formats too.', words: 'heic heif iphone photo converter jpeg webp avif svg format',
    art: '########....#......#....#.##...#....#.##...#....#....#.#....#...####....#..#...#.o..########.oo.......ooooooo.........oo..........o.............',
  },
  {
    slug: 'compress-pdf', name: 'Shrink a PDF', group: 'PDFs', line: 'Small enough to email.', title: 'Compress a PDF for free',
    about: 'Make a PDF small enough to email. The pictures inside get lighter and the text stays sharp and selectable.', words: 'compress reduce file size smaller email limit',
    art: '.....oo..........oo........oooooo.......oooo.........oo.....########################.....oo.........oooo.......oooooo........oo..........oo.....',
  },
  {
    slug: 'qr-code', name: 'QR code', group: 'Work', line: 'For links, Wi-Fi and contacts. Never expires.', title: 'Free QR code maker with no expiry',
    about: 'Make a code for a link, your Wi-Fi, your contact details or any text. It never expires, and you can print it at any size.', words: 'qr generator barcode wifi vcard link menu',
    art: '#####..######...#.o#...##.#.#..#.#.##...#o.#...######..#####..o..o..o.o..o.oo.o..o..#####..o.o.o#...#.o.oo..#.#.#..o..oo#...#.oo.o..#####..o..oo',
  },
  {
    slug: 'passport-photo', name: 'Passport photo', group: 'Pictures', line: 'Crop to size, with a sheet to print.', title: 'Make a passport photo for free',
    about: 'Crop a photo to passport size with a guide for your head, then save it or a 4 × 6 inch sheet to print. It also has the sizes for profiles, posts and thumbnails.', words: 'crop resize visa id 2x2 35x45 instagram linkedin youtube thumbnail banner profile',
    art: '#############..........##...oooo...##..oooooo..##..oooooo..##..oooooo..##...oooo...##..........##..######..##.########.##.########.#############',
  },
  {
    slug: 'invoice', name: 'Invoice', group: 'Work', line: 'A clean PDF. It remembers your details.', title: 'Free invoice maker',
    about: 'Fill in the blanks and save a clean PDF invoice, with your logo, tax and discount. Your details are remembered on your device for next time.', words: 'bill freelance contractor receipt template pdf billing',
    art: '.#########...#.......#...#.ooo.#.#...#.......#...#.###.#.#...#.......#...#.###.#.#...#.......#...#...ooo.#...#.......#...#.#.#.#.#...#.#.#.#.#..',
  },
  {
    slug: 'compress-images', name: 'Shrink pictures', group: 'Pictures', line: 'Under a size limit, with the location removed.', title: 'Compress and resize pictures for free',
    about: 'Make pictures fit under a size limit such as 2 MB, or a set width. The location and camera details stored inside them are removed too.', words: 'compress resize reduce kb mb photo exif metadata location smaller upload limit',
    art: 'oo........oooo........oo..o......o.....########....#......#....#.##...#....#.##.#.#....#...####....########...o......o..oo........oooo........oo',
  },
  {
    slug: 'images-to-pdf', name: 'Pictures to PDF', group: 'PDFs', line: 'Photos of paperwork as one file.', title: 'Turn pictures into a PDF for free',
    about: 'Put photos, scans or screenshots into one PDF, in the order you want. HEIC photos work too.', words: 'jpg png heic photo scan to pdf receipts',
    art: '######......#....#......#.#..#......#..#.#......#.####.o....######..oo.......oooooo......oo..oo......oo...o......oo...........oo..........oo....',
  },
  {
    slug: 'pdf-to-images', name: 'PDF to pictures', group: 'PDFs', line: 'Each page as a JPG or PNG.', title: 'Turn a PDF into JPG or PNG for free',
    about: 'Save every page of a PDF as a JPG or PNG, up to print quality.', words: 'pdf to jpg png export pages image convert',
    art: '######......#....#......#.oo.#......#....#......#.oo.#......#....#.o....######.oo.........oooo......########....#.#....#....#..#.#.#....########',
  },
  {
    slug: 'screen-recorder', name: 'Screen recorder', group: 'Work', line: 'With your voice. No time limit.', title: 'Free screen recorder with no watermark',
    about: 'Record your screen, a window or a tab with your voice over it, then save the video. There’s no time limit and no watermark. It needs a computer.', words: 'loom record screen video capture microphone demo tutorial',
    art: '#############..........##...oooo...##..oooooo..##..oooooo..##..oooooo..##..oooooo..##...oooo...#############.....##.........##.......######.....',
  },
  {
    slug: 'split-the-bill', name: 'Split the bill', group: 'Everyday', line: 'By what each person had, tax and tip included.', title: 'Split a restaurant bill fairly for free',
    about: 'Say who had what. Tax and tip are shared in proportion, and it adds up to the cent.', words: 'restaurant tip calculator divide share dinner friends slush',
    art: '.####..####..#..####..#..#...##...#..#.o.##.o.#..#.o.##.o.#..#...##...#..#.o.##.o.#..#.o.##.o.#..#...##...#..#..####..#..#.##..##.#..##......##.',
  },
  {
    slug: 'meeting-times', name: 'Meeting times', group: 'Work', line: 'Find an hour that works across time zones.', title: 'Compare time zones for a meeting for free',
    about: 'Line up cities and slide to an hour when everyone’s awake. Then copy the times for the invite.', words: 'time zone converter world clock meeting planner schedule',
    art: '...######.....#......#...#...oo...#.#....oo....##....oo....##....oo....##....ooooo.##....ooooo.##..........#.#........#...#......#.....######...',
  },
  {
    slug: 'word-counter', name: 'Word counter', group: 'Everyday', line: 'Count text, change its case, tidy a messy paste.', title: 'Free word counter and text cleaner',
    about: 'Count words, characters and reading time. Change the case, tidy spaces, join broken lines from a PDF, or remove duplicates.', words: 'character count text case converter uppercase lowercase title remove line breaks duplicates sort essay',
    art: '..............##.........#..#........#..#...ooo..####......o.#..#...oooo.#..#..o...o.#..#...oooo............############............########....',
  },
];
export const GROUPS = ['Privacy', 'PDFs', 'Pictures', 'Work', 'Everyday'] as const;
export const FIRST = TOOLS.filter((t) => t.group === 'Privacy');
export const promise = (t: Tool) => t.keeps ?? 'It’s free, and nothing you put in leaves your device.';
export const find = (slug: string) => TOOLS.find((t) => t.slug === slug);

export function match(query: string) {
  const parts = query.toLowerCase().split(/\s+/).filter(Boolean);
  return TOOLS.filter((t) => { const all = `${t.name} ${t.line} ${t.words} ${t.group}`.toLowerCase(); return parts.every((p) => all.includes(p)); });
}
