/**
 * UK bank holidays used for pay. Scotland differs from England and Wales (2 January, St Andrew's Day,
 * first Monday in August instead of the last). Update yearly from gov.uk/bank-holidays.
 */
export const BANK_HOLIDAY_REGIONS = ["Scotland", "England and Wales"] as const;
export type BankHolidayRegion = (typeof BANK_HOLIDAY_REGIONS)[number];

export const BANK_HOLIDAYS: Record<BankHolidayRegion, readonly string[]> = {
  Scotland: [
    "2026-01-01", "2026-01-02", "2026-04-03", "2026-05-04", "2026-05-25", "2026-08-03", "2026-11-30", "2026-12-25", "2026-12-28",
    "2027-01-01", "2027-01-04", "2027-03-26", "2027-05-03", "2027-05-31", "2027-08-02", "2027-11-30", "2027-12-27", "2027-12-28",
  ],
  "England and Wales": [
    "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
    "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  ],
};

export function bankHolidays(region: string | null | undefined): Set<string> {
  return new Set(BANK_HOLIDAYS[(region as BankHolidayRegion) in BANK_HOLIDAYS ? (region as BankHolidayRegion) : "Scotland"]);
}
