'use client';
// The tools as a list of links. In the journey a click opens the tool in the sheet; anywhere else it's a page.
import { useState } from 'react';
import { FIRST, GROUPS, match, type Tool } from './list';
import styles from './tools.module.css';

const path = (art: string, ink: string) => Array.from(art).map((c, i) => (c === ink ? `M${i % 12} ${Math.floor(i / 12)}h1v1h-1z` : '')).join('');
export const ToolIcon = ({ art }: { art: string }) => <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true"><path d={path(art, '#')} fill="currentColor" /><path d={path(art, 'o')} fill="#4f7089" /></svg>;

type Choose = (slug: string) => void;
function Item({ tool, choose, line }: { tool: Tool; choose?: Choose; line?: boolean }) {
  return (
    <li><a href={`/tools/${tool.slug}`} onClick={(e) => { if (!choose || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); choose(tool.slug); }}>
      <ToolIcon art={tool.art} /><span><strong>{tool.name}</strong>{line && <span>{tool.line}</span>}</span>
    </a></li>
  );
}
export const Names = ({ choose }: { choose: Choose }) => <ul className={styles.names}>{FIRST.map((t) => <Item key={t.slug} tool={t} choose={choose} />)}</ul>;

/** `more`: they've just seen the first ones, so those go last */
export default function Shelf({ choose, more, why }: { choose?: Choose; more?: boolean; why?: () => void }) {
  const [query, setQuery] = useState(''), found = match(query), groups = more ? [...GROUPS.slice(1), GROUPS[0]] : GROUPS;
  return (
    <div className={styles.shelf}>
      <p className={styles.vow}>I don’t collect anything you put in. <a href="/tools/private" onClick={(e) => { if (!why || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); why(); }}>How you can check</a></p>
      <input type="search" aria-label="Find a tool" placeholder="Find a tool" value={query} onChange={(e) => setQuery(e.target.value)} />
      {groups.map((g) => { const of = found.filter((t) => t.group === g); return of.length > 0 && <section key={g}><h2>{g}</h2><ul>{of.map((t) => <Item key={t.slug} tool={t} choose={choose} line />)}</ul></section>; })}
      {!found.length && <p role="status">Nothing for “{query}” yet. <a href="mailto:aidanlynde@gmail.com?subject=An%20idea%20for%20a%20tool">Tell me what you need</a> and I may build it.</p>}
    </div>
  );
}
