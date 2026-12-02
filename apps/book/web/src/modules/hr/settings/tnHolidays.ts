/**
 * Tamil Nadu Government public holidays (Negotiable Instruments Act list), for the
 * "Add Tamil Nadu holidays" shortcut in HR → Settings. Festival dates move every year,
 * so the admin reviews the list (and can untick or change a date) before adding.
 *
 * 2027: as published by the Tamil Nadu Government in October 2026 (reported by news outlets;
 * "Annual closing of accounts — banks only" left out). Add the next year here when the G.O. is out.
 */
export const TN_HOLIDAYS: Record<number, { date: string; name: string }[]> = {
  2026: [
    { date: '2026-01-01', name: "New Year's Day" },
    { date: '2026-01-15', name: 'Pongal' },
    { date: '2026-01-16', name: 'Thiruvalluvar Day' },
    { date: '2026-01-17', name: 'Uzhavar Thirunal' },
    { date: '2026-01-26', name: 'Republic Day' },
    { date: '2026-03-21', name: 'Ramzan (Idul Fitr)' },
    { date: '2026-04-14', name: 'Tamil New Year / Dr. Ambedkar Jayanthi' },
    { date: '2026-04-18', name: 'Mahavir Jayanthi' },
    { date: '2026-05-01', name: 'May Day' },
    { date: '2026-05-28', name: 'Bakrid' },
    { date: '2026-08-15', name: 'Independence Day' },
    { date: '2026-08-26', name: 'Milad-un-Nabi' },
    { date: '2026-09-05', name: 'Krishna Jayanthi' },
    { date: '2026-09-17', name: 'Vinayagar Chathurthi' },
    { date: '2026-10-02', name: 'Gandhi Jayanthi' },
    { date: '2026-10-19', name: 'Ayutha Pooja' },
    { date: '2026-10-20', name: 'Vijaya Dasami' },
    { date: '2026-11-08', name: 'Deepavali' },
    { date: '2026-12-25', name: 'Christmas' },
  ],
  2027: [
    { date: '2027-01-01', name: "New Year's Day" },
    { date: '2027-01-15', name: 'Pongal' },
    { date: '2027-01-16', name: 'Thiruvalluvar Day' },
    { date: '2027-01-17', name: 'Uzhavar Thirunal' },
    { date: '2027-01-22', name: 'Thai Poosam' },
    { date: '2027-01-26', name: 'Republic Day' },
    { date: '2027-03-10', name: 'Ramzan (Idul Fitr)' },
    { date: '2027-03-26', name: 'Good Friday' },
    { date: '2027-04-07', name: 'Telugu New Year' },
    { date: '2027-04-14', name: 'Tamil New Year / Dr. Ambedkar Jayanthi' },
    { date: '2027-04-19', name: 'Mahavir Jayanthi' },
    { date: '2027-05-01', name: 'May Day' },
    { date: '2027-05-17', name: 'Bakrid' },
    { date: '2027-06-15', name: 'Muharram' },
    { date: '2027-08-15', name: 'Independence Day / Milad-un-Nabi' },
    { date: '2027-08-25', name: 'Krishna Jayanthi' },
    { date: '2027-09-04', name: 'Vinayagar Chathurthi' },
    { date: '2027-10-02', name: 'Gandhi Jayanthi' },
    { date: '2027-10-08', name: 'Ayutha Pooja' },
    { date: '2027-10-09', name: 'Vijaya Dasami' },
    { date: '2027-10-28', name: 'Deepavali' },
    { date: '2027-12-25', name: 'Christmas' },
  ],
};
