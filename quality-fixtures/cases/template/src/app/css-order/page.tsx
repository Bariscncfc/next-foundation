// expect: clean
import "server-only";

import { Button } from "@/components/ui/button";

import "@/styles/globals.css";

export default function CssOrderPage() {
  return <Button>Go</Button>;
}
