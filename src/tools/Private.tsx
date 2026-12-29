'use client';
// What happens to what people put in: nothing. And how they can see that for themselves.
import { ToolIcon } from './Shelf';
import { TOOLS, type Tool } from './list';
import styles from './tools.module.css';

const LOCK = TOOLS.find((t) => t.slug === 'password-generator')!.art, CODE = 'https://github.com/aidanlynde/personal-website/tree/main/src/tools';

export function Proof({ tool }: { tool?: Tool }) {
  const asks = tool?.slug === 'leaked-password';
  return (
    <ul className={styles.proof}>
      {asks ? <li><strong>What gets sent.</strong> 5 characters of a scrambled version of your password go to Have I Been Pwned. The password itself doesn’t, and I don’t receive anything.</li>
        : <li><strong>Turn off your internet.</strong> Once {tool ? 'this page' : 'a tool'} has loaded, go offline and use it. It still works, because nothing is being sent.{!tool && ' The leaked password check is the only one that needs a connection.'}</li>}
      <li><strong>Your browser enforces it.</strong> These pages tell your browser to block them from sending anything to other sites. The only exception is Have I Been Pwned, for the leaked password check{asks ? '' : ', which gets 5 characters of a scrambled version and never the password'}.</li>
      <li><strong>Nobody’s watching.</strong> The tools have no accounts, cookies, ads or analytics.</li>
      <li><strong>Read the code.</strong> All of it is <a href={CODE} target="_blank" rel="noreferrer">public on GitHub</a>.</li>
      {(!tool || tool.slug === 'invoice' || tool.slug === 'meeting-times') && <li><strong>What’s remembered.</strong> {tool ? 'This tool remembers what you typed' : 'The invoice and meeting tools remember what you typed'} for next time, in your own browser. I can’t see it.</li>}
      <li><strong>What I can’t avoid.</strong> Like any website, the company that hosts this one can see that a page was visited. It can’t see what you do there.</li>
    </ul>
  );
}

/** On every tool, before anything is put in. */
export default function Private({ tool }: { tool: Tool }) {
  return (
    <details className={styles.private}>
      <summary><ToolIcon art={LOCK} /><span><strong>{tool.slug === 'leaked-password' ? 'I never see your password. It stays on your device.' : 'I can’t see or save anything you put in here. It stays on your device.'}</strong> <u>How you can check</u></span></summary>
      <Proof tool={tool} />
    </details>
  );
}
