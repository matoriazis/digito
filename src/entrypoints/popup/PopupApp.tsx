import React, { useEffect, useState } from "react";
import { Shield, FileCheck, Lock, Key, ExternalLink } from "lucide-react";
import { db } from "../../core/storage/db";

export const PopupApp: React.FC = () => {
  const [identityCount, setIdentityCount] = useState<number>(0);

  useEffect(() => {
    db.identities.count().then(setIdentityCount).catch(() => setIdentityCount(0));
  }, []);

  const openStudio = (tab?: string) => {
    const url = tab ? `studio.html#${tab}` : "studio.html";
    if (typeof chrome !== "undefined" && chrome.tabs) {
      chrome.tabs.create({ url: chrome.runtime.getURL(url) });
    } else {
      window.open(url, "_blank");
    }
  };

  const openOptions = () => {
    if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open("options.html", "_blank");
    }
  };

  return (
    <div style={{ width: 340, padding: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <Shield size={24} color="#1e3a8a" />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700, color: "#1e3a8a" }}>
            SecureDocs
          </h1>
          <span style={{ fontSize: "0.75rem", color: "#64748b" }}>Local Document Security</span>
        </div>
      </div>

      {/* Local Security Status Badge */}
      <div className="alert alert-info" style={{ marginBottom: 16, padding: "8px 12px" }}>
        <Shield size={16} />
        <div>
          <strong style={{ display: "block" }}>Zero Document Upload</strong>
          <span style={{ fontSize: "0.75rem" }}>
            All operations run locally in your browser.
          </span>
        </div>
      </div>

      {/* Main Studio Launcher */}
      <button
        onClick={() => openStudio("protect")}
        className="btn btn-primary"
        style={{ width: "100%", padding: "10px", marginBottom: 12, justifyContent: "center" }}
      >
        <ExternalLink size={16} />
        Open Document Studio
      </button>

      {/* Secondary Quick Actions */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
        <button
          onClick={() => openStudio("verify")}
          className="btn btn-secondary"
          style={{ flexDirection: "column", padding: "10px 8px", fontSize: "0.75rem" }}
        >
          <FileCheck size={20} color="#2563eb" style={{ marginBottom: 4 }} />
          Verify PDF
        </button>
        <button
          onClick={() => openStudio("encrypt")}
          className="btn btn-secondary"
          style={{ flexDirection: "column", padding: "10px 8px", fontSize: "0.75rem" }}
        >
          <Lock size={20} color="#059669" style={{ marginBottom: 4 }} />
          Encrypt File
        </button>
      </div>

      {/* Footer / Identities Info */}
      <div
        style={{
          borderTop: "1px solid var(--color-border)",
          paddingTop: 12,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.75rem",
          color: "var(--color-text-muted)",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Key size={14} />
          {identityCount} {identityCount === 1 ? "Identity" : "Identities"} configured
        </span>
        <button
          onClick={openOptions}
          style={{
            background: "none",
            border: "none",
            color: "var(--color-accent)",
            cursor: "pointer",
            fontWeight: 500,
            padding: 0,
          }}
        >
          Settings & Keys
        </button>
      </div>
    </div>
  );
};
