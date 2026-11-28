/*
  Static 16×16 pixel-art icons for the "Where to next" cards, drawn as SVG squares.
  "#" = main pixel, "o" = accent pixel, "." = empty.
  Each square carries a scatter offset and delay (as CSS variables) so a hover can
  "rebuild" the icon, echoing the animated icon in the hero.
*/

export const CARD_ICONS = {
  consulting: [
    "................",
    "................",
    ".....######.....",
    ".....#....#.....",
    "..############..",
    ".##############.",
    ".##############.",
    ".##############.",
    ".######oo######.",
    "......#oo#......",
    ".##############.",
    ".##############.",
    ".##############.",
    "..############..",
    "................",
    "................",
  ],
  tools: [
    "................",
    ".......##.......",
    "...##.####.##...",
    "...##########...",
    "....########....",
    "..####....####..",
    ".####......####.",
    ".###...oo...###.",
    ".###...oo...###.",
    ".####......####.",
    "..####....####..",
    "....########....",
    "...##########...",
    "...##.####.##...",
    ".......##.......",
    "................",
  ],
  products: [
    "................",
    ".....######.....",
    "....##....##....",
    "....#......#....",
    "..############..",
    "..############..",
    "..###o####o###..",
    "..############..",
    "..############..",
    "..############..",
    "..#####oo#####..",
    "..####oooo####..",
    "..############..",
    "..############..",
    "................",
    "................",
  ],
  travel: [
    "................",
    ".....######.....",
    "....########....",
    "...###....###...",
    "...##..oo..##...",
    "...##..oo..##...",
    "...###....###...",
    "....########....",
    ".....######.....",
    "......####......",
    ".......##.......",
    ".......##.......",
    "................",
    "..oooooooooooo..",
    "................",
    "................",
  ],
  videos: [
    "................",
    "................",
    ".##############.",
    ".#............#.",
    ".#....o.......#.",
    ".#....oo......#.",
    ".#....ooo.....#.",
    ".#....oooo....#.",
    ".#....ooo.....#.",
    ".#....oo......#.",
    ".#....o.......#.",
    ".#............#.",
    ".##############.",
    "......####......",
    "....########....",
    "................",
  ],
} as const;

export type CardIconName = keyof typeof CARD_ICONS;

// Small deterministic pseudo-random so server and client render identical markup.
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export default function PixelIcon({ name, className }: { name: CardIconName; className?: string }) {
  const rows = CARD_ICONS[name];
  const px: { x: number; y: number; accent: boolean }[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "#" || row[x] === "o") px.push({ x, y, accent: row[x] === "o" });
    }
  });

  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      {px.map((p, i) => {
        const seed = p.x * 31 + p.y * 17 + name.length;
        const style = {
          "--dx": `${((rand(seed) - 0.5) * 12).toFixed(2)}px`,
          "--dy": `${((rand(seed + 7) - 0.5) * 12).toFixed(2)}px`,
          "--d": `${Math.round(rand(seed + 13) * 260)}ms`,
        } as React.CSSProperties;
        return (
          <rect
            key={i}
            x={p.x + 0.05}
            y={p.y + 0.05}
            width={0.9}
            height={0.9}
            rx={0.12}
            className={p.accent ? "px px-accent" : "px"}
            style={style}
          />
        );
      })}
    </svg>
  );
}
