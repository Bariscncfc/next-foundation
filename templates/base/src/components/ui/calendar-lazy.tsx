"use client";

import { type ComponentProps, lazy, Suspense } from "react";

import type { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";

// react-day-picker is only needed once a date popover opens, so it stays out of the initial
// JavaScript of every page that renders a date field or filter. Call `preloadCalendar` when the
// user is about to open one (pointer enter, focus) to start the download early.
const loadCalendar = () => import("@/components/ui/calendar");

const Calendar = lazy(() => loadCalendar().then((module) => ({ default: module.Calendar })));

export function preloadCalendar(): void {
  void loadCalendar();
}

/** `Calendar`, loaded on first render. Shows a calendar-sized placeholder until the chunk arrives. */
export function LazyCalendar(props: ComponentProps<typeof CalendarComponent>) {
  const months = props.numberOfMonths ?? 1;
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="p-3">
          <Skeleton
            className="h-68"
            style={{ width: `calc(${months} * 14rem + ${months - 1} * 1rem)` }}
          />
        </div>
      }
    >
      <Calendar {...props} />
    </Suspense>
  );
}
