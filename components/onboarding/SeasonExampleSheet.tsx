"use client";

import { Sheet } from "@/components/FormSheet";

/**
 * One season someone might write, to read and close. Only to show the shape of one: nothing in it
 * goes into the form, so the user's season stays theirs alone. Written the way people actually
 * write these (casual, specific numbers, a check-in at the end), because a polished one reads as
 * generated and sets the wrong bar.
 */
export function SeasonExampleSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="An example season" onClose={onClose}>
      <article className="ob-season-example">
        <h3>Spring 2027</h3>
        <p className="ob-season-example-dates">January 25 – May 14, 2027</p>
        <p>
          Okay last semester was a lot. I said yes to way too many things and sleep and the gym were the first things to go.
          Keeping it simpler this time.
        </p>
        <ol>
          <li>Sleep 7&ndash;8 hours. Late is fine, just get the hours in. No phone in bed.</li>
          <li>Gym 4x a week, and hoop on weekends when I can. Trying to be around 175 by May.</li>
          <li>Recruiting: 10 leetcode problems a week, keep applying, follow up with people instead of waiting.</li>
          <li>Cook at least twice a week. Ordering every night is killing my wallet too.</li>
          <li>Go to class, at least the ones I actually like.</li>
          <li>Less screen time. Mostly just instagram honestly.</li>
          <li>Have fun. Everyone&rsquo;s back this semester so don&rsquo;t spend it all in my room.</li>
        </ol>
        <p>
          7 goals, all doable if I don&rsquo;t overload myself again. If I get the first 3 down the rest kind of follow. See you
          in May.
        </p>
        <h4>Update, May 14</h4>
        <p>Pretty good semester honestly. Not perfect but way better than the last one.</p>
        <p>Pros:</p>
        <ul>
          <li>Sleep was actually consistent and I can tell how much it helped</li>
          <li>Gym 4x most weeks, down 9 lbs</li>
          <li>Made two final rounds, got one offer</li>
          <li>Spent a lot of time with friends</li>
        </ul>
        <p>Cons:</p>
        <ul>
          <li>Cooking happened like twice total lol</li>
          <li>Screen time crept back up around finals</li>
        </ul>
        <p>I&rsquo;d give it an 8/10. Next season: actually learn to cook.</p>
      </article>
    </Sheet>
  );
}
