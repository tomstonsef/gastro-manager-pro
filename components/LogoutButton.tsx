"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

export function LogoutButton({ variant = "nav" }: { variant?: "nav" | "text" }) {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  }

  if (variant === "text") {
    return (
      <button type="button" className="text-button" onClick={logout} disabled={busy}>
        {busy ? "Odjava…" : "Odjava"}
      </button>
    );
  }

  return (
    <button type="button" className="nav-item" onClick={logout} disabled={busy}>
      <LogOut size={18} /> {busy ? "Odjava…" : "Odjava"}
    </button>
  );
}
