import type { WeatherPlace, WeatherSnap } from "@/lib/watch/types";
import { deg, hourLabel, isNight, localClock, sky } from "./format";
import { WeatherIcon } from "./WeatherIcon";
import { weatherNow } from "./weatherNow";
import { WeekWeather } from "./WeekWeather";

/** One place's today (now, hi/lo, the hours) or week. On the source's page: today, then the week. */
export function PlaceForecast({ w, place, full, view }: { w: WeatherSnap; place: WeatherPlace; full?: boolean; view: "today" | "week" }) {
  const { from, hours: ahead, temp, code } = weatherNow(w, place);
  const today = from.slice(0, 10);
  const hours = ahead.slice(0, full ? 24 : 12);
  const night = (at: string) => isNight(at, w.today.sunrise, w.today.sunset);
  // Days from today on (a stale snapshot may start yesterday).
  const days = w.days?.filter((d) => d.date >= today) ?? [];

  if (view === "week" && !full && days.length) return <WeekWeather days={days} today={today} />;
  return (
    <>
      <div className="wx-now">
        <WeatherIcon code={code} night={night(hours[0]?.at ?? w.current.at)} size={36} />
        <span className="wx-temp num">{deg(temp)}</span>
        <span className="wx-side">
          <span>{sky(code)}</span>
          <span className="faint num">
            H {deg(w.today.hi)} · L {deg(w.today.lo)}{w.today.precip != null ? ` · ${w.today.precip}% rain` : ""}
          </span>
        </span>
      </div>
      <div className="hours">
        {hours.map((h) => (
          <div key={h.at} className="hour">
            <span className="faint">{h.at === from ? "Now" : hourLabel(h.at)}</span>
            <WeatherIcon code={h.code} night={night(h.at)} size={20} />
            <b className="num">{deg(h.temp)}</b>
            <span className="faint num">{h.precip ? `${h.precip}%` : ""}</span>
          </div>
        ))}
      </div>
      {full && (
        <>
          <p className="faint watch-foot">
            Feels like {deg(w.current.feels)} at {localClock(w.current.at)} · sunrise {localClock(w.today.sunrise)} · sunset {localClock(w.today.sunset)}
          </p>
          {days.length > 0 && (
            <>
              <span className="label">This week</span>
              <WeekWeather days={days} today={today} />
            </>
          )}
        </>
      )}
    </>
  );
}
