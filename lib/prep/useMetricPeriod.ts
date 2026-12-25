"use client";

import { useState } from "react";
import { metricPeriod, type MetricPeriodChoice } from "./metricPeriod";

/** A summary's period choice and the period it reads. Picking dates starts from the period shown, not blank. */
export function useMetricPeriod(today: string, initial: MetricPeriodChoice) {
  const [choice, setChoiceRaw] = useState<MetricPeriodChoice>(initial);
  const [picked, setPicked] = useState({ from: "", to: "" });
  const period = metricPeriod(choice, today, picked);
  const setChoice = (c: MetricPeriodChoice) => {
    if (c === "pick" && choice !== "pick") setPicked(period);
    setChoiceRaw(c);
  };
  return { choice, setChoice, picked, setPicked, period };
}
