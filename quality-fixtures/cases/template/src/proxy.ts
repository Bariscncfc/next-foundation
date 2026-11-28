// expect: clean
import { NextResponse } from "next/server";

import { format } from "@/lib/logger";

export function proxy() {
  void format("request");
  return NextResponse.next();
}
