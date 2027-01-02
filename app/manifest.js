// Lets the site be added to a phone's home screen with its own icon.
export const dynamic = "force-static";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export default function manifest() {
  return {
    name: "העדכון היומי",
    short_name: "העדכון",
    lang: "he",
    dir: "rtl",
    start_url: `${BASE}/`,
    scope: `${BASE}/`,
    display: "standalone",
    background_color: "#fcfdfe",
    theme_color: "#d3ebf8",
    icons: [192, 512].flatMap((size) => ["any", "maskable"].map((purpose) => ({
      src: `${BASE}/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose,
    }))),
  };
}
