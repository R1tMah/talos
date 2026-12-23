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
          New semester. The last one went by way too fast and I don&rsquo;t feel like I paid much attention to how I was spending
          my time. Want to be a little more intentional this time.
        </p>
        <ol>
          <li>Sleep by 1 most nights, 7+ hours.</li>
          <li>Work out 3x a week. Running counts.</li>
          <li>Start assignments the week they come out instead of the night before.</li>
          <li>Read more. Try to finish 3 books.</li>
          <li>Call home once a week.</li>
          <li>Spend less on food. Set a budget and actually check it.</li>
          <li>Have fun, say yes to plans more.</li>
        </ol>
        <p>Nothing crazy. Hope these stuck. See you in May.</p>
        <h4>Update, May 14</h4>
        <p>Solid semester. Not everything stuck but most of it did.</p>
        <p>Pros:</p>
        <ul>
          <li>Sleep was way better</li>
          <li>Worked out most weeks, and started running</li>
          <li>Grades went up</li>
          <li>Called home pretty much every week</li>
        </ul>
        <p>Cons:</p>
        <ul>
          <li>Finished 1 book, not 3 lol</li>
          <li>The budget lasted about a month</li>
        </ul>
        <p>I&rsquo;d give it a 7.5/10. Next season: actually stick to a budget.</p>
      </article>
    </Sheet>
  );
}
