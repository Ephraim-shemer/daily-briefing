import "./globals.css";

export const metadata = {
  title: "התדריך היומי",
  description: "טכנולוגיה, עולם ושער הדולר, מתעדכן שלוש פעמים ביום",
};

export default function RootLayout({ children }) {
  return (
    <html lang="he" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
