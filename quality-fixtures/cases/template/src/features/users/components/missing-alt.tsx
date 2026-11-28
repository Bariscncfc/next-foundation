// expect: jsx-a11y/alt-text
import Image from "next/image";

export function Avatar() {
  return <Image src="/avatar.png" width={32} height={32} />;
}
