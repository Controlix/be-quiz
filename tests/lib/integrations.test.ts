import { describe, it, expect } from "vitest";
import { generateRegistrationMailto } from "../../src/lib/mailto";
import { generateGoogleCalendarUrl, generateIcsCalendar } from "../../src/lib/ical";
import { generateWhatsAppShareUrl } from "../../src/lib/whatsapp";

describe("Mailto, Calendar & WhatsApp Integrations", () => {
  // Review Focus #5: Zero-RSVP registration email has no player names or counts
  it("generates mailto with team name only, excluding attendee names and player counts", () => {
    const quiz = {
      title: "Herfstquiz",
      startsAt: new Date("2026-11-14T19:00:00Z"),
      organizerEmail: "org@quiz.be",
    };
    const team = { name: "De Quizvrienden" };
    const url = generateRegistrationMailto(quiz, team, "Marc");
    expect(url.startsWith("mailto:org@quiz.be?")).toBe(true);
    expect(url).toContain("De%20Quizvrienden");
    expect(url).not.toContain("Spelers");
    expect(url).not.toContain("Aantal");
  });

  it("produces RFC 5545 calendar output with clean address in LOCATION and Zaal in DESCRIPTION", () => {
    const ics = generateIcsCalendar(
      {
        id: "q1",
        title: "Test Quiz",
        startsAt: new Date("2026-11-14T19:00:00Z"),
        durationMinutes: 180,
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
      },
      { name: "Ploeg 1", paidAt: new Date() }
    );
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");
    expect(ics).toContain("LOCATION:Opwijksestraat 22, 9280 Lebbeke\r\n");
    expect(ics).not.toContain("LOCATION:Turnzaal");
    expect(ics).toContain("Zaal: Turnzaal");

    const venueOnlyIcs = generateIcsCalendar(
      {
        id: "q2",
        title: "Huiskamerquiz",
        startsAt: new Date("2026-11-14T19:00:00Z"),
        durationMinutes: 180,
        venueName: "Bij Peter thuis",
        address: null,
      },
      { name: "Ploeg 1", paidAt: null }
    );
    expect(venueOnlyIcs).toContain("LOCATION:Bij Peter thuis\r\n");
    expect(venueOnlyIcs).not.toContain("Zaal: Bij Peter thuis");
  });

  it("puts clean address in Google Calendar URL location and Zaal in details when both exist", () => {
    const url = new URL(
      generateGoogleCalendarUrl(
        {
          title: "Lebbeke Quiz",
          startsAt: new Date("2026-11-14T19:00:00Z"),
          durationMinutes: 180,
          venueName: "Turnzaal",
          address: "Opwijksestraat 22, 9280 Lebbeke",
        },
        { name: "Ploeg 1", paidAt: null }
      )
    );

    expect(url.searchParams.get("location")).toBe("Opwijksestraat 22, 9280 Lebbeke");
    expect(url.searchParams.get("details")).toContain("Zaal: Turnzaal");
  });

  it("formats WhatsApp share URL with venue and address, or omits 'te ...' when both are empty", () => {
    const fullShare = decodeURIComponent(
      generateWhatsAppShareUrl(
        {
          id: "q1",
          title: "Lebbeke Quiz",
          startsAt: new Date("2026-11-14T19:00:00Z"),
          venueName: "Turnzaal",
          address: "Opwijksestraat 22, 9280 Lebbeke",
        },
        { name: "Ploeg 1" },
        "https://quiz.example.com"
      )
    );
    expect(fullShare).toContain("te Turnzaal · Opwijksestraat 22, 9280 Lebbeke!");

    const emptyShare = decodeURIComponent(
      generateWhatsAppShareUrl(
        {
          id: "q2",
          title: "Online Quiz",
          startsAt: new Date("2026-11-14T19:00:00Z"),
          venueName: null,
          address: "   ",
        },
        { name: "Ploeg 1" },
        "https://quiz.example.com"
      )
    );
    expect(emptyShare).not.toContain(" te ");
    expect(emptyShare).not.toContain("te !");
    expect(emptyShare).toMatch(/op \*[^*]+\*!/);
  });
});
