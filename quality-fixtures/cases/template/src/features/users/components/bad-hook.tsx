// expect: react-hooks/rules-of-hooks
import { useState } from "react";

export function BadHook({ show }: { show: boolean }) {
  if (show) {
    const [value] = useState(0);
    return <p>{value}</p>;
  }
  return null;
}
