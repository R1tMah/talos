"use client";

import { Sheet } from "@/components/FormSheet";

/**
 * One season someone might write, to read and close. Only to show the shape of one: nothing in it
 * goes into the form, so the user's season stays theirs alone.
 */
export function SeasonExampleSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="An example season" onClose={onClose}>
      <article className="ob-season-example">
        <h3>Finding My Rhythm Again</h3>
        <p className="ob-season-example-dates">January 1 – March 31, 2027</p>
        <p>
          I feel like I&rsquo;ve spent the last few months reacting to everything instead of actually deciding how I want to spend
          my time. Hopefully, by the time I&rsquo;m reading this again, things feel a little more intentional.
        </p>
        <p>Here&rsquo;s what I want to focus on:</p>
        <ul>
          <li>Get back into a consistent workout routine and pay more attention to what I&rsquo;m eating.</li>
          <li>Cook at home more often instead of ordering food whenever I&rsquo;m tired.</li>
          <li>Start applying for new jobs and keep track of the applications and interviews.</li>
          <li>Spend enough time preparing for technical interviews without letting recruiting consume my entire life.</li>
          <li>Get better at managing my spending, especially random purchases.</li>
          <li>Journal occasionally, particularly when something meaningful happens.</li>
          <li>Make more time for friends and get back into playing basketball.</li>
          <li>Develop a healthier, more consistent sleep schedule.</li>
        </ul>
        <p>
          I don&rsquo;t expect everything to go perfectly. I just want to feel like I&rsquo;m making decisions deliberately rather
          than letting each week happen to me.
        </p>
        <p>
          To the version of myself reading this in March, I hope you&rsquo;re proud of how you spent these three months. Even if
          things didn&rsquo;t work out exactly as planned, I hope you learned something and actually enjoyed yourself along the way.
        </p>
        <p>See you in March.</p>
      </article>
    </Sheet>
  );
}
