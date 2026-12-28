import type { Viewport } from 'next';
import { signFont, wordFont } from '../(journey)/fonts';
import './tools-global.css';
import styles from '@/tools/page.module.css';

export const viewport: Viewport = { themeColor: '#E3E0D6' };

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${styles.root} ${wordFont.variable} ${signFont.variable}`} data-tools>
      <header><a href="/">Aidan Lynde</a><a href="/tools">All tools</a></header>
      <main>{children}</main>
      <footer><a href="/#tools">See the rest of my site, on the Matterhorn</a></footer>
    </div>
  );
}
