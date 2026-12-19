import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemberRosterClient } from "@/components/MemberRosterClient";
import { ConfirmDialog } from "@/components/ConfirmDialog";

describe("MemberRosterClient - Partitioned Roles UI", () => {
  const mockMembers = [
    { id: "admin-1", name: "Marc (Admin)", role: "ADMIN" },
    { id: "admin-2", name: "Laura (Admin)", role: "ADMIN" },
    { id: "user-1", name: "Thomas (User)", role: "USER" },
    { id: "user-2", name: "Sarah (User)", role: "USER" },
    { id: "guest-1", name: "Piet (Gast)", role: "GUEST" },
  ];

  it("renders distinct Beheerders, Leden, and Gasten section headers with role selector and guest actions", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
      })
    );

    expect(html).toContain("Beheerders (2)");
    expect(html).toContain("Leden (2)");
    expect(html).toContain("Gasten (1)");
    expect(html).toContain("Teamlid");
    expect(html).toContain("Gast (alleen-lezen)");
    expect(html).toContain("Maak Lid");
    expect(html).toContain("Reset PIN");
    expect(html).toContain("Verwijderen");
    expect(html).toContain("text-red-700");
    expect(html).not.toContain("text-red-600");
  });

  it("renders (Jij) badge for current logged-in admin and omits demote action on their row", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
      })
    );

    expect(html).toContain("JIJ");
    // Marc (Admin) row should not have demote button
    expect(html).toContain("Geen zelf-degradatie");
  });

  it("renders '↓ Naar Leden' button on other admin rows", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
      })
    );

    expect(html).toContain("Naar Leden");
  });

  it("renders '↑ Maak Beheerder' button on regular member rows", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
      })
    );

    expect(html).toContain("Maak Beheerder");
  });

  it("renders updated PIN reset ConfirmDialog copy when initialPinResetMember is set", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
        initialPinResetMember: { id: "user-1", name: "Thomas (User)" },
      })
    );

    expect(html).toContain("PIN van Thomas (User) Resetten?");
    expect(html).toContain("actieve sessies");
    expect(html).toContain("reset-link");
  });

  it("renders inline emerald resetUrl copy banner when initialResetUrl is provided", () => {
    const resetUrl = "https://quiz.example.com/auth/join?token=reset-abc-123";
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
        initialResetUrl: resetUrl,
      })
    );

    expect(html).toContain("bg-emerald-50");
    expect(html).toContain(resetUrl);
    expect(html).toContain("Kopieer reset-link");
  });

  it("renders disabled attribute on ConfirmDialog buttons when disabled is true", () => {
    const html = renderToStaticMarkup(
      React.createElement(ConfirmDialog, {
        isOpen: true,
        title: "Resetten?",
        message: "Bevestig actie",
        disabled: true,
        onConfirm: () => {},
        onCancel: () => {},
      })
    );

    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it("renders non-destructive promotion ConfirmDialog when promoting GUEST to USER", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
        initialSelectedRoleChange: {
          member: { id: "guest-1", name: "Piet (Gast)", role: "GUEST" },
          targetRole: "USER",
        },
      })
    );

    expect(html).toContain("Piet (Gast) promoveren naar Teamlid?");
    expect(html).toContain("Ja, Maak Teamlid");
    expect(html).not.toContain("degraderen");
    expect(html).not.toContain("bg-red-600");
  });

  it("renders Gastaccount Verwijderen? ConfirmDialog with disabled buttons while deleting", () => {
    const html = renderToStaticMarkup(
      React.createElement(MemberRosterClient, {
        initialMembers: mockMembers,
        currentMemberId: "admin-1",
        initialGuestToDelete: { id: "guest-1", name: "Piet (Gast)" },
        initialIsDeletingGuest: true,
      })
    );

    expect(html).toContain("Gastaccount Verwijderen?");
    expect(html).toContain("Piet (Gast)");
    const dialogHtml = html.slice(html.indexOf("Gastaccount Verwijderen?"));
    expect(dialogHtml.match(/disabled=""/g)).toHaveLength(2);
  });
});
