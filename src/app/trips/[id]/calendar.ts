import "server-only";
import { cache } from "react";
import { createCalendar } from "@/lib/shared-calendar";
export const calendar = cache(createCalendar());
