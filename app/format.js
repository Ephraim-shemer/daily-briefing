export const TZ = "Asia/Jerusalem";

export const ts = (s) => {
  const t = Date.parse(s);
  return isNaN(t) ? 0 : t;
};

export function fmtShortDate(ymd) {
  const t = ts(ymd + "T12:00:00Z");
  return t ? new Date(t).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" }) : ymd;
}

export const fmtRate = (r) => "₪" + Number(r).toFixed(3);
