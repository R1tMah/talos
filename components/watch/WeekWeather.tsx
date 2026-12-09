import type { WeatherDay } from "@/lib/watch/types";
import { deg } from "./format";
import { WeatherIcon } from "./WeatherIcon";

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });

/** The week by day: sky, rain chance, and the low-to-high range on the week's own scale. */
export function WeekWeather({ days, today }: { days: WeatherDay[]; today: string }) {
  const lo = Math.min(...days.map((d) => d.lo));
  const span = Math.max(1, Math.max(...days.map((d) => d.hi)) - lo);
  return (
    <div className="wx-week">
      {days.map((d) => (
        <div key={d.date} className="wx-day">
          <span className="wx-day-name">{d.date === today ? "Today" : weekday(d.date)}</span>
          <WeatherIcon code={d.code} size={20} />
          <span className="faint num wx-day-rain">{d.precip ? `${d.precip}%` : ""}</span>
          <span className="faint num wx-day-temp">{deg(d.lo)}</span>
          <span className="wx-range" aria-hidden>
            <span style={{ left: `${((d.lo - lo) / span) * 100}%`, right: `${100 - ((d.hi - lo) / span) * 100}%` }} />
          </span>
          <span className="num wx-day-temp">{deg(d.hi)}</span>
        </div>
      ))}
    </div>
  );
}
