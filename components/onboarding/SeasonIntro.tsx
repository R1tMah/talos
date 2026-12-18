"use client";

import { IconBriefcase, IconCap, IconHeart } from "@/components/Icons";

/**
 * "Let's make a season.", before the form. The three rows show the idea; they aren't templates or
 * names to pick, so they don't respond to a tap.
 */
export function SeasonIntro({ onDone }: { onDone: () => void }) {
  return (
    <section className="ob-season">
      <h1 className="ob-season-title">
        Let&rsquo;s make a <em>season.</em>
      </h1>
      <p className="ob-season-lede">A season is a chapter of your life that you approach with intention.</p>
      <ul className="ob-season-examples">
        <li>
          <IconCap size={18} /> A semester at college
        </li>
        <li>
          <IconBriefcase size={18} /> A new chapter in your career
        </li>
        <li>
          <IconHeart size={18} /> A period of personal growth
        </li>
      </ul>
      <p className="ob-season-quote">Have a conversation with the version of yourself at the end of this season.</p>
      <p className="ob-season-lede">Write down your intentions today, and come back to reflect when the season ends.</p>
      <div className="ob-season-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
          Create my season
        </button>
      </div>
    </section>
  );
}
