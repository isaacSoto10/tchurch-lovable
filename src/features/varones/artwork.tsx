import type { ImgHTMLAttributes } from "react";
export function Artwork(props: ImgHTMLAttributes<HTMLImageElement>) {
  return <img loading="lazy" decoding="async" referrerPolicy="no-referrer" alt="" {...props} />;
}
