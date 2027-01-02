// Fonts ship with the site, so a build never depends on an outside font server.
import "@fontsource/suez-one/hebrew-400.css";
import "@fontsource/suez-one/latin-400.css";
import "@fontsource/ibm-plex-sans-hebrew/hebrew-400.css";
import "@fontsource/ibm-plex-sans-hebrew/latin-400.css";
import "@fontsource/ibm-plex-sans-hebrew/hebrew-600.css";
import "@fontsource/ibm-plex-sans-hebrew/latin-600.css";
import "./globals.css";

export const metadata = {
  title: "העדכון היומי",
  description: "טכנולוגיה, עולם ושער הדולר, מתעדכן שלוש פעמים ביום",
};

// The site is light on every device, also when the phone is in dark mode.
export const viewport = { colorScheme: "only light", themeColor: "#d3ebf8" };

export default function RootLayout({ children }) {
  return (
    <html lang="he" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
